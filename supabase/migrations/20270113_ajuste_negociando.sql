-- ========================================================
-- MARGENTA RECREAÇÃO - PEDIR AJUSTE TAMBÉM MOVE A FESTA PARA "NEGOCIANDO"
-- Antes só o aceite movia. Agora "Quero ajustar" no link do orçamento também leva a festa de
-- Contato/Orçamento para Negociando. Só troca a função; sem tabela nova. Idempotente.
-- Pré-requisito: 20270109_pix_empresa.sql (mantém o Pix devolvido no aceite).
-- ========================================================

CREATE OR REPLACE FUNCTION public.orcamento_responder(p_token TEXT, p_resposta TEXT, p_recado TEXT DEFAULT '')
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    o crm_orcamentos;
    v_recado TEXT := NULLIF(left(btrim(COALESCE(p_recado, '')), 500), '');
BEGIN
    IF p_resposta NOT IN ('aceito', 'ajuste') THEN RAISE EXCEPTION 'ORCAMENTO_RESPOSTA'; END IF;
    IF char_length(COALESCE(p_token, '')) <> 64 THEN RAISE EXCEPTION 'ORCAMENTO_INDISPONIVEL'; END IF;
    SELECT * INTO o FROM crm_orcamentos WHERE token = p_token AND link_ativo FOR UPDATE;
    IF NOT FOUND OR NOT public.crm_pode_editar(o.empresa_id) THEN RAISE EXCEPTION 'ORCAMENTO_INDISPONIVEL'; END IF;
    IF o.resposta = 'aceito' THEN RAISE EXCEPTION 'ORCAMENTO_JA_ACEITO'; END IF;
    IF o.validade IS NOT NULL AND o.validade < public.hoje_br() THEN RAISE EXCEPTION 'ORCAMENTO_VENCIDO'; END IF;

    UPDATE crm_orcamentos
       SET resposta = p_resposta, resposta_recado = v_recado, respondido_em = NOW(),
           aberto_em = COALESCE(aberto_em, NOW())
     WHERE id = o.id;

    -- Aceitou ou pediu ajuste: a festa passa para "Negociando" (já há conversa com o cliente).
    -- Fechar continua sendo decisão do dono; quem já está além de negociando não volta.
    UPDATE crm_negocios SET status = 'negociando'
     WHERE id = o.negocio_id AND status IN ('contato', 'orcamento');
    RETURN jsonb_build_object('ok', TRUE,
        'pix', CASE WHEN p_resposta = 'aceito' THEN public.pix_do_sinal(o.empresa_id,
                    (SELECT sinal_valor FROM crm_negocios WHERE id = o.negocio_id), o.negocio_id) END);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.orcamento_responder(TEXT, TEXT, TEXT) FROM public;
GRANT EXECUTE ON FUNCTION public.orcamento_responder(TEXT, TEXT, TEXT) TO anon, authenticated;
