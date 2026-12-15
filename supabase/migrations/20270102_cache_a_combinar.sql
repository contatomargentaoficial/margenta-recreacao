-- ========================================================
-- MARGENTA RECREAÇÃO - CACHÊ "A COMBINAR"
-- Pré-requisitos: 20261215 (cachê por talento) e 20261231 (equipe e folha). Idempotente.
-- A empresa pode abrir a vaga sem valor ("a combinar", combinado só no dia da festa):
--  * evento_vagas.a_combinar = TRUE (e cache = NULL). Eventos antigos seguem como estavam (FALSE).
--  * eventos.valor_cache fica 0 quando TODAS as vagas são "a combinar" (a coluna é NOT NULL).
--  * O recreador vê a vaga sem valor ("a combinar") e aceita normalmente.
--  * A empresa informa o valor de cada recreador depois (cache_pagamentos.valor_combinado), na aba Equipe.
--    Até lá o cachê aparece como "a definir" (cache NULL em equipe_a_pagar / meus_a_receber) e não pode ser marcado como pago.
-- ========================================================

ALTER TABLE evento_vagas ADD COLUMN IF NOT EXISTS a_combinar BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE evento_vagas DROP CONSTRAINT IF EXISTS evento_vagas_a_combinar_check;
ALTER TABLE evento_vagas ADD CONSTRAINT evento_vagas_a_combinar_check CHECK (NOT a_combinar OR cache IS NULL);

ALTER TABLE cache_pagamentos ADD COLUMN IF NOT EXISTS valor_combinado NUMERIC(10,2);
ALTER TABLE cache_pagamentos DROP CONSTRAINT IF EXISTS cache_pagamentos_valor_combinado_check;
ALTER TABLE cache_pagamentos ADD CONSTRAINT cache_pagamentos_valor_combinado_check CHECK (valor_combinado IS NULL OR (valor_combinado > 0 AND valor_combinado <= 100000));

-- p_vagas: [{"talento":"Mágico","vagas":2,"cache":200}, {"talento":"Garçom","vagas":1,"a_combinar":true}]
-- aplicar_vagas: aceita "a_combinar"
CREATE OR REPLACE FUNCTION public.aplicar_vagas(p_evento UUID, p_vagas JSONB)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    novos TEXT[];
    qtds INTEGER[];
    caches NUMERIC[];
    combinar BOOLEAN[];
    antes JSONB;
    n_itens INTEGER;
    n_dist INTEGER;
    total INTEGER;
    v_max NUMERIC;
    mudou TEXT[];
    r RECORD;
BEGIN
    IF p_vagas IS NULL OR jsonb_typeof(p_vagas) <> 'array' OR jsonb_array_length(p_vagas) = 0 THEN
        RAISE EXCEPTION 'VAGAS_INVALIDAS';
    END IF;
    PERFORM 1 FROM eventos WHERE id = p_evento FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'EVENTO_NAO_ENCONTRADO'; END IF;

    SELECT array_agg(trim(a.x->>'talento') ORDER BY a.o), array_agg((a.x->>'vagas')::int ORDER BY a.o),
           array_agg(CASE WHEN COALESCE((a.x->>'a_combinar')::boolean, FALSE) THEN NULL ELSE NULLIF(a.x->>'cache', '')::numeric END ORDER BY a.o),
           array_agg(COALESCE((a.x->>'a_combinar')::boolean, FALSE) ORDER BY a.o)
      INTO novos, qtds, caches, combinar FROM jsonb_array_elements(p_vagas) WITH ORDINALITY a(x, o);
    n_itens := cardinality(novos);
    SELECT COUNT(DISTINCT t) INTO n_dist FROM unnest(novos) t;
    SELECT COALESCE(SUM(q), 0) INTO total FROM unnest(qtds) q;
    IF EXISTS (SELECT 1 FROM unnest(novos) t WHERE t IS NULL OR t = '')
       OR EXISTS (SELECT 1 FROM unnest(qtds) q WHERE q IS NULL OR q < 1)
       OR EXISTS (SELECT 1 FROM unnest(caches) c WHERE c IS NOT NULL AND (c <= 0 OR c > 100000))
       OR n_itens <> n_dist THEN
        RAISE EXCEPTION 'VAGAS_INVALIDAS';
    END IF;

    IF EXISTS (
        SELECT 1 FROM (SELECT talento, COUNT(*) AS n FROM convites_escala
                        WHERE evento_id = p_evento AND status = 'confirmado' AND talento IS NOT NULL
                        GROUP BY talento) c
          LEFT JOIN unnest(novos, qtds) AS v(talento, vagas) ON v.talento = c.talento
         WHERE v.talento IS NULL OR c.n > v.vagas
    ) THEN
        RAISE EXCEPTION 'VAGAS_MENOR_QUE_CONFIRMADOS'
          USING HINT = 'Já há mais confirmados do que essas vagas. Tire alguém da escala antes.';
    END IF;

    SELECT COALESCE(jsonb_object_agg(talento, cache), '{}'::jsonb) INTO antes FROM evento_vagas WHERE evento_id = p_evento;

    DELETE FROM evento_vagas WHERE evento_id = p_evento AND talento <> ALL(novos);
    INSERT INTO evento_vagas (evento_id, talento, vagas, ordem, cache, a_combinar)
    SELECT p_evento, v.talento, v.vagas, v.ordem::int, v.cache, v.a_combinar
      FROM unnest(novos, qtds, caches, combinar) WITH ORDINALITY AS v(talento, vagas, cache, a_combinar, ordem)
    ON CONFLICT (evento_id, talento) DO UPDATE
       SET vagas = EXCLUDED.vagas, ordem = EXCLUDED.ordem, cache = EXCLUDED.cache, a_combinar = EXCLUDED.a_combinar;

    -- Cachê de uma vaga mudou: quem já tinha confirmado nela aceita de novo
    SELECT COALESCE(array_agg(u.t), '{}') INTO mudou
      FROM unnest(novos, caches) AS u(t, c)
     WHERE u.c IS NOT NULL AND antes ? u.t AND (antes->>u.t) IS NOT NULL AND (antes->>u.t)::numeric IS DISTINCT FROM u.c;
    IF cardinality(mudou) > 0 THEN
        UPDATE convites_escala
           SET status = 'pendente', respondido_em = NULL,
               aviso = 'O cachê da sua vaga mudou. Confirme de novo se ainda puder ir.'
         WHERE evento_id = p_evento AND status = 'confirmado' AND talento = ANY(mudou);
    END IF;

    FOR r IN
        SELECT c.id, pr.especialidades FROM convites_escala c
          JOIN profissionais pr ON pr.id = c.profissional_id
         WHERE c.evento_id = p_evento AND c.status = 'pendente'
           AND (c.talento IS NULL OR c.talento <> ALL(novos))
    LOOP
        UPDATE convites_escala SET talento = public.escolher_vaga(p_evento, r.especialidades, NULL, FALSE)
         WHERE id = r.id;
    END LOOP;
    DELETE FROM convites_escala WHERE evento_id = p_evento AND status = 'pendente' AND talento IS NULL;

    SELECT MAX(c) INTO v_max FROM unnest(caches) c;
    PERFORM set_config('margenta.vagas', 'on', TRUE);
    UPDATE eventos
       SET talentos_exigidos = novos,
           perfil_exigido = array_to_string(novos, ', '),
           vagas_totais = total,
           valor_cache = CASE WHEN TRUE = ALL(combinar) THEN 0 ELSE COALESCE(v_max, valor_cache) END
     WHERE id = p_evento;
    PERFORM set_config('margenta.vagas', 'off', TRUE);
END;
$$;

-- criar_vagas_padrao: evento com valor_cache 0 = todas as vagas "a combinar"
CREATE OR REPLACE FUNCTION public.criar_vagas_padrao(p_evento UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    e eventos%ROWTYPE;
    tal TEXT[];
    k INTEGER; conf INTEGER; sobra INTEGER; q INTEGER; i INTEGER;
    v JSONB := '[]'::jsonb;
BEGIN
    SELECT * INTO e FROM eventos WHERE id = p_evento;
    IF NOT FOUND OR EXISTS (SELECT 1 FROM evento_vagas WHERE evento_id = p_evento) THEN RETURN; END IF;

    tal := ARRAY(SELECT t FROM unnest(CASE WHEN cardinality(e.talentos_exigidos) > 0 THEN e.talentos_exigidos
                                           ELSE ARRAY[e.perfil_exigido] END) WITH ORDINALITY u(t, o)
                  WHERE t IS NOT NULL AND trim(t) <> '' GROUP BY t ORDER BY min(o));
    k := COALESCE(cardinality(tal), 0);
    IF k = 0 THEN RETURN; END IF;

    UPDATE convites_escala c
       SET talento = COALESCE(
             (SELECT t FROM unnest(tal) WITH ORDINALITY u(t, o) WHERE t = ANY(pr.especialidades) ORDER BY o LIMIT 1),
             CASE WHEN c.status = 'confirmado' THEN tal[1] END)
      FROM profissionais pr
     WHERE c.evento_id = p_evento AND pr.id = c.profissional_id AND c.talento IS NULL;

    SELECT COUNT(*) INTO conf FROM convites_escala WHERE evento_id = p_evento AND status = 'confirmado';
    sobra := GREATEST(e.vagas_totais - conf, 0);
    FOR i IN 1..k LOOP
        q := (SELECT COUNT(*)::int FROM convites_escala WHERE evento_id = p_evento AND status = 'confirmado' AND talento = tal[i])
             + sobra / k + CASE WHEN i <= sobra % k THEN 1 ELSE 0 END;
        v := v || jsonb_build_object('talento', tal[i], 'vagas', GREATEST(q, 1), 'cache', NULLIF(e.valor_cache, 0), 'a_combinar', e.valor_cache = 0);
    END LOOP;
    PERFORM public.aplicar_vagas(p_evento, v);
END;
$$;

-- O recreador vê a vaga sem valor quando é "a combinar"
CREATE OR REPLACE FUNCTION public.meus_convites()
RETURNS TABLE (
    convite_id UUID, status TEXT, aviso TEXT, respondido_em TIMESTAMPTZ,
    evento_id UUID, titulo TEXT, empresa_nome TEXT,
    data_evento DATE, hora_inicio TIME, hora_fim TIME, localizacao TEXT,
    valor_cache NUMERIC, talentos TEXT[], observacoes TEXT, pagamento_info TEXT,
    contato_local TEXT, evento_status TEXT, vagas_restantes INTEGER, talento TEXT, opcoes JSONB
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT c.id, c.status::text, c.aviso, c.respondido_em,
           e.id, e.titulo::text, COALESCE(p.empresa_nome, p.nome)::text,
           e.data_evento, e.hora_inicio, e.hora_fim, e.localizacao,
           CASE WHEN EXISTS (SELECT 1 FROM evento_vagas ev WHERE ev.evento_id = e.id AND ev.talento = v.t AND ev.a_combinar) THEN NULL
                ELSE COALESCE((SELECT ev.cache FROM evento_vagas ev WHERE ev.evento_id = e.id AND ev.talento = v.t), e.valor_cache) END,
           CASE WHEN array_length(e.talentos_exigidos, 1) > 0 THEN e.talentos_exigidos ELSE ARRAY[e.perfil_exigido::text] END,
           e.observacoes, e.pagamento_info,
           CASE WHEN c.status = 'confirmado' THEN e.contato_local END,
           e.status::text,
           public.vagas_abertas(e.id, v.t), v.t,
           (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                       'talento', ev.talento,
                       'cache', CASE WHEN ev.a_combinar THEN NULL ELSE COALESCE(ev.cache, e.valor_cache) END,
                       'a_combinar', ev.a_combinar,
                       'restantes', GREATEST(ev.vagas - public.vagas_ocupadas(ev.evento_id, ev.talento), 0)) ORDER BY ev.ordem), '[]'::jsonb)
              FROM evento_vagas ev WHERE ev.evento_id = e.id AND ev.talento = ANY(pr.especialidades))
      FROM convites_escala c
      JOIN eventos e ON e.id = c.evento_id
      JOIN profissionais pr ON pr.id = c.profissional_id
      LEFT JOIN perfis p ON p.id = e.proprietario_id
      CROSS JOIN LATERAL (
          SELECT CASE WHEN c.status = 'confirmado' THEN c.talento
                      ELSE COALESCE(public.escolher_vaga(e.id, pr.especialidades, c.talento, TRUE), c.talento) END AS t
      ) v
     WHERE c.profissional_id = public.meu_profissional_id()
     ORDER BY e.data_evento, e.hora_inicio
$$;

-- Equipe e folha: cachê NULL = a definir
DROP FUNCTION IF EXISTS public.equipe_a_pagar();
CREATE FUNCTION public.equipe_a_pagar()
RETURNS TABLE (evento_id UUID, titulo TEXT, data_evento DATE, profissional_id UUID, nome TEXT, pix_chave TEXT,
               talento TEXT, cache NUMERIC, ajuste NUMERIC, observacao TEXT, pago_em TIMESTAMPTZ, ativo BOOLEAN, a_combinar BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH ativos AS (
    SELECT c.evento_id, c.profissional_id, c.talento
      FROM convites_escala c JOIN eventos e ON e.id = c.evento_id
     WHERE e.proprietario_id = auth.uid() AND c.status = 'confirmado'
       AND e.status IS DISTINCT FROM 'cancelado' AND e.data_evento >= public.hoje_br() - 400
  )
  SELECT e.id, e.titulo::text, e.data_evento, pr.id, pr.nome::text, pr.pix_chave::text, a.talento,
         CASE WHEN ev.a_combinar THEN p.valor_combinado ELSE COALESCE(ev.cache, e.valor_cache) END::numeric, COALESCE(p.ajuste, 0), p.observacao, p.pago_em, TRUE, COALESCE(ev.a_combinar, FALSE)
    FROM ativos a
    JOIN eventos e ON e.id = a.evento_id
    JOIN profissionais pr ON pr.id = a.profissional_id
    LEFT JOIN evento_vagas ev ON ev.evento_id = a.evento_id AND ev.talento = a.talento
    LEFT JOIN cache_pagamentos p ON p.evento_id = a.evento_id AND p.profissional_id = a.profissional_id
  UNION ALL
  -- já pago, mas depois saiu da escala ou a festa foi cancelada: continua no histórico, sem entrar em "a pagar"
  SELECT e.id, e.titulo::text, e.data_evento, pr.id, pr.nome::text, pr.pix_chave::text, NULL,
         COALESCE(p.valor_pago, 0) - p.ajuste, p.ajuste, p.observacao, p.pago_em, FALSE, FALSE
    FROM cache_pagamentos p
    JOIN eventos e ON e.id = p.evento_id
    JOIN profissionais pr ON pr.id = p.profissional_id
   WHERE e.proprietario_id = auth.uid() AND p.pago_em IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM ativos a WHERE a.evento_id = p.evento_id AND a.profissional_id = p.profissional_id)
$$;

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
         CASE WHEN ev.a_combinar THEN p.valor_combinado ELSE COALESCE(ev.cache, e.valor_cache) END::numeric + COALESCE(p.ajuste, 0), p.pago_em, TRUE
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

-- Marcar como pago exige valor definido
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

    SELECT CASE WHEN EXISTS (SELECT 1 FROM evento_vagas ev WHERE ev.evento_id = p_evento AND ev.talento = v_talento AND ev.a_combinar)
                THEN v_atual.valor_combinado
                ELSE COALESCE((SELECT ev.cache FROM evento_vagas ev WHERE ev.evento_id = p_evento AND ev.talento = v_talento), e.valor_cache) END
      INTO v_base;
    -- Cachê "a combinar" sem valor definido: não dá para marcar como pago
    IF v_ativo AND v_base IS NULL AND p_pago IS TRUE THEN RAISE EXCEPTION 'CACHE_SEM_VALOR'; END IF;
    v_ajuste := COALESCE(p_ajuste, v_atual.ajuste, 0);
    IF v_ativo AND v_base IS NOT NULL AND v_base + v_ajuste < 0 THEN RAISE EXCEPTION 'CACHE_AJUSTE_INVALIDO'; END IF;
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

-- Empresa: informa (ou apaga, com NULL) o valor combinado com um recreador numa vaga "a combinar".
CREATE OR REPLACE FUNCTION public.cache_valor_definir(p_evento UUID, p_profissional UUID, p_valor NUMERIC)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    e eventos%ROWTYPE;
    v_talento TEXT; v_atual cache_pagamentos%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL OR NOT public.evento_e_meu(p_evento) THEN RAISE EXCEPTION 'CACHE_NAO_ENCONTRADO'; END IF;
    IF NOT public.crm_pode_editar(auth.uid()) THEN RAISE EXCEPTION 'CRM_PLANO_ATRASADO'; END IF;
    IF p_valor IS NOT NULL AND (p_valor <= 0 OR p_valor > 100000) THEN RAISE EXCEPTION 'CACHE_VALOR_INVALIDO'; END IF;
    SELECT * INTO e FROM eventos WHERE id = p_evento;
    SELECT c.talento INTO v_talento FROM convites_escala c
     WHERE c.evento_id = p_evento AND c.profissional_id = p_profissional AND c.status = 'confirmado';
    IF NOT FOUND OR e.status IS NOT DISTINCT FROM 'cancelado' THEN RAISE EXCEPTION 'CACHE_SEM_CONFIRMACAO'; END IF;
    IF NOT EXISTS (SELECT 1 FROM evento_vagas ev WHERE ev.evento_id = p_evento AND ev.talento = v_talento AND ev.a_combinar) THEN
        RAISE EXCEPTION 'CACHE_NAO_A_COMBINAR';
    END IF;
    SELECT * INTO v_atual FROM cache_pagamentos WHERE evento_id = p_evento AND profissional_id = p_profissional;
    IF v_atual.pago_em IS NOT NULL THEN RAISE EXCEPTION 'CACHE_JA_PAGO'; END IF;

    INSERT INTO cache_pagamentos (evento_id, profissional_id, valor_combinado, atualizado_em)
    VALUES (p_evento, p_profissional, p_valor, NOW())
    ON CONFLICT (evento_id, profissional_id) DO UPDATE SET valor_combinado = EXCLUDED.valor_combinado, atualizado_em = NOW();
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cache_valor_definir(UUID, UUID, NUMERIC) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.cache_valor_definir(UUID, UUID, NUMERIC) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.equipe_a_pagar() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.equipe_a_pagar() TO authenticated;
