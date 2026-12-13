-- ========================================================
-- MARGENTA RECREAÇÃO - CACHÊ POR TALENTO
-- Pré-requisito: 20261214_vagas_por_talento.sql. Idempotente.
-- Cada vaga (talento) do evento tem o seu cachê: "2 mágicos a R$ 200, 3 garçons a R$ 120".
--  * evento_vagas.cache: cachê por pessoa daquela vaga.
--  * eventos.valor_cache passa a guardar o MAIOR cachê do evento (resumo/compatibilidade).
--  * Quem já confirmou numa vaga cujo cachê mudou precisa aceitar de novo.
--  * O recreador vê o cachê da vaga dele (meus_convites).
--  * Eventos existentes: todas as vagas ficam com o cachê que o evento já tinha.
-- ========================================================

ALTER TABLE evento_vagas ADD COLUMN IF NOT EXISTS cache NUMERIC(10,2);
ALTER TABLE evento_vagas DROP CONSTRAINT IF EXISTS evento_vagas_cache_check;
ALTER TABLE evento_vagas ADD CONSTRAINT evento_vagas_cache_check CHECK (cache IS NULL OR (cache > 0 AND cache <= 100000));

UPDATE evento_vagas v SET cache = e.valor_cache FROM eventos e WHERE e.id = v.evento_id AND v.cache IS NULL;

-- p_vagas: [{"talento":"Mágico","vagas":2,"cache":200}, ...]
CREATE OR REPLACE FUNCTION public.aplicar_vagas(p_evento UUID, p_vagas JSONB)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    novos TEXT[];
    qtds INTEGER[];
    caches NUMERIC[];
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
           array_agg(NULLIF(a.x->>'cache', '')::numeric ORDER BY a.o)
      INTO novos, qtds, caches FROM jsonb_array_elements(p_vagas) WITH ORDINALITY a(x, o);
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
    INSERT INTO evento_vagas (evento_id, talento, vagas, ordem, cache)
    SELECT p_evento, v.talento, v.vagas, v.ordem::int, v.cache
      FROM unnest(novos, qtds, caches) WITH ORDINALITY AS v(talento, vagas, cache, ordem)
    ON CONFLICT (evento_id, talento) DO UPDATE SET vagas = EXCLUDED.vagas, ordem = EXCLUDED.ordem, cache = EXCLUDED.cache;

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
           valor_cache = COALESCE(v_max, valor_cache)
     WHERE id = p_evento;
    PERFORM set_config('margenta.vagas', 'off', TRUE);
END;
$$;

-- Divisão padrão (evento criado sem vagas por talento): todas as vagas com o cachê do evento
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
        v := v || jsonb_build_object('talento', tal[i], 'vagas', GREATEST(q, 1), 'cache', e.valor_cache);
    END LOOP;
    PERFORM public.aplicar_vagas(p_evento, v);
END;
$$;

-- O recreador vê o cachê da vaga dele (mesma assinatura de antes)
CREATE OR REPLACE FUNCTION public.meus_convites()
RETURNS TABLE (
    convite_id UUID, status TEXT, aviso TEXT, respondido_em TIMESTAMPTZ,
    evento_id UUID, titulo TEXT, empresa_nome TEXT,
    data_evento DATE, hora_inicio TIME, hora_fim TIME, localizacao TEXT,
    valor_cache NUMERIC, talentos TEXT[], observacoes TEXT, pagamento_info TEXT,
    contato_local TEXT, evento_status TEXT, vagas_restantes INTEGER, talento TEXT
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT c.id, c.status::text, c.aviso, c.respondido_em,
           e.id, e.titulo::text, COALESCE(p.empresa_nome, p.nome)::text,
           e.data_evento, e.hora_inicio, e.hora_fim, e.localizacao,
           COALESCE((SELECT ev.cache FROM evento_vagas ev WHERE ev.evento_id = e.id AND ev.talento = v.t), e.valor_cache),
           CASE WHEN array_length(e.talentos_exigidos, 1) > 0 THEN e.talentos_exigidos ELSE ARRAY[e.perfil_exigido::text] END,
           e.observacoes, e.pagamento_info,
           CASE WHEN c.status = 'confirmado' THEN e.contato_local END,
           e.status::text,
           public.vagas_abertas(e.id, v.t), v.t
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

REVOKE EXECUTE ON FUNCTION public.aplicar_vagas(UUID, JSONB), public.criar_vagas_padrao(UUID) FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.meus_convites() FROM anon, public;
GRANT EXECUTE ON FUNCTION public.meus_convites() TO authenticated;
