-- ============================================================================
-- MARGENTA RECREAÇÃO - FOTO E DOCUMENTOS DO RECREADOR
--
--  1. Foto: bucket público "fotos-recreador" (até 2 MB, JPG/PNG/WebP). O nome do arquivo é
--     aleatório; cada recreador só grava na própria pasta. Aparece no perfil para as empresas.
--  2. Documentos (RG/CNH frente, RG/CNH verso, CPF): bucket PRIVADO "documentos-recreador"
--     (até 5 MB, JPG/PNG/WebP/PDF). Só o dono e o admin leem. Empresa nunca vê o arquivo.
--  3. Conferência manual pelo admin; com os 3 documentos aprovados o recreador ganha o selo
--     "verificado" (que as empresas veem no perfil). Reenviar um documento volta a conferir
--     e tira o selo.
--  Novos tipos (antecedentes, comprovante...) entram só ampliando o CHECK de "tipo".
-- Idempotente.
-- ============================================================================

ALTER TABLE profissionais ADD COLUMN IF NOT EXISTS foto_path TEXT;
ALTER TABLE profissionais ADD COLUMN IF NOT EXISTS verificado BOOLEAN NOT NULL DEFAULT FALSE;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES
  ('fotos-recreador', 'fotos-recreador', TRUE, 2097152, ARRAY['image/jpeg','image/png','image/webp']),
  ('documentos-recreador', 'documentos-recreador', FALSE, 5242880, ARRAY['image/jpeg','image/png','image/webp','application/pdf'])
ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public, file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Pasta de cada um = id do usuário. Foto é pública para leitura (bucket público).
DROP POLICY IF EXISTS foto_gravar ON storage.objects;
CREATE POLICY foto_gravar ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'fotos-recreador' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS foto_apagar ON storage.objects;
CREATE POLICY foto_apagar ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'fotos-recreador' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS doc_gravar ON storage.objects;
CREATE POLICY doc_gravar ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'documentos-recreador' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS doc_ler ON storage.objects;
CREATE POLICY doc_ler ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'documentos-recreador'
         AND ((storage.foldername(name))[1] = auth.uid()::text OR public.sou_admin()));
DROP POLICY IF EXISTS doc_apagar ON storage.objects;
CREATE POLICY doc_apagar ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'documentos-recreador'
         AND ((storage.foldername(name))[1] = auth.uid()::text OR public.sou_admin()));

CREATE TABLE IF NOT EXISTS documentos_recreador (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    tipo        TEXT NOT NULL CHECK (tipo IN ('doc_frente','doc_verso','cpf')),
    path        TEXT NOT NULL,
    status      TEXT NOT NULL DEFAULT 'enviado' CHECK (status IN ('enviado','aprovado','recusado')),
    motivo      TEXT CHECK (motivo IS NULL OR length(motivo) <= 200),
    enviado_em  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    conferido_em TIMESTAMPTZ,
    UNIQUE (user_id, tipo)
);
ALTER TABLE documentos_recreador ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON documentos_recreador FROM anon, authenticated; -- só por função

-- ---------- FOTO ----------
CREATE OR REPLACE FUNCTION public.salvar_foto(p_path TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF p_path IS NOT NULL AND (split_part(p_path, '/', 1) <> auth.uid()::text OR p_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$') THEN
        RAISE EXCEPTION 'ARQUIVO_INVALIDO';
    END IF;
    UPDATE profissionais SET foto_path = p_path WHERE user_id = auth.uid();
END;
$$;

-- ---------- DOCUMENTOS ----------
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
    UPDATE profissionais SET verificado = FALSE WHERE user_id = auth.uid();
END;
$$;

CREATE OR REPLACE FUNCTION public.meus_documentos()
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT jsonb_build_object(
        'foto', (SELECT foto_path FROM profissionais WHERE user_id = auth.uid()),
        'verificado', COALESCE((SELECT verificado FROM profissionais WHERE user_id = auth.uid()), FALSE),
        'documentos', COALESCE((SELECT jsonb_agg(jsonb_build_object('tipo', d.tipo, 'status', d.status, 'motivo', d.motivo))
                                  FROM documentos_recreador d WHERE d.user_id = auth.uid()), '[]'::jsonb))
$$;

-- ---------- ADMIN ----------
CREATE OR REPLACE FUNCTION public.admin_listar_documentos()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.sou_admin() THEN RAISE EXCEPTION 'Apenas administradores'; END IF;
    RETURN COALESCE((
        SELECT jsonb_agg(x ORDER BY x->>'pendentes' DESC, x->>'nome') FROM (
            SELECT jsonb_build_object(
                'user_id', pr.user_id, 'nome', pr.nome, 'email', pr.email, 'verificado', pr.verificado,
                'pendentes', (SELECT COUNT(*) FROM documentos_recreador d WHERE d.user_id = pr.user_id AND d.status = 'enviado'),
                'documentos', (SELECT jsonb_agg(jsonb_build_object('id', d.id, 'tipo', d.tipo, 'path', d.path,
                                  'status', d.status, 'motivo', d.motivo, 'enviado_em', d.enviado_em) ORDER BY d.tipo)
                                 FROM documentos_recreador d WHERE d.user_id = pr.user_id)) AS x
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
    UPDATE profissionais SET verificado =
        (SELECT COUNT(*) = 3 FROM documentos_recreador WHERE user_id = v_user AND status = 'aprovado')
     WHERE user_id = v_user;
END;
$$;

-- ---------- PERFIL PARA A EMPRESA (agora com foto e selo; nunca o documento) ----------
CREATE OR REPLACE FUNCTION public.perfil_recreador(p_prof UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v JSONB;
BEGIN
    IF NOT public.posso_ver_perfil(p_prof) THEN RAISE EXCEPTION 'RECREADOR_NAO_ENCONTRADO'; END IF;
    SELECT jsonb_build_object(
        'id', pr.id,
        'nome', pr.nome,
        'especialidades', COALESCE(to_jsonb(pr.especialidades), '[]'::jsonb),
        'apresentacao', pr.apresentacao,
        'foto', pr.foto_path,
        'verificado', pr.verificado,
        'total', (SELECT COUNT(*) FROM avaliacoes_recreador a WHERE a.profissional_id = pr.id),
        'media', (SELECT ROUND(AVG(a.nota)::numeric, 1) FROM avaliacoes_recreador a WHERE a.profissional_id = pr.id),
        'pode_avaliar', public.pode_avaliar(auth.uid(), pr.id),
        'minha_avaliacao', (SELECT jsonb_build_object('nota', a.nota, 'comentario', a.comentario)
                              FROM avaliacoes_recreador a WHERE a.profissional_id = pr.id AND a.empresa_id = auth.uid()),
        'avaliacoes', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                       'empresa', COALESCE(p.empresa_nome, p.nome), 'nota', a.nota,
                       'comentario', a.comentario, 'data', a.atualizado_em,
                       'minha', a.empresa_id = auth.uid())
                     ORDER BY a.atualizado_em DESC)
              FROM avaliacoes_recreador a LEFT JOIN perfis p ON p.id = a.empresa_id
             WHERE a.profissional_id = pr.id), '[]'::jsonb)
    ) INTO v FROM profissionais pr WHERE pr.id = p_prof;
    RETURN v;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.salvar_foto(TEXT), public.enviar_documento(TEXT, TEXT), public.meus_documentos(),
  public.admin_listar_documentos(), public.admin_conferir_documento(UUID, BOOLEAN, TEXT), public.perfil_recreador(UUID)
  FROM anon, public;
GRANT EXECUTE ON FUNCTION public.salvar_foto(TEXT), public.enviar_documento(TEXT, TEXT), public.meus_documentos(),
  public.admin_listar_documentos(), public.admin_conferir_documento(UUID, BOOLEAN, TEXT), public.perfil_recreador(UUID)
  TO authenticated;
