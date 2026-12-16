-- ========================================================
-- MARGENTA RECREAÇÃO - PÁGINA PÚBLICA "PEÇA SEU ORÇAMENTO" (captação)
-- Cada empresa ganha um link (e QR code). O cliente final preenche um formulário sem login
-- e o pedido entra no funil da empresa como "Novo contato", com a origem "Link da empresa"
-- ou "QR code" e um selo de "novo pedido".
--
-- PRIVACIDADE (LGPD): o visitante não lê nada do banco. Ele só chama duas funções:
--   pagina_pedido_publica(slug)  -> devolve apenas o NOME da empresa;
--   pedido_orcamento_enviar(...) -> grava o pedido e devolve só {ok: true}.
-- Nenhuma delas devolve dados de clientes, de outras empresas ou ids. As tabelas continuam
-- sem acesso para o papel anon. O pedido exige o aceite do aviso de privacidade.
-- Pré-requisitos: 20261226_crm.sql a 20261230_crm_ficha_festa.sql. Idempotente.
-- ========================================================

-- 1. Origens novas do cliente
ALTER TABLE public.crm_clientes DROP CONSTRAINT IF EXISTS crm_clientes_origem_chk;
ALTER TABLE public.crm_clientes
    ADD CONSTRAINT crm_clientes_origem_chk
        CHECK (origem IN ('indicacao', 'instagram', 'facebook', 'whatsapp', 'google', 'vitrine', 'cliente_antigo', 'outro',
                          'link_empresa', 'qr_code'));

-- 2. Selo "novo pedido" no negócio (some quando a empresa abre o cartão)
ALTER TABLE public.crm_negocios ADD COLUMN IF NOT EXISTS pedido_novo BOOLEAN NOT NULL DEFAULT FALSE;

-- 3. Endereço da página de cada empresa
CREATE TABLE IF NOT EXISTS public.crm_pagina_pedido (
    empresa_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    slug       TEXT NOT NULL UNIQUE
               CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 3 AND 50),
    ativa      BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.crm_pagina_pedido ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_pagina_pedido_dono ON public.crm_pagina_pedido;
CREATE POLICY crm_pagina_pedido_dono ON public.crm_pagina_pedido FOR ALL TO authenticated
    USING (empresa_id = auth.uid())
    WITH CHECK (empresa_id = auth.uid()
                AND EXISTS (SELECT 1 FROM perfis p WHERE p.id = auth.uid() AND p.tipo = 'proprietario'));
REVOKE ALL ON public.crm_pagina_pedido FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.crm_pagina_pedido TO authenticated;

-- 4. Página pública: devolve só o nome da empresa (e nada se a página estiver pausada
--    ou a mensalidade atrasada, quando o CRM fica só para leitura).
CREATE OR REPLACE FUNCTION public.pagina_pedido_publica(p_slug TEXT)
RETURNS TABLE (empresa_nome TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT COALESCE(NULLIF(btrim(pf.empresa_nome), ''), pf.nome)::TEXT
      FROM crm_pagina_pedido g
      JOIN perfis pf ON pf.id = g.empresa_id AND pf.tipo = 'proprietario'
     WHERE g.slug = lower(btrim(COALESCE(p_slug, ''))) AND g.ativa AND public.crm_pode_editar(g.empresa_id)
$$;

-- 5. Enviar o pedido. Erros para a tela: PEDIDO_INDISPONIVEL, PEDIDO_CONSENTIMENTO, PEDIDO_NOME,
--    PEDIDO_TELEFONE, PEDIDO_DATA, PEDIDO_CRIANCAS, PEDIDO_LIMITE.
CREATE OR REPLACE FUNCTION public.pedido_orcamento_enviar(
    p_slug TEXT, p_nome TEXT, p_telefone TEXT, p_data DATE, p_tipo TEXT, p_criancas INTEGER,
    p_cidade TEXT, p_recado TEXT, p_consentimento BOOLEAN, p_canal TEXT DEFAULT 'link', p_site TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_empresa UUID;
    v_nome TEXT := btrim(COALESCE(p_nome, ''));
    v_dig TEXT := regexp_replace(COALESCE(p_telefone, ''), '\D', '', 'g');
    v_origem TEXT := CASE WHEN p_canal = 'qr' THEN 'qr_code' ELSE 'link_empresa' END;
    v_cliente UUID;
    v_segmento TEXT;
    v_tipo TEXT := NULLIF(btrim(COALESCE(p_tipo, '')), '');
    v_cidade TEXT := NULLIF(btrim(COALESCE(p_cidade, '')), '');
    v_recado TEXT := NULLIF(btrim(COALESCE(p_recado, '')), '');
    v_desc TEXT;
BEGIN
    -- Campo-isca invisível: robô preenche, pessoa não. Finge que deu certo e não grava nada.
    IF COALESCE(p_site, '') <> '' THEN RETURN jsonb_build_object('ok', TRUE); END IF;

    SELECT g.empresa_id INTO v_empresa
      FROM crm_pagina_pedido g
      JOIN perfis pf ON pf.id = g.empresa_id AND pf.tipo = 'proprietario'
     WHERE g.slug = lower(btrim(COALESCE(p_slug, ''))) AND g.ativa AND public.crm_pode_editar(g.empresa_id);
    IF v_empresa IS NULL THEN RAISE EXCEPTION 'PEDIDO_INDISPONIVEL'; END IF;

    IF p_consentimento IS NOT TRUE THEN RAISE EXCEPTION 'PEDIDO_CONSENTIMENTO'; END IF;
    IF char_length(v_nome) < 2 OR char_length(v_nome) > 120 THEN RAISE EXCEPTION 'PEDIDO_NOME'; END IF;
    IF char_length(v_dig) < 10 OR char_length(v_dig) > 13 THEN RAISE EXCEPTION 'PEDIDO_TELEFONE'; END IF;
    IF p_data IS NOT NULL AND p_data < public.hoje_br() THEN RAISE EXCEPTION 'PEDIDO_DATA'; END IF;
    IF p_criancas IS NOT NULL AND (p_criancas < 1 OR p_criancas > 1000) THEN RAISE EXCEPTION 'PEDIDO_CRIANCAS'; END IF;

    -- Limite contra abuso: no máximo 30 pedidos por hora por empresa
    IF (SELECT COUNT(*) FROM crm_negocios n JOIN crm_clientes c ON c.id = n.cliente_id
         WHERE n.empresa_id = v_empresa AND c.origem IN ('link_empresa', 'qr_code')
           AND n.criado_em > NOW() - INTERVAL '1 hour') >= 30 THEN
        RAISE EXCEPTION 'PEDIDO_LIMITE';
    END IF;

    -- Mesmo telefone já cadastrado nesta empresa: usa o mesmo cliente
    SELECT c.id INTO v_cliente FROM crm_clientes c
     WHERE c.empresa_id = v_empresa AND regexp_replace(COALESCE(c.telefone, ''), '\D', '', 'g') = v_dig
     ORDER BY c.criado_em LIMIT 1;

    -- Duplo clique ou reenvio em até 10 minutos: não cria outro cartão
    IF v_cliente IS NOT NULL AND EXISTS (
        SELECT 1 FROM crm_negocios n WHERE n.cliente_id = v_cliente AND n.pedido_novo
           AND n.criado_em > NOW() - INTERVAL '10 minutes') THEN
        RETURN jsonb_build_object('ok', TRUE);
    END IF;

    IF v_cliente IS NULL THEN
        INSERT INTO crm_clientes (empresa_id, nome, telefone, origem)
        VALUES (v_empresa, v_nome, left(btrim(p_telefone), 30), v_origem)
        RETURNING id INTO v_cliente;
    END IF;

    IF v_tipo = ANY (ARRAY['Aniversário', 'Casamento', 'Chá de Bebê', 'Churrasco', 'Confraternização', 'Evento Corporativo',
                           'Buffet Infantil', 'Dia das Crianças', 'Festa Junina', 'Halloween', 'Páscoa', 'Colônia de Férias',
                           'Escola', 'Voluntariado', 'Outro']) THEN
        v_segmento := v_tipo;
    END IF;

    v_desc := concat_ws(E'\n', 'Pedido feito pela página de orçamento da empresa.',
                        CASE WHEN v_cidade IS NOT NULL THEN 'Cidade ou bairro: ' || left(v_cidade, 80) END,
                        CASE WHEN v_recado IS NOT NULL THEN 'Recado do cliente: ' || left(v_recado, 500) END);

    INSERT INTO crm_negocios (empresa_id, cliente_id, titulo, descricao, data_evento, criancas, status, segmento, pedido_novo)
    VALUES (v_empresa, v_cliente, left(COALESCE(v_segmento, 'Festa') || ' de ' || split_part(v_nome, ' ', 1), 120),
            v_desc, p_data, p_criancas, 'contato', v_segmento, TRUE);

    RETURN jsonb_build_object('ok', TRUE);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.pagina_pedido_publica(TEXT) FROM public;
REVOKE EXECUTE ON FUNCTION public.pedido_orcamento_enviar(TEXT, TEXT, TEXT, DATE, TEXT, INTEGER, TEXT, TEXT, BOOLEAN, TEXT, TEXT) FROM public;
GRANT EXECUTE ON FUNCTION public.pagina_pedido_publica(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pedido_orcamento_enviar(TEXT, TEXT, TEXT, DATE, TEXT, INTEGER, TEXT, TEXT, BOOLEAN, TEXT, TEXT) TO anon, authenticated;
