-- Equipe e folha: cachê a pagar aos recreadores.
-- "A pagar" é CALCULADO de quem está confirmado na escala (convites_escala.status = 'confirmado'),
-- com o cachê da vaga; por isso, se o recreador desiste, é tirado da escala ou a festa é cancelada,
-- a linha some sozinha. A tabela abaixo só guarda o que a empresa decide: ajuste e "pago em".
CREATE TABLE IF NOT EXISTS cache_pagamentos (
    evento_id       UUID NOT NULL REFERENCES eventos(id) ON DELETE CASCADE,
    profissional_id UUID NOT NULL REFERENCES profissionais(id) ON DELETE CASCADE,
    ajuste          NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (ajuste BETWEEN -100000 AND 100000),   -- extra (+) ou desconto (-)
    observacao      TEXT CHECK (char_length(observacao) <= 200),
    pago_em         TIMESTAMPTZ,
    valor_pago      NUMERIC(10,2),     -- quanto foi pago (guardado para não mudar o histórico)
    atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (evento_id, profissional_id)
);
ALTER TABLE cache_pagamentos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON cache_pagamentos FROM anon, authenticated;   -- tudo passa pelas funções abaixo

-- Empresa: o que deve (e o que já pagou) a cada recreador confirmado, dos últimos ~13 meses em diante.
CREATE OR REPLACE FUNCTION public.equipe_a_pagar()
RETURNS TABLE (evento_id UUID, titulo TEXT, data_evento DATE, profissional_id UUID, nome TEXT, pix_chave TEXT,
               talento TEXT, cache NUMERIC, ajuste NUMERIC, observacao TEXT, pago_em TIMESTAMPTZ, ativo BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH ativos AS (
    SELECT c.evento_id, c.profissional_id, c.talento
      FROM convites_escala c JOIN eventos e ON e.id = c.evento_id
     WHERE e.proprietario_id = auth.uid() AND c.status = 'confirmado'
       AND e.status IS DISTINCT FROM 'cancelado' AND e.data_evento >= public.hoje_br() - 400
  )
  SELECT e.id, e.titulo::text, e.data_evento, pr.id, pr.nome::text, pr.pix_chave::text, a.talento,
         COALESCE(ev.cache, e.valor_cache)::numeric, COALESCE(p.ajuste, 0), p.observacao, p.pago_em, TRUE
    FROM ativos a
    JOIN eventos e ON e.id = a.evento_id
    JOIN profissionais pr ON pr.id = a.profissional_id
    LEFT JOIN evento_vagas ev ON ev.evento_id = a.evento_id AND ev.talento = a.talento
    LEFT JOIN cache_pagamentos p ON p.evento_id = a.evento_id AND p.profissional_id = a.profissional_id
  UNION ALL
  -- já pago, mas depois saiu da escala ou a festa foi cancelada: continua no histórico, sem entrar em "a pagar"
  SELECT e.id, e.titulo::text, e.data_evento, pr.id, pr.nome::text, pr.pix_chave::text, NULL,
         COALESCE(p.valor_pago, 0) - p.ajuste, p.ajuste, p.observacao, p.pago_em, FALSE
    FROM cache_pagamentos p
    JOIN eventos e ON e.id = p.evento_id
    JOIN profissionais pr ON pr.id = p.profissional_id
   WHERE e.proprietario_id = auth.uid() AND p.pago_em IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM ativos a WHERE a.evento_id = p.evento_id AND a.profissional_id = p.profissional_id)
$$;

-- Recreador: o que tem a receber (e já recebeu) de cada festa em que está confirmado.
CREATE OR REPLACE FUNCTION public.meus_a_receber()
RETURNS TABLE (evento_id UUID, titulo TEXT, data_evento DATE, empresa TEXT, talento TEXT,
               total NUMERIC, pago_em TIMESTAMPTZ, ativo BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH eu AS (SELECT public.meu_profissional_id() AS id),
  ativos AS (
    SELECT c.evento_id, c.talento
      FROM convites_escala c JOIN eventos e ON e.id = c.evento_id CROSS JOIN eu
     WHERE c.profissional_id = eu.id AND c.status = 'confirmado'
       AND e.status IS DISTINCT FROM 'cancelado' AND e.data_evento >= public.hoje_br() - 400
  )
  SELECT e.id, e.titulo::text, e.data_evento, COALESCE(NULLIF(pf.empresa_nome, ''), pf.nome)::text, a.talento,
         COALESCE(ev.cache, e.valor_cache)::numeric + COALESCE(p.ajuste, 0), p.pago_em, TRUE
    FROM ativos a CROSS JOIN eu
    JOIN eventos e ON e.id = a.evento_id
    LEFT JOIN perfis pf ON pf.id = e.proprietario_id
    LEFT JOIN evento_vagas ev ON ev.evento_id = a.evento_id AND ev.talento = a.talento
    LEFT JOIN cache_pagamentos p ON p.evento_id = a.evento_id AND p.profissional_id = eu.id
  UNION ALL
  SELECT e.id, e.titulo::text, e.data_evento, COALESCE(NULLIF(pf.empresa_nome, ''), pf.nome)::text, NULL,
         COALESCE(p.valor_pago, 0), p.pago_em, FALSE
    FROM cache_pagamentos p CROSS JOIN eu
    JOIN eventos e ON e.id = p.evento_id
    LEFT JOIN perfis pf ON pf.id = e.proprietario_id
   WHERE p.profissional_id = eu.id AND p.pago_em IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM ativos a WHERE a.evento_id = p.evento_id)
$$;

-- Empresa: marca como pago / desfaz e/ou ajusta o valor. Parâmetro nulo = não mexe naquele campo.
CREATE OR REPLACE FUNCTION public.cache_pagamento_salvar(
    p_evento UUID, p_profissional UUID, p_pago BOOLEAN DEFAULT NULL, p_ajuste NUMERIC DEFAULT NULL, p_obs TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    e eventos%ROWTYPE;
    v_talento TEXT; v_ativo BOOLEAN; v_base NUMERIC; v_atual cache_pagamentos%ROWTYPE;
    v_ajuste NUMERIC; v_pago TIMESTAMPTZ; v_valor NUMERIC;
BEGIN
    IF auth.uid() IS NULL OR NOT public.evento_e_meu(p_evento) THEN RAISE EXCEPTION 'CACHE_NAO_ENCONTRADO'; END IF;
    IF NOT public.crm_pode_editar(auth.uid()) THEN RAISE EXCEPTION 'CRM_PLANO_ATRASADO'; END IF;
    SELECT * INTO e FROM eventos WHERE id = p_evento;
    SELECT c.talento INTO v_talento FROM convites_escala c
     WHERE c.evento_id = p_evento AND c.profissional_id = p_profissional AND c.status = 'confirmado';
    v_ativo := FOUND AND e.status IS DISTINCT FROM 'cancelado';
    SELECT * INTO v_atual FROM cache_pagamentos WHERE evento_id = p_evento AND profissional_id = p_profissional;
    -- Só dá para desfazer um pagamento de quem já saiu da escala; o resto exige confirmação ativa
    IF NOT v_ativo AND NOT (p_pago IS FALSE AND v_atual.pago_em IS NOT NULL) THEN RAISE EXCEPTION 'CACHE_SEM_CONFIRMACAO'; END IF;
    IF p_pago IS TRUE AND e.data_evento > public.hoje_br() THEN RAISE EXCEPTION 'CACHE_FESTA_NAO_ACONTECEU'; END IF;
    IF p_ajuste IS NOT NULL AND v_atual.pago_em IS NOT NULL AND p_pago IS NOT FALSE THEN RAISE EXCEPTION 'CACHE_JA_PAGO'; END IF;

    SELECT COALESCE((SELECT ev.cache FROM evento_vagas ev WHERE ev.evento_id = p_evento AND ev.talento = v_talento), e.valor_cache)
      INTO v_base;
    v_ajuste := COALESCE(p_ajuste, v_atual.ajuste, 0);
    IF v_ativo AND v_base + v_ajuste < 0 THEN RAISE EXCEPTION 'CACHE_AJUSTE_INVALIDO'; END IF;
    v_pago := CASE WHEN p_pago IS TRUE THEN COALESCE(v_atual.pago_em, NOW()) WHEN p_pago IS FALSE THEN NULL ELSE v_atual.pago_em END;
    v_valor := CASE WHEN p_pago IS TRUE THEN COALESCE(v_atual.valor_pago, v_base + v_ajuste) WHEN p_pago IS FALSE THEN NULL ELSE v_atual.valor_pago END;

    INSERT INTO cache_pagamentos (evento_id, profissional_id, ajuste, observacao, pago_em, valor_pago, atualizado_em)
    VALUES (p_evento, p_profissional, v_ajuste,
            CASE WHEN p_obs IS NOT NULL THEN NULLIF(btrim(p_obs), '') ELSE NULL END, v_pago, v_valor, NOW())
    ON CONFLICT (evento_id, profissional_id) DO UPDATE
       SET ajuste = EXCLUDED.ajuste,
           observacao = CASE WHEN p_obs IS NOT NULL THEN EXCLUDED.observacao ELSE cache_pagamentos.observacao END,
           pago_em = EXCLUDED.pago_em, valor_pago = EXCLUDED.valor_pago, atualizado_em = NOW();
END;
$$;

-- Empresa: marca vários de uma vez, [{"evento_id": "...", "profissional_id": "..."}]. Tudo ou nada.
CREATE OR REPLACE FUNCTION public.cache_pagamento_marcar_varios(p_pares JSONB)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE x JSONB; n INTEGER := 0;
BEGIN
    IF jsonb_typeof(p_pares) IS DISTINCT FROM 'array' OR jsonb_array_length(p_pares) > 200 THEN RAISE EXCEPTION 'CACHE_NAO_ENCONTRADO'; END IF;
    FOR x IN SELECT * FROM jsonb_array_elements(p_pares) LOOP
        PERFORM public.cache_pagamento_salvar((x->>'evento_id')::uuid, (x->>'profissional_id')::uuid, TRUE, NULL, NULL);
        n := n + 1;
    END LOOP;
    RETURN n;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.equipe_a_pagar(), public.meus_a_receber(),
    public.cache_pagamento_salvar(UUID, UUID, BOOLEAN, NUMERIC, TEXT), public.cache_pagamento_marcar_varios(JSONB) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.equipe_a_pagar(), public.meus_a_receber(),
    public.cache_pagamento_salvar(UUID, UUID, BOOLEAN, NUMERIC, TEXT), public.cache_pagamento_marcar_varios(JSONB) TO authenticated;
