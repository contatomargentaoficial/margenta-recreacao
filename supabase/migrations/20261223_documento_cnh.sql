-- ============================================================================
-- MARGENTA RECREAÇÃO - CNH dispensa o CPF separado
--  O recreador escolhe CNH (frente e verso) ou RG (frente e verso + CPF, porque RG antigo
--  não traz CPF). O selo Verificado exige só o conjunto que vale para o modelo escolhido.
--  Quem já enviou os 3 documentos (modelo vazio = RG) mantém o selo.
-- Idempotente.
-- ============================================================================

ALTER TABLE profissionais ADD COLUMN IF NOT EXISTS documento_modelo TEXT;
ALTER TABLE profissionais DROP CONSTRAINT IF EXISTS profissionais_documento_modelo_chk;
ALTER TABLE profissionais ADD CONSTRAINT profissionais_documento_modelo_chk
    CHECK (documento_modelo IS NULL OR documento_modelo IN ('cnh','rg'));

-- Recalcula o selo: frente e verso aprovados + (CNH ou CPF aprovado)
CREATE OR REPLACE FUNCTION public.recalcular_verificado(p_user UUID)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    UPDATE profissionais pr SET verificado =
        (SELECT COUNT(*) = 2 FROM documentos_recreador d
          WHERE d.user_id = p_user AND d.status = 'aprovado' AND d.tipo IN ('doc_frente','doc_verso'))
        AND (COALESCE(pr.documento_modelo, 'rg') = 'cnh'
             OR EXISTS (SELECT 1 FROM documentos_recreador d
                         WHERE d.user_id = p_user AND d.status = 'aprovado' AND d.tipo = 'cpf'))
     WHERE pr.user_id = p_user
$$;
REVOKE EXECUTE ON FUNCTION public.recalcular_verificado(UUID) FROM anon, authenticated, public;

CREATE OR REPLACE FUNCTION public.definir_modelo_documento(p_modelo TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF p_modelo NOT IN ('cnh','rg') THEN RAISE EXCEPTION 'TIPO_INVALIDO'; END IF;
    UPDATE profissionais SET documento_modelo = p_modelo WHERE user_id = auth.uid();
    PERFORM public.recalcular_verificado(auth.uid());
END;
$$;

CREATE OR REPLACE FUNCTION public.enviar_documento(p_tipo TEXT, p_path TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF p_tipo NOT IN ('doc_frente','doc_verso','cpf') THEN RAISE EXCEPTION 'TIPO_INVALIDO'; END IF;
    IF split_part(p_path, '/', 1) <> auth.uid()::text OR p_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$' THEN
        RAISE EXCEPTION 'ARQUIVO_INVALIDO';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM profissionais WHERE user_id = auth.uid()) THEN RAISE EXCEPTION 'Apenas recreadores'; END IF;
    INSERT INTO documentos_recreador (user_id, tipo, path) VALUES (auth.uid(), p_tipo, p_path)
    ON CONFLICT (user_id, tipo) DO UPDATE
       SET path = EXCLUDED.path, status = 'enviado', motivo = NULL, enviado_em = NOW(), conferido_em = NULL;
    PERFORM public.recalcular_verificado(auth.uid());
END;
$$;

CREATE OR REPLACE FUNCTION public.meus_documentos()
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT jsonb_build_object(
        'foto', (SELECT foto_path FROM profissionais WHERE user_id = auth.uid()),
        'verificado', COALESCE((SELECT verificado FROM profissionais WHERE user_id = auth.uid()), FALSE),
        'modelo', (SELECT COALESCE(pr.documento_modelo,
                      CASE WHEN EXISTS (SELECT 1 FROM documentos_recreador d WHERE d.user_id = pr.user_id) THEN 'rg' END)
                     FROM profissionais pr WHERE pr.user_id = auth.uid()),
        'documentos', COALESCE((SELECT jsonb_agg(jsonb_build_object('tipo', d.tipo, 'status', d.status, 'motivo', d.motivo))
                                  FROM documentos_recreador d WHERE d.user_id = auth.uid()), '[]'::jsonb))
$$;

CREATE OR REPLACE FUNCTION public.admin_listar_documentos()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.sou_admin() THEN RAISE EXCEPTION 'Apenas administradores'; END IF;
    RETURN COALESCE((
        SELECT jsonb_agg(x ORDER BY x->>'pendentes' DESC, x->>'nome') FROM (
            SELECT jsonb_build_object(
                'user_id', pr.user_id, 'nome', pr.nome, 'email', pr.email, 'verificado', pr.verificado,
                'modelo', COALESCE(pr.documento_modelo, 'rg'),
                'pendentes', (SELECT COUNT(*) FROM documentos_recreador d WHERE d.user_id = pr.user_id AND d.status = 'enviado'
                                 AND (d.tipo <> 'cpf' OR COALESCE(pr.documento_modelo, 'rg') = 'rg')),
                'documentos', (SELECT jsonb_agg(jsonb_build_object('id', d.id, 'tipo', d.tipo, 'path', d.path,
                                  'status', d.status, 'motivo', d.motivo, 'enviado_em', d.enviado_em) ORDER BY d.tipo)
                                 FROM documentos_recreador d WHERE d.user_id = pr.user_id
                                  AND (d.tipo <> 'cpf' OR COALESCE(pr.documento_modelo, 'rg') = 'rg'))) AS x
              FROM profissionais pr
             WHERE EXISTS (SELECT 1 FROM documentos_recreador d WHERE d.user_id = pr.user_id)) t), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_conferir_documento(p_id UUID, p_aprovar BOOLEAN, p_motivo TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_user UUID;
BEGIN
    IF NOT public.sou_admin() THEN RAISE EXCEPTION 'Apenas administradores'; END IF;
    IF NOT p_aprovar AND NULLIF(trim(COALESCE(p_motivo, '')), '') IS NULL THEN RAISE EXCEPTION 'MOTIVO_OBRIGATORIO'; END IF;
    UPDATE documentos_recreador
       SET status = CASE WHEN p_aprovar THEN 'aprovado' ELSE 'recusado' END,
           motivo = CASE WHEN p_aprovar THEN NULL ELSE left(trim(p_motivo), 200) END,
           conferido_em = NOW()
     WHERE id = p_id RETURNING user_id INTO v_user;
    IF v_user IS NULL THEN RAISE EXCEPTION 'DOCUMENTO_NAO_ENCONTRADO'; END IF;
    PERFORM public.recalcular_verificado(v_user);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.definir_modelo_documento(TEXT) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.definir_modelo_documento(TEXT) TO authenticated;
