-- ========================================================
-- Equipe: perfil do recreador e lista da equipe para o coordenador
-- coordenador_equipe(): a equipe restrita da empresa do coordenador (só nome, funções, se tem conta).
-- equipe_perfil(p_prof): ficha para a empresa ou o coordenador: funções, apresentação, dias marcados
-- (disponível/indisponível, de hoje em diante) e festas da empresa em que participou. NUNCA devolve
-- CPF, telefone, PIX nem valores (o CPF segue só em equipe_cpfs, para a empresa dona).
-- Idempotente.
-- ========================================================

CREATE OR REPLACE FUNCTION public.coordenador_equipe()
RETURNS TABLE(profissional_id UUID, nome TEXT, tem_conta BOOLEAN, coordenador BOOLEAN, especialidades TEXT[])
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_emp UUID := public.empresa_do_coordenador();
BEGIN
    IF v_emp IS NULL THEN RAISE EXCEPTION 'SO_COORDENADOR'; END IF;
    RETURN QUERY
    SELECT pr.id, pr.nome::text, pr.user_id IS NOT NULL, m.coordenador, pr.especialidades
      FROM equipe_membros m JOIN profissionais pr ON pr.id = m.profissional_id
     WHERE m.empresa_id = v_emp ORDER BY pr.nome;
END;
$$;

CREATE OR REPLACE FUNCTION public.equipe_perfil(p_prof UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
    v_emp UUID;
    v_hoje DATE := (NOW() AT TIME ZONE 'America/Sao_Paulo')::date;
    v JSONB;
BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'NAO_AUTENTICADO'; END IF;
    IF public.sou_proprietario() THEN v_emp := auth.uid(); ELSE v_emp := public.empresa_do_coordenador(); END IF;
    IF v_emp IS NULL THEN RAISE EXCEPTION 'SEM_PERMISSAO'; END IF;
    IF NOT EXISTS (SELECT 1 FROM equipe_membros m WHERE m.empresa_id = v_emp AND m.profissional_id = p_prof) THEN
        RAISE EXCEPTION 'RECREADOR_NAO_ENCONTRADO';
    END IF;
    SELECT jsonb_build_object(
        'profissional_id', pr.id,
        'nome', pr.nome,
        'tem_conta', pr.user_id IS NOT NULL,
        'coordenador', m.coordenador,
        'especialidades', COALESCE(to_jsonb(pr.especialidades), '[]'::jsonb),
        'apresentacao', pr.apresentacao,
        'disponibilidade', COALESCE((SELECT jsonb_agg(jsonb_build_object('dia', d.dia, 'status', d.status) ORDER BY d.dia)
                  FROM disponibilidade_recreador d WHERE d.profissional_id = pr.id AND d.dia >= v_hoje AND d.dia <= v_hoje + 90), '[]'::jsonb),
        'festas', COALESCE((SELECT jsonb_agg(jsonb_build_object('evento_id', f.id, 'titulo', f.titulo, 'data_evento', f.data_evento, 'talento', f.talento) ORDER BY f.data_evento DESC)
                  FROM (SELECT e.id, e.titulo, e.data_evento, c.talento
                          FROM convites_escala c JOIN eventos e ON e.id = c.evento_id
                         WHERE c.profissional_id = pr.id AND c.status = 'confirmado' AND e.proprietario_id = v_emp AND e.status <> 'cancelado'
                         ORDER BY e.data_evento DESC LIMIT 30) f), '[]'::jsonb)
    ) INTO v
      FROM profissionais pr JOIN equipe_membros m ON m.profissional_id = pr.id AND m.empresa_id = v_emp
     WHERE pr.id = p_prof;
    RETURN v;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.coordenador_equipe(), public.equipe_perfil(UUID) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.coordenador_equipe(), public.equipe_perfil(UUID) TO authenticated;
