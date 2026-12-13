-- ========================================================
-- LGPD (Opção A): registro do aceite dos termos, "Meus dados" e "Excluir minha conta".
-- Idempotente. Rodar no SQL Editor do Supabase.
-- ========================================================

-- 1. Aceite dos Termos/Política: guardado no perfil, com data e versão do texto.
--    O cadastro envia aceite_versao nos metadados; este gatilho (antes de inserir o perfil)
--    copia para a coluna, sem mexer em handle_new_user.
ALTER TABLE perfis ADD COLUMN IF NOT EXISTS aceite_termos_em TIMESTAMPTZ;
ALTER TABLE perfis ADD COLUMN IF NOT EXISTS aceite_termos_versao TEXT;

CREATE OR REPLACE FUNCTION public.perfis_registrar_aceite()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_versao TEXT;
BEGIN
    SELECT left(raw_user_meta_data->>'aceite_versao', 20) INTO v_versao FROM auth.users WHERE id = NEW.id;
    IF v_versao IS NOT NULL AND v_versao <> '' THEN
        NEW.aceite_termos_em := NOW();
        NEW.aceite_termos_versao := v_versao;
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS perfis_aceite ON perfis;
CREATE TRIGGER perfis_aceite BEFORE INSERT ON perfis FOR EACH ROW EXECUTE FUNCTION public.perfis_registrar_aceite();

-- 2. Meus dados: tudo o que a Margenta guarda sobre quem está logado (sem o conteúdo dos documentos).
CREATE OR REPLACE FUNCTION public.meus_dados()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid UUID := auth.uid(); v JSONB;
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'NAO_AUTENTICADO'; END IF;
    SELECT jsonb_build_object(
        'conta', (SELECT jsonb_build_object('email', u.email, 'criada_em', u.created_at) FROM auth.users u WHERE u.id = v_uid),
        'perfil', (SELECT jsonb_build_object('tipo', p.tipo, 'nome', p.nome, 'empresa_nome', p.empresa_nome,
                        'aceite_termos_em', p.aceite_termos_em, 'aceite_termos_versao', p.aceite_termos_versao)
                     FROM perfis p WHERE p.id = v_uid),
        'ficha_recreador', (SELECT to_jsonb(r) FROM (
                SELECT pr.nome, pr.email, pr.telefone, pr.pix_chave, pr.especialidades, pr.apresentacao,
                       pr.disponivel_rede, pr.status, pr.foto_path IS NOT NULL AS tem_foto, pr.verificado
                  FROM profissionais pr WHERE pr.user_id = v_uid) r),
        'documentos_enviados', COALESCE((SELECT jsonb_agg(jsonb_build_object('tipo', d.tipo, 'status', d.status, 'enviado_em', d.enviado_em))
                  FROM documentos_recreador d WHERE d.user_id = v_uid), '[]'::jsonb),
        'convites', COALESCE((SELECT jsonb_agg(jsonb_build_object('evento_id', c.evento_id, 'status', c.status))
                  FROM convites_escala c JOIN profissionais pr ON pr.id = c.profissional_id WHERE pr.user_id = v_uid), '[]'::jsonb),
        'eventos_criados', (SELECT COUNT(*) FROM eventos e WHERE e.proprietario_id = v_uid),
        'assinatura', (SELECT to_jsonb(a) FROM (SELECT * FROM assinaturas WHERE empresa_id = v_uid) a)
    ) INTO v;
    RETURN v;
END;
$$;

-- 3. Excluir minha conta. Apaga a ficha (e, em cascata, convites, avaliações, notas e equipes),
--    os documentos e, por fim, o login (que leva o perfil, os eventos e a assinatura da empresa).
--    Os arquivos (foto e documentos) são apagados pelo app ANTES desta chamada.
CREATE OR REPLACE FUNCTION public.excluir_minha_conta()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid UUID := auth.uid();
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'NAO_AUTENTICADO'; END IF;
    IF EXISTS (SELECT 1 FROM admins WHERE user_id = v_uid) THEN RAISE EXCEPTION 'ADMIN_NAO_PODE_EXCLUIR'; END IF;
    DELETE FROM push_inscricoes WHERE user_id = v_uid;
    DELETE FROM documentos_recreador WHERE user_id = v_uid;
    DELETE FROM profissionais WHERE user_id = v_uid;
    DELETE FROM auth.users WHERE id = v_uid;
END;
$$;

-- 4. Caminhos dos arquivos do usuário (foto e documentos), para o app apagá-los do Storage ao excluir a conta.
CREATE OR REPLACE FUNCTION public.meus_arquivos()
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT jsonb_build_object(
        'fotos', COALESCE((SELECT jsonb_agg(foto_path) FROM profissionais WHERE user_id = auth.uid() AND foto_path IS NOT NULL), '[]'::jsonb),
        'documentos', COALESCE((SELECT jsonb_agg(path) FROM documentos_recreador WHERE user_id = auth.uid()), '[]'::jsonb))
$$;

REVOKE ALL ON FUNCTION public.meus_dados(), public.excluir_minha_conta(), public.meus_arquivos() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.meus_dados(), public.excluir_minha_conta(), public.meus_arquivos() TO authenticated;
