-- ========================================================
-- MARGENTA RECREAÇÃO - CRM SÓ LEITURA COM MENSALIDADE ATRASADA
-- Decisão do Leandro (14/12/2026): no teste grátis e em dia o CRM é livre;
-- com a mensalidade atrasada (ou plano cancelado) a empresa continua VENDO os
-- clientes, mas não cria, edita nem apaga até pagar. Os dados nunca se perdem.
-- Pré-requisitos: 20261212_assinaturas.sql e 20261226_crm.sql. Idempotente.
-- ========================================================

-- true quando a empresa pode mexer no CRM. Mesma regra de "atrasada" do banco:
-- 'ativa' com vencimento no passado já conta como atrasada.
CREATE OR REPLACE FUNCTION public.crm_pode_editar(p_empresa UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT NOT EXISTS (
        SELECT 1 FROM assinaturas a
         WHERE a.empresa_id = p_empresa
           AND (a.status IN ('atrasada', 'cancelada')
                OR (a.status = 'ativa' AND a.proximo_vencimento IS NOT NULL
                    AND a.proximo_vencimento < public.hoje_br()))
    );
$$;

CREATE OR REPLACE FUNCTION public.trg_crm_checar_plano()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_empresa UUID := CASE WHEN TG_OP = 'DELETE' THEN OLD.empresa_id ELSE NEW.empresa_id END;
BEGIN
    -- Exclusão em cascata (excluir conta) e chamadas do servidor/admin não são bloqueadas.
    IF pg_trigger_depth() > 1 OR auth.uid() IS NULL THEN
        RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
    END IF;
    IF NOT public.crm_pode_editar(v_empresa) THEN
        RAISE EXCEPTION 'CRM_PLANO_ATRASADO' USING HINT = 'Mensalidade em atraso: o CRM fica só para leitura até o pagamento.';
    END IF;
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS crm_clientes_plano ON crm_clientes;
CREATE TRIGGER crm_clientes_plano BEFORE INSERT OR UPDATE OR DELETE ON crm_clientes
    FOR EACH ROW EXECUTE FUNCTION public.trg_crm_checar_plano();

DROP TRIGGER IF EXISTS crm_negocios_plano ON crm_negocios;
CREATE TRIGGER crm_negocios_plano BEFORE INSERT OR UPDATE OR DELETE ON crm_negocios
    FOR EACH ROW EXECUTE FUNCTION public.trg_crm_checar_plano();

REVOKE EXECUTE ON FUNCTION public.crm_pode_editar(UUID), public.trg_crm_checar_plano() FROM public, anon, authenticated;
