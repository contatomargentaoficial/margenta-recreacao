-- ========================================================
-- MARGENTA RECREAÇÃO - FILTROS SALVOS DA BUSCA DE CLIENTES (CRM, etapa 2)
-- Cada empresa guarda as buscas que repete (ex.: "aniversários de 2026 com nota 5").
-- Só o nome e as escolhas do filtro ficam aqui; nenhum dado de cliente é copiado.
-- Só a empresa dona lê e escreve (RLS); mensalidade em atraso = só leitura.
-- Pré-requisito: 20270115_ficha_cliente.sql. Idempotente.
-- ========================================================

CREATE TABLE IF NOT EXISTS public.crm_filtros (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    nome       TEXT NOT NULL CHECK (char_length(btrim(nome)) BETWEEN 1 AND 60),
    filtros    JSONB NOT NULL CHECK (jsonb_typeof(filtros) = 'object' AND pg_column_size(filtros) <= 4000),
    criado_em  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (empresa_id, nome)
);

-- Limite contra abuso: 50 filtros por empresa
CREATE OR REPLACE FUNCTION public.trg_crm_filtros_limite()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF (SELECT COUNT(*) FROM crm_filtros WHERE empresa_id = NEW.empresa_id) >= 50 THEN
        RAISE EXCEPTION 'CRM_LIMITE_FILTROS' USING HINT = 'Limite de 50 filtros salvos por empresa.';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS crm_filtros_limite ON public.crm_filtros;
CREATE TRIGGER crm_filtros_limite BEFORE INSERT ON public.crm_filtros FOR EACH ROW EXECUTE FUNCTION public.trg_crm_filtros_limite();
REVOKE EXECUTE ON FUNCTION public.trg_crm_filtros_limite() FROM public, anon, authenticated;

ALTER TABLE public.crm_filtros ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_filtros_dono ON public.crm_filtros;
CREATE POLICY crm_filtros_dono ON public.crm_filtros FOR ALL TO authenticated
    USING (empresa_id = auth.uid())
    WITH CHECK (empresa_id = auth.uid()
                AND EXISTS (SELECT 1 FROM perfis p WHERE p.id = auth.uid() AND p.tipo = 'proprietario'));
REVOKE ALL ON public.crm_filtros FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_filtros TO authenticated;

DROP TRIGGER IF EXISTS crm_filtros_plano ON public.crm_filtros;
CREATE TRIGGER crm_filtros_plano BEFORE INSERT OR UPDATE OR DELETE ON public.crm_filtros
    FOR EACH ROW EXECUTE FUNCTION public.trg_crm_checar_plano();
