-- ========================================================
-- MARGENTA RECREAÇÃO - AVISO NO CELULAR QUANDO O CLIENTE RESPONDE O ORÇAMENTO
-- O servidor (rota /api/push/orcamento) precisa saber, a partir do código do link, de qual empresa
-- é o orçamento e o que mandar no aviso, uma única vez por resposta. Sem dar leitura da tabela ao
-- service_role: só esta função, que devolve o mínimo e marca como avisado.
-- Idempotente.
-- ========================================================

ALTER TABLE public.crm_orcamentos ADD COLUMN IF NOT EXISTS aviso_push_em TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.orcamento_aviso_pendente(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    o crm_orcamentos;
    v_titulo TEXT;
    v_cliente TEXT;
BEGIN
    IF char_length(COALESCE(p_token, '')) <> 64 THEN RETURN NULL; END IF;
    SELECT * INTO o FROM crm_orcamentos
     WHERE token = p_token AND resposta IS NOT NULL
       AND (aviso_push_em IS NULL OR aviso_push_em < respondido_em)
     FOR UPDATE;
    IF NOT FOUND THEN RETURN NULL; END IF;
    UPDATE crm_orcamentos SET aviso_push_em = NOW() WHERE id = o.id;
    SELECT n.titulo, c.nome INTO v_titulo, v_cliente
      FROM crm_negocios n JOIN crm_clientes c ON c.id = n.cliente_id WHERE n.id = o.negocio_id;
    RETURN jsonb_build_object('empresa_id', o.empresa_id, 'resposta', o.resposta,
                              'titulo', v_titulo, 'cliente', v_cliente, 'negocio_id', o.negocio_id);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.orcamento_aviso_pendente(TEXT) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.orcamento_aviso_pendente(TEXT) TO service_role;
