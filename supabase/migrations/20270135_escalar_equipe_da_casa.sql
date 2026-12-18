-- "Escalar equipe": festa fechada que NÃO precisa de freelancer também pode ter escala,
-- para colocar a equipe própria. Cria o evento com uma vaga "Equipe da casa" (cachê a combinar).
CREATE OR REPLACE FUNCTION public.crm_escalar_equipe(p_negocio UUID, p_qtd INTEGER DEFAULT 1)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    n crm_negocios%ROWTYPE;
    c crm_clientes%ROWTYPE;
    v_evento UUID;
BEGIN
    IF p_qtd IS NULL OR p_qtd < 1 OR p_qtd > 500 THEN RAISE EXCEPTION 'CRM_FREELANCERS_INVALIDOS'; END IF;
    SELECT * INTO n FROM crm_negocios WHERE id = p_negocio AND empresa_id = auth.uid() FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'CRM_NEGOCIO_NAO_ENCONTRADO'; END IF;
    IF NOT public.crm_pode_editar(n.empresa_id) THEN RAISE EXCEPTION 'CRM_PLANO_ATRASADO'; END IF;
    IF n.evento_id IS NOT NULL THEN RAISE EXCEPTION 'CRM_ESCALA_JA_ABERTA'; END IF;
    IF n.status <> 'fechado' THEN RAISE EXCEPTION 'CRM_ESCALA_NAO_APLICA'; END IF;
    IF n.data_evento IS NULL OR n.horario IS NULL OR n.horario_fim IS NULL OR COALESCE(btrim(n.local), '') = '' THEN
        RAISE EXCEPTION 'CRM_ESCALA_DADOS_FALTANDO';
    END IF;
    IF n.data_evento < public.hoje_br() THEN RAISE EXCEPTION 'CRM_ESCALA_DATA_PASSADA'; END IF;

    SELECT * INTO c FROM crm_clientes WHERE id = n.cliente_id AND empresa_id = n.empresa_id;

    PERFORM set_config('margenta.crm_origem', 'on', TRUE);
    INSERT INTO eventos (titulo, cliente, data_evento, hora_inicio, hora_fim, localizacao, valor_cache,
                         perfil_exigido, talentos_exigidos, vagas_totais, observacoes, proprietario_id)
    VALUES (left(n.titulo, 255), left(COALESCE(c.nome, n.titulo), 255), n.data_evento, n.horario, n.horario_fim, n.local,
            0, 'Equipe da casa', ARRAY['Equipe da casa'], p_qtd, NULLIF(btrim(COALESCE(n.descricao, '')), ''), n.empresa_id)
    RETURNING id INTO v_evento;
    PERFORM public.aplicar_vagas(v_evento,
        jsonb_build_array(jsonb_build_object('talento', 'Equipe da casa', 'vagas', p_qtd, 'a_combinar', TRUE)));
    PERFORM set_config('margenta.crm_origem', 'off', TRUE);

    UPDATE crm_negocios SET evento_id = v_evento WHERE id = n.id;
    RETURN jsonb_build_object('evento_id', v_evento, 'convidados', 0);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crm_escalar_equipe(UUID, INTEGER) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.crm_escalar_equipe(UUID, INTEGER) TO authenticated;
