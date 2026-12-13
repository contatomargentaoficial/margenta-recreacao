-- ============================================================================
-- ADMIN: visão das contas (Empresas e Recreadores), em lista e em gráfico.
--  * Só administrador lê (sou_admin() dentro da função; anon sem EXECUTE).
--  * Não expõe telefone, PIX nem documentos. Só nome, e-mail, plano, status, datas e contagens.
--  * Somente leitura: não altera nenhuma tabela. Idempotente.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_listar_contas(p_tipo TEXT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.sou_admin() THEN RAISE EXCEPTION 'Apenas administradores'; END IF;
    IF p_tipo NOT IN ('empresa', 'recreador') THEN RAISE EXCEPTION 'TIPO_INVALIDO'; END IF;

    IF p_tipo = 'empresa' THEN
        RETURN COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', p.id,
                'nome', COALESCE(NULLIF(p.empresa_nome, ''), p.nome),
                'responsavel', p.nome,
                'email', u.email,
                'status', COALESCE(a.status, 'teste'),
                'valor', COALESCE(a.valor, 0),
                'proximo_vencimento', a.proximo_vencimento,
                'eventos', (SELECT COUNT(*) FROM eventos e WHERE e.proprietario_id = p.id),
                'equipe', (SELECT COUNT(*) FROM profissionais pr WHERE pr.empresa_id = p.id),
                'criado_em', p.criado_em,
                'ultimo_acesso', u.last_sign_in_at
            ) ORDER BY p.criado_em DESC)
              FROM perfis p
              JOIN auth.users u ON u.id = p.id
              LEFT JOIN assinaturas a ON a.empresa_id = p.id
             WHERE p.tipo = 'proprietario'), '[]'::jsonb);
    END IF;

    RETURN COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
            'id', pr.id,
            'nome', pr.nome,
            'email', pr.email,
            'verificado', pr.verificado,
            'talentos', to_jsonb(COALESCE(pr.especialidades, '{}')),
            'aberto_rede', pr.disponivel_rede,
            'convites', (SELECT COUNT(*) FROM convites_escala c WHERE c.profissional_id = pr.id),
            'aceitos', (SELECT COUNT(*) FROM convites_escala c WHERE c.profissional_id = pr.id AND c.status = 'confirmado'),
            'criado_em', pr.criado_em,
            'ultimo_acesso', u.last_sign_in_at
        ) ORDER BY pr.criado_em DESC)
          FROM profissionais pr
          LEFT JOIN auth.users u ON u.id = pr.user_id
         WHERE pr.user_id IS NOT NULL), '[]'::jsonb);   -- só contas reais (ficha sem login não é conta)
END;
$$;

-- Números para os gráficos. p_dias = janela da série de cadastros (7 a 180).
CREATE OR REPLACE FUNCTION public.admin_resumo_contas(p_dias INT DEFAULT 30)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_dias INT := LEAST(GREATEST(COALESCE(p_dias, 30), 7), 180);
    v_ini DATE := (NOW() AT TIME ZONE 'America/Sao_Paulo')::date - (v_dias - 1);
BEGIN
    IF NOT public.sou_admin() THEN RAISE EXCEPTION 'Apenas administradores'; END IF;
    RETURN jsonb_build_object(
        'dias', v_dias,
        'totais', jsonb_build_object(
            'empresas', (SELECT COUNT(*) FROM perfis WHERE tipo = 'proprietario'),
            'recreadores', (SELECT COUNT(*) FROM profissionais WHERE user_id IS NOT NULL)),
        -- um ponto por dia, com zero nos dias vazios
        'cadastros', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'dia', d::date,
                'empresas', (SELECT COUNT(*) FROM perfis p WHERE p.tipo = 'proprietario'
                              AND (p.criado_em AT TIME ZONE 'America/Sao_Paulo')::date = d::date),
                'recreadores', (SELECT COUNT(*) FROM profissionais pr WHERE pr.user_id IS NOT NULL
                              AND (pr.criado_em AT TIME ZONE 'America/Sao_Paulo')::date = d::date)) ORDER BY d)
              FROM generate_series(v_ini, v_ini + (v_dias - 1), interval '1 day') d), '[]'::jsonb),
        'empresas_por_status', COALESCE((
            SELECT jsonb_object_agg(s, n) FROM (
                SELECT COALESCE(a.status, 'teste') AS s, COUNT(*) AS n
                  FROM perfis p LEFT JOIN assinaturas a ON a.empresa_id = p.id
                 WHERE p.tipo = 'proprietario' GROUP BY 1) t), '{}'::jsonb),
        'recreadores_verificacao', jsonb_build_object(
            'verificados', (SELECT COUNT(*) FROM profissionais WHERE user_id IS NOT NULL AND verificado),
            'nao_verificados', (SELECT COUNT(*) FROM profissionais WHERE user_id IS NOT NULL AND NOT verificado)),
        'recreadores_por_talento', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('talento', t, 'total', n) ORDER BY n DESC, t) FROM (
                SELECT x AS t, COUNT(*) AS n
                  FROM profissionais pr, unnest(pr.especialidades) x
                 WHERE pr.user_id IS NOT NULL AND length(trim(x)) > 0
                 GROUP BY x ORDER BY COUNT(*) DESC, x LIMIT 8) q), '[]'::jsonb),
        'convites_por_status', COALESCE((
            SELECT jsonb_object_agg(s, n) FROM (
                SELECT status::text AS s, COUNT(*) AS n FROM convites_escala GROUP BY 1) t), '{}'::jsonb)
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_listar_contas(TEXT), public.admin_resumo_contas(INT) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.admin_listar_contas(TEXT), public.admin_resumo_contas(INT) TO authenticated;
