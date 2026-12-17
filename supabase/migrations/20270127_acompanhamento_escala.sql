-- Acompanhamento das escalas (visão estilo quadro/tabela).
-- Mesma forma de dados para a empresa e para o monitor: só contagens e datas, sem cliente, pagamento ou valores.
CREATE OR REPLACE FUNCTION public.acompanhamento_da_empresa(p_emp UUID)
RETURNS TABLE(id UUID, titulo TEXT, data_evento DATE, hora_inicio TIME, hora_fim TIME, localizacao TEXT, status TEXT,
              vagas_totais INT, confirmados INT, pendentes INT, recusaram INT, faltam_talentos TEXT, ultimo_por TEXT, ultimo_em TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT e.id, e.titulo::text, e.data_evento, e.hora_inicio, e.hora_fim, e.localizacao, e.status::text,
           COALESCE((SELECT SUM(v.vagas) FROM evento_vagas v WHERE v.evento_id = e.id), e.vagas_totais, 0)::int,
           (SELECT COUNT(*)::int FROM convites_escala c WHERE c.evento_id = e.id AND c.status = 'confirmado'),
           (SELECT COUNT(*)::int FROM convites_escala c WHERE c.evento_id = e.id AND c.status = 'pendente'),
           (SELECT COUNT(*)::int FROM convites_escala c WHERE c.evento_id = e.id AND c.status IN ('recusado', 'desistiu', 'removido')),
           (SELECT string_agg(v.talento || ' (' || (v.vagas - (SELECT COUNT(*) FROM convites_escala c WHERE c.evento_id = v.evento_id AND c.talento = v.talento AND c.status = 'confirmado')) || ')', ', ' ORDER BY v.ordem)
              FROM evento_vagas v
             WHERE v.evento_id = e.id
               AND v.vagas > (SELECT COUNT(*) FROM convites_escala c WHERE c.evento_id = v.evento_id AND c.talento = v.talento AND c.status = 'confirmado')),
           (SELECT h.por_nome FROM escala_historico h WHERE h.evento_id = e.id ORDER BY h.em DESC LIMIT 1),
           (SELECT h.em FROM escala_historico h WHERE h.evento_id = e.id ORDER BY h.em DESC LIMIT 1)
      FROM eventos e
     WHERE e.proprietario_id = p_emp AND e.status <> 'cancelado' AND e.data_evento >= public.hoje_br() - 60
     ORDER BY e.data_evento, e.hora_inicio;
$$;
REVOKE EXECUTE ON FUNCTION public.acompanhamento_da_empresa(UUID) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.acompanhamento_escala()
RETURNS TABLE(id UUID, titulo TEXT, data_evento DATE, hora_inicio TIME, hora_fim TIME, localizacao TEXT, status TEXT,
              vagas_totais INT, confirmados INT, pendentes INT, recusaram INT, faltam_talentos TEXT, ultimo_por TEXT, ultimo_em TIMESTAMPTZ)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
    IF auth.uid() IS NULL OR NOT public.sou_proprietario() THEN RAISE EXCEPTION 'SO_PROPRIETARIO'; END IF;
    RETURN QUERY SELECT * FROM public.acompanhamento_da_empresa(auth.uid());
END;
$$;

CREATE OR REPLACE FUNCTION public.monitor_acompanhamento()
RETURNS TABLE(id UUID, titulo TEXT, data_evento DATE, hora_inicio TIME, hora_fim TIME, localizacao TEXT, status TEXT,
              vagas_totais INT, confirmados INT, pendentes INT, recusaram INT, faltam_talentos TEXT, ultimo_por TEXT, ultimo_em TIMESTAMPTZ)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_emp UUID := public.empresa_do_monitor();
BEGIN
    IF v_emp IS NULL THEN RAISE EXCEPTION 'SO_MONITOR'; END IF;
    RETURN QUERY SELECT * FROM public.acompanhamento_da_empresa(v_emp);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.acompanhamento_escala(), public.monitor_acompanhamento() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.acompanhamento_escala(), public.monitor_acompanhamento() TO authenticated;
