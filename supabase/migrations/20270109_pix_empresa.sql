-- ========================================================
-- MARGENTA RECREAÇÃO - PIX DA EMPRESA PARA RECEBER O SINAL (funil de vendas)
-- A empresa cadastra a própria chave Pix. Quando o cliente ACEITA o orçamento pelo link,
-- a página mostra o valor do sinal e o Pix copia e cola. O sistema não recebe nem toca no
-- dinheiro: o cliente paga direto para a conta da empresa, e a empresa marca como pago.
--
-- PRIVACIDADE (LGPD): a chave Pix fica em tabela só da empresa dona (RLS). Ela só chega ao
-- cliente por orcamento_publico / orcamento_responder, depois do aceite, para quem tem o
-- código de 64 caracteres daquele orçamento, e só se o sinal for maior que zero.
-- Pré-requisito: 20270108_orcamento_link.sql. Idempotente.
-- ========================================================

CREATE TABLE IF NOT EXISTS public.crm_pix (
    empresa_id    UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    chave         TEXT NOT NULL CHECK (char_length(btrim(chave)) BETWEEN 1 AND 77),
    nome          TEXT NOT NULL CHECK (char_length(btrim(nome)) BETWEEN 1 AND 25),
    cidade        TEXT NOT NULL CHECK (char_length(btrim(cidade)) BETWEEN 1 AND 15),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.crm_pix ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_pix_dono ON public.crm_pix;
CREATE POLICY crm_pix_dono ON public.crm_pix FOR ALL TO authenticated
    USING (empresa_id = auth.uid())
    WITH CHECK (empresa_id = auth.uid()
                AND EXISTS (SELECT 1 FROM perfis p WHERE p.id = auth.uid() AND p.tipo = 'proprietario'));
REVOKE ALL ON public.crm_pix FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_pix TO authenticated;

DROP TRIGGER IF EXISTS crm_pix_plano ON public.crm_pix;
CREATE TRIGGER crm_pix_plano BEFORE INSERT OR UPDATE OR DELETE ON public.crm_pix
    FOR EACH ROW EXECUTE FUNCTION public.trg_crm_checar_plano();

-- Uso interno das duas funções públicas: dados para montar o Pix do sinal (NULL se não houver).
CREATE OR REPLACE FUNCTION public.pix_do_sinal(p_empresa UUID, p_sinal NUMERIC, p_negocio UUID)
RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT jsonb_build_object('chave', btrim(x.chave), 'nome', btrim(x.nome), 'cidade', btrim(x.cidade),
                              'valor', p_sinal, 'txid', 'MG' || substr(replace(p_negocio::text, '-', ''), 1, 12))
      FROM crm_pix x WHERE x.empresa_id = p_empresa AND COALESCE(p_sinal, 0) > 0
$$;
REVOKE EXECUTE ON FUNCTION public.pix_do_sinal(UUID, NUMERIC, UUID) FROM public, anon, authenticated;

-- Página do cliente. Devolve NULL se o link não existe, está desligado ou a mensalidade atrasou.
CREATE OR REPLACE FUNCTION public.orcamento_publico(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    o crm_orcamentos;
    n crm_negocios;
    v_empresa TEXT;
BEGIN
    IF char_length(COALESCE(p_token, '')) <> 64 THEN RETURN NULL; END IF;
    SELECT * INTO o FROM crm_orcamentos WHERE token = p_token AND link_ativo;
    IF NOT FOUND OR NOT public.crm_pode_editar(o.empresa_id) THEN RETURN NULL; END IF;
    SELECT * INTO n FROM crm_negocios WHERE id = o.negocio_id;
    SELECT COALESCE(NULLIF(btrim(empresa_nome), ''), nome) INTO v_empresa FROM perfis WHERE id = o.empresa_id;

    UPDATE crm_orcamentos SET aberto_em = COALESCE(aberto_em, NOW()), abertos = abertos + 1 WHERE id = o.id;

    RETURN jsonb_build_object(
        'empresa', v_empresa, 'titulo', n.titulo, 'data_evento', n.data_evento, 'horario', n.horario,
        'local', n.local, 'itens', o.itens, 'desconto', o.desconto, 'total', o.total,
        'sinal', n.sinal_valor, 'condicao_pagto', n.condicao_pagto, 'validade', o.validade,
        'observacoes', o.observacoes, 'resposta', o.resposta,
        'vencido', (o.validade IS NOT NULL AND o.validade < public.hoje_br()),
        'pix', CASE WHEN o.resposta = 'aceito' THEN public.pix_do_sinal(o.empresa_id, n.sinal_valor, o.negocio_id) END
    );
END;
$$;

-- Resposta do cliente. Erros: ORCAMENTO_INDISPONIVEL, ORCAMENTO_RESPOSTA, ORCAMENTO_VENCIDO, ORCAMENTO_JA_ACEITO.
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

    -- Aceitou: a festa passa para "Negociando". Fechar continua sendo decisão do dono.
    IF p_resposta = 'aceito' THEN
        UPDATE crm_negocios SET status = 'negociando'
         WHERE id = o.negocio_id AND status IN ('contato', 'orcamento');
    END IF;
    RETURN jsonb_build_object('ok', TRUE,
        'pix', CASE WHEN p_resposta = 'aceito' THEN public.pix_do_sinal(o.empresa_id,
                    (SELECT sinal_valor FROM crm_negocios WHERE id = o.negocio_id), o.negocio_id) END);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.orcamento_publico(TEXT), public.orcamento_responder(TEXT, TEXT, TEXT) FROM public;
GRANT EXECUTE ON FUNCTION public.orcamento_publico(TEXT), public.orcamento_responder(TEXT, TEXT, TEXT) TO anon, authenticated;
