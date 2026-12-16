-- ========================================================
-- MARGENTA RECREAÇÃO - LINK DO ORÇAMENTO PARA O CLIENTE (funil de vendas)
-- O dono manda um link; o cliente abre sem login, vê o orçamento e responde "Aceito" ou
-- "Quero ajustar". O dono vê no funil (abriu, aceitou, pediu ajuste).
--
-- PRIVACIDADE (LGPD): o visitante não lê tabelas. Ele só chama duas funções, com um código
-- longo e aleatório (64 caracteres, impossível de adivinhar) que abre UM orçamento:
--   orcamento_publico(token)   -> empresa, festa, itens, total, sinal, validade; sem dados
--                                  de contato de ninguém nem de outros orçamentos;
--   orcamento_responder(token, resposta, recado) -> grava a resposta.
-- O aceite NÃO é contrato: só registra que o cliente concordou com este orçamento.
-- O dono pode desligar o link. Mensalidade atrasada/cancelada desliga os links.
-- Pré-requisito: 20270107_orcamentos.sql. Idempotente.
-- ========================================================

ALTER TABLE public.crm_orcamentos
    ADD COLUMN IF NOT EXISTS token TEXT NOT NULL
        DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
    ADD COLUMN IF NOT EXISTS link_ativo BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS aberto_em TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS abertos INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS resposta TEXT,
    ADD COLUMN IF NOT EXISTS resposta_recado TEXT,
    ADD COLUMN IF NOT EXISTS respondido_em TIMESTAMPTZ;

ALTER TABLE public.crm_orcamentos DROP CONSTRAINT IF EXISTS crm_orcamentos_resposta_chk;
ALTER TABLE public.crm_orcamentos ADD CONSTRAINT crm_orcamentos_resposta_chk
    CHECK (resposta IS NULL OR resposta IN ('aceito', 'ajuste'));
ALTER TABLE public.crm_orcamentos DROP CONSTRAINT IF EXISTS crm_orcamentos_recado_chk;
ALTER TABLE public.crm_orcamentos ADD CONSTRAINT crm_orcamentos_recado_chk
    CHECK (resposta_recado IS NULL OR char_length(resposta_recado) <= 500);
CREATE UNIQUE INDEX IF NOT EXISTS crm_orcamentos_token_uq ON public.crm_orcamentos (token);

-- Salvar um orçamento que mudou limpa a resposta anterior do cliente (salvar igual não limpa).
CREATE OR REPLACE FUNCTION public.orcamento_salvar(
    p_negocio UUID, p_itens JSONB, p_desconto NUMERIC, p_sinal NUMERIC, p_validade DATE, p_obs TEXT
)
RETURNS NUMERIC
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
    v_empresa UUID := auth.uid();
    v_item JSONB;
    v_limpos JSONB := '[]'::jsonb;
    v_subtotal NUMERIC := 0;
    v_desc NUMERIC := COALESCE(p_desconto, 0);
    v_sinal NUMERIC := COALESCE(p_sinal, 0);
    v_total NUMERIC;
    v_preco NUMERIC;
    v_qtd NUMERIC;
    v_nome TEXT;
    v_un TEXT;
BEGIN
    IF v_empresa IS NULL OR NOT EXISTS (SELECT 1 FROM crm_negocios WHERE id = p_negocio AND empresa_id = v_empresa) THEN
        RAISE EXCEPTION 'ORCAMENTO_NEGOCIO';
    END IF;
    IF p_itens IS NULL OR jsonb_typeof(p_itens) <> 'array' OR jsonb_array_length(p_itens) < 1 OR jsonb_array_length(p_itens) > 30 THEN
        RAISE EXCEPTION 'ORCAMENTO_ITENS';
    END IF;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_itens) LOOP
        IF jsonb_typeof(v_item) <> 'object'
           OR jsonb_typeof(v_item->'preco') IS DISTINCT FROM 'number' OR jsonb_typeof(v_item->'qtd') IS DISTINCT FROM 'number' THEN
            RAISE EXCEPTION 'ORCAMENTO_ITENS';
        END IF;
        v_nome := btrim(COALESCE(v_item->>'nome', ''));
        v_un := COALESCE(NULLIF(btrim(COALESCE(v_item->>'unidade', '')), ''), 'por festa');
        v_preco := round((v_item->>'preco')::NUMERIC, 2);
        v_qtd := round((v_item->>'qtd')::NUMERIC, 2);
        IF char_length(v_nome) NOT BETWEEN 1 AND 80 OR char_length(v_un) > 30
           OR v_preco < 0 OR v_preco > 1000000 OR v_qtd <= 0 OR v_qtd > 1000 THEN
            RAISE EXCEPTION 'ORCAMENTO_ITENS';
        END IF;
        v_subtotal := v_subtotal + round(v_preco * v_qtd, 2);
        v_limpos := v_limpos || jsonb_build_array(jsonb_build_object('nome', v_nome, 'unidade', v_un, 'preco', v_preco, 'qtd', v_qtd));
    END LOOP;

    IF v_desc < 0 OR v_desc > v_subtotal THEN RAISE EXCEPTION 'ORCAMENTO_DESCONTO'; END IF;
    v_total := v_subtotal - v_desc;
    IF v_sinal < 0 OR v_sinal > v_total THEN RAISE EXCEPTION 'ORCAMENTO_SINAL'; END IF;

    INSERT INTO crm_orcamentos (empresa_id, negocio_id, itens, desconto, total, validade, observacoes)
    VALUES (v_empresa, p_negocio, v_limpos, v_desc, v_total, p_validade, NULLIF(left(btrim(COALESCE(p_obs, '')), 1000), ''))
    ON CONFLICT (negocio_id) DO UPDATE
        SET itens = EXCLUDED.itens, desconto = EXCLUDED.desconto, total = EXCLUDED.total,
            validade = EXCLUDED.validade, observacoes = EXCLUDED.observacoes, atualizado_em = NOW(),
            -- Só zera a resposta do cliente se o orçamento mudou de verdade (itens, total ou validade).
            resposta = CASE WHEN crm_orcamentos.itens = EXCLUDED.itens AND crm_orcamentos.total = EXCLUDED.total
                             AND crm_orcamentos.validade IS NOT DISTINCT FROM EXCLUDED.validade
                            THEN crm_orcamentos.resposta END,
            resposta_recado = CASE WHEN crm_orcamentos.itens = EXCLUDED.itens AND crm_orcamentos.total = EXCLUDED.total
                             AND crm_orcamentos.validade IS NOT DISTINCT FROM EXCLUDED.validade
                            THEN crm_orcamentos.resposta_recado END,
            respondido_em = CASE WHEN crm_orcamentos.itens = EXCLUDED.itens AND crm_orcamentos.total = EXCLUDED.total
                             AND crm_orcamentos.validade IS NOT DISTINCT FROM EXCLUDED.validade
                            THEN crm_orcamentos.respondido_em END;

    -- O funil acompanha: valor e sinal da festa vêm do orçamento; "Novo contato" vira "Orçamento enviado".
    UPDATE crm_negocios
       SET valor = v_total, sinal_valor = v_sinal, pedido_novo = FALSE,
           status = CASE WHEN status = 'contato' THEN 'orcamento' ELSE status END
     WHERE id = p_negocio AND empresa_id = v_empresa;

    RETURN v_total;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.orcamento_salvar(UUID, JSONB, NUMERIC, NUMERIC, DATE, TEXT) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.orcamento_salvar(UUID, JSONB, NUMERIC, NUMERIC, DATE, TEXT) TO authenticated;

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
        'vencido', (o.validade IS NOT NULL AND o.validade < public.hoje_br())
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
    RETURN jsonb_build_object('ok', TRUE);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.orcamento_publico(TEXT), public.orcamento_responder(TEXT, TEXT, TEXT) FROM public;
GRANT EXECUTE ON FUNCTION public.orcamento_publico(TEXT), public.orcamento_responder(TEXT, TEXT, TEXT) TO anon, authenticated;
