-- ========================================================
-- MARGENTA RECREAÇÃO - RECREADOR ESCOLHE EM QUAL VAGA ACEITA
-- Pré-requisito: 20261215_cache_por_talento.sql. Idempotente.
-- Quem tem mais de um talento que o evento pede vê todas as vagas em que se encaixa
-- (talento, cachê e vagas restantes) e aceita na que quiser. Sem escolha, vale a vaga
-- padrão do convite (comportamento anterior).
-- ========================================================

DROP FUNCTION IF EXISTS public.responder_convite(UUID, TEXT);
CREATE OR REPLACE FUNCTION public.responder_convite(p_convite UUID, p_resposta TEXT, p_talento TEXT DEFAULT NULL)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    c convites_escala%ROWTYPE;
    e eventos%ROWTYPE;
    v_prof UUID := public.meu_profissional_id();
    v_esp TEXT[];
    v_tal TEXT;
    v_inicio TIMESTAMP;
    v_fim TIMESTAMP;
BEGIN
    IF v_prof IS NULL THEN RAISE EXCEPTION 'CONVITE_NAO_ENCONTRADO'; END IF;

    SELECT especialidades INTO v_esp FROM profissionais WHERE id = v_prof FOR UPDATE;
    SELECT * INTO c FROM convites_escala WHERE id = p_convite AND profissional_id = v_prof;
    IF NOT FOUND THEN RAISE EXCEPTION 'CONVITE_NAO_ENCONTRADO'; END IF;
    SELECT * INTO e FROM eventos WHERE id = c.evento_id FOR UPDATE;
    SELECT * INTO c FROM convites_escala WHERE id = p_convite FOR UPDATE;
    IF e.status = 'cancelado' THEN RAISE EXCEPTION 'EVENTO_CANCELADO'; END IF;
    IF e.status = 'finalizado' THEN RAISE EXCEPTION 'EVENTO_PASSADO'; END IF;
    IF (e.data_evento + e.hora_fim + CASE WHEN e.hora_fim <= e.hora_inicio THEN INTERVAL '1 day' ELSE INTERVAL '0' END)
         < (NOW() AT TIME ZONE 'America/Sao_Paulo') THEN
        RAISE EXCEPTION 'EVENTO_PASSADO';
    END IF;
    IF c.status = 'removido' THEN RAISE EXCEPTION 'RESPOSTA_INVALIDA'; END IF;

    v_tal := c.talento;
    IF p_resposta = 'confirmado' THEN
        IF c.status = 'confirmado' THEN RETURN 'confirmado'; END IF;
        IF p_talento IS NOT NULL THEN
            -- Escolha do recreador: tem que ser um talento dele que o evento pede, e com vaga
            IF p_talento <> ALL(COALESCE(v_esp, '{}'))
               OR NOT EXISTS (SELECT 1 FROM evento_vagas WHERE evento_id = e.id AND talento = p_talento) THEN
                RAISE EXCEPTION 'VAGA_INVALIDA';
            END IF;
            IF public.vagas_abertas(e.id, p_talento) < 1 THEN RAISE EXCEPTION 'VAGAS_ESGOTADAS'; END IF;
            v_tal := p_talento;
        ELSE
            v_tal := public.escolher_vaga(e.id, v_esp, c.talento, TRUE);
            IF v_tal IS NULL THEN RAISE EXCEPTION 'VAGAS_ESGOTADAS'; END IF;
        END IF;

        v_inicio := e.data_evento + e.hora_inicio;
        v_fim := e.data_evento + e.hora_fim + CASE WHEN e.hora_fim <= e.hora_inicio THEN INTERVAL '1 day' ELSE INTERVAL '0' END;
        IF EXISTS (
            SELECT 1 FROM convites_escala c2 JOIN eventos e2 ON e2.id = c2.evento_id
             WHERE c2.profissional_id = v_prof AND c2.status = 'confirmado' AND c2.id <> c.id
               AND e2.status <> 'cancelado'
               AND tsrange(e2.data_evento + e2.hora_inicio,
                           e2.data_evento + e2.hora_fim + CASE WHEN e2.hora_fim <= e2.hora_inicio THEN INTERVAL '1 day' ELSE INTERVAL '0' END)
                   && tsrange(v_inicio, v_fim)
        ) THEN
            RAISE EXCEPTION 'CHOQUE_HORARIO';
        END IF;
    ELSIF p_resposta = 'recusado' THEN
        IF c.status NOT IN ('pendente') THEN RAISE EXCEPTION 'RESPOSTA_INVALIDA'; END IF;
    ELSIF p_resposta = 'desistiu' THEN
        IF c.status <> 'confirmado' THEN RAISE EXCEPTION 'RESPOSTA_INVALIDA'; END IF;
    ELSE
        RAISE EXCEPTION 'RESPOSTA_INVALIDA';
    END IF;

    UPDATE convites_escala
       SET status = p_resposta, respondido_em = NOW(), aviso = NULL, talento = v_tal
     WHERE id = c.id;
    RETURN p_resposta;
END;
$$;

-- meus_convites ganha "opcoes": todas as vagas do evento em que a pessoa se encaixa
DROP FUNCTION IF EXISTS public.meus_convites();
CREATE FUNCTION public.meus_convites()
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
           COALESCE((SELECT ev.cache FROM evento_vagas ev WHERE ev.evento_id = e.id AND ev.talento = v.t), e.valor_cache),
           CASE WHEN array_length(e.talentos_exigidos, 1) > 0 THEN e.talentos_exigidos ELSE ARRAY[e.perfil_exigido::text] END,
           e.observacoes, e.pagamento_info,
           CASE WHEN c.status = 'confirmado' THEN e.contato_local END,
           e.status::text,
           public.vagas_abertas(e.id, v.t), v.t,
           (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                       'talento', ev.talento,
                       'cache', COALESCE(ev.cache, e.valor_cache),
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

REVOKE EXECUTE ON FUNCTION public.responder_convite(UUID, TEXT, TEXT), public.meus_convites() FROM anon, public;
GRANT EXECUTE ON FUNCTION public.responder_convite(UUID, TEXT, TEXT), public.meus_convites() TO authenticated;
