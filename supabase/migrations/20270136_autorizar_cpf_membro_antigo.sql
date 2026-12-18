-- ========================================================
-- MARGENTA RECREAÇÃO - RECREADOR ANTIGO AUTORIZA O CPF DEPOIS
-- Quem já estava numa equipe antes do aceite do CPF (20270132) fica sem consentimento_em e a empresa não vê o CPF.
-- Este RPC deixa esse recreador informar o CPF e autorizar a empresa, sem sair e entrar de novo.
--  * Só vale para quem JÁ é membro da equipe e ainda não aceitou (não entra em equipe fechada por aqui).
--  * O CPF continua só visível à empresa dona (equipe_cpfs). Retirar: retirar_consentimento_equipe (já existe).
-- Pré-requisito: 20270132. Idempotente.
-- ========================================================
CREATE OR REPLACE FUNCTION public.autorizar_cpf_equipe(p_empresa UUID, p_cpf TEXT, p_versao TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
    v_prof UUID := public.meu_profissional_id();
    v_cpf TEXT;
BEGIN
    IF v_prof IS NULL THEN RAISE EXCEPTION 'SO_RECREADOR'; END IF;
    IF btrim(COALESCE(p_versao, '')) = '' THEN RAISE EXCEPTION 'ACEITE_OBRIGATORIO'; END IF;
    v_cpf := public._cpf_limpo(p_cpf);
    IF NOT EXISTS (SELECT 1 FROM equipe_membros WHERE empresa_id = p_empresa AND profissional_id = v_prof) THEN
        RAISE EXCEPTION 'NAO_E_DA_EQUIPE';
    END IF;
    INSERT INTO profissional_cpf (profissional_id, cpf) VALUES (v_prof, v_cpf)
    ON CONFLICT (profissional_id) DO UPDATE SET cpf = EXCLUDED.cpf, atualizado_em = NOW();
    UPDATE equipe_membros SET consentimento_em = NOW(), consentimento_versao = left(btrim(p_versao), 20)
     WHERE empresa_id = p_empresa AND profissional_id = v_prof;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.autorizar_cpf_equipe(UUID, TEXT, TEXT) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.autorizar_cpf_equipe(UUID, TEXT, TEXT) TO authenticated;
