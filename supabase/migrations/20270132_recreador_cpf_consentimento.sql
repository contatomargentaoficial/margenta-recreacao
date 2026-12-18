-- ========================================================
-- MARGENTA RECREAÇÃO - CPF DO RECREADOR COM CONSENTIMENTO (LGPD)
-- Quem entra numa equipe (link aberto ou fechado, link pessoal ou "Entrar" com conta existente) informa o CPF
-- e dá um aceite explícito, separado dos termos, autorizando a empresa a guardar nome, WhatsApp, PIX e CPF.
--
-- PRIVACIDADE
--  * O CPF fica numa tabela própria (profissional_cpf) SEM acesso direto para ninguém (RLS ligada, sem policy,
--    sem grant). Só se lê por funções: o próprio recreador (meu_cpf) e a EMPRESA DONA da equipe (equipe_cpfs),
--    e só de quem aceitou (equipe_membros.consentimento_em). Monitor e outras empresas nunca veem.
--  * O aceite é por empresa: data/hora e versão do texto em equipe_membros.
--  * Retirar o aceite = sair da equipe, apagar o cadastro que a empresa guardou (equipe_convites) e, se não restar
--    nenhuma equipe com aceite, apagar o CPF.
--  * Quem recusa pelo link pessoal tem o cadastro da empresa (equipe_convites) apagado.
-- Pré-requisitos: 20270125 (equipe_convites), 20270122 (entrar_na_equipe), 20270117 (_form_cpf_valido). Idempotente.
-- ========================================================

CREATE TABLE IF NOT EXISTS public.profissional_cpf (
    profissional_id UUID PRIMARY KEY REFERENCES public.profissionais(id) ON DELETE CASCADE,
    cpf             TEXT NOT NULL CHECK (cpf ~ '^[0-9]{11}$'),
    atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.profissional_cpf ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profissional_cpf FROM anon, authenticated;
GRANT SELECT ON public.profissional_cpf TO service_role;

ALTER TABLE public.equipe_membros ADD COLUMN IF NOT EXISTS consentimento_em     TIMESTAMPTZ;
ALTER TABLE public.equipe_membros ADD COLUMN IF NOT EXISTS consentimento_versao TEXT;

-- Saiu da equipe (por qualquer caminho): se não sobrou equipe com aceite, o CPF é apagado.
CREATE OR REPLACE FUNCTION public.trg_equipe_membro_sai()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
    DELETE FROM profissional_cpf c
     WHERE c.profissional_id = OLD.profissional_id
       AND NOT EXISTS (SELECT 1 FROM equipe_membros m WHERE m.profissional_id = OLD.profissional_id AND m.consentimento_em IS NOT NULL);
    RETURN OLD;
END;
$$;
DROP TRIGGER IF EXISTS equipe_membro_sai ON public.equipe_membros;
CREATE TRIGGER equipe_membro_sai AFTER DELETE ON public.equipe_membros
    FOR EACH ROW EXECUTE FUNCTION public.trg_equipe_membro_sai();
REVOKE EXECUTE ON FUNCTION public.trg_equipe_membro_sai() FROM public, anon, authenticated;

-- Normaliza e valida (só dígitos, dígito verificador).
CREATE OR REPLACE FUNCTION public._cpf_limpo(p TEXT)
RETURNS TEXT LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE v TEXT := regexp_replace(COALESCE(p, ''), '\D', '', 'g');
BEGIN
    IF NOT public._form_cpf_valido(v) THEN RAISE EXCEPTION 'CPF_INVALIDO'; END IF;
    RETURN v;
END;
$$;
REVOKE EXECUTE ON FUNCTION public._cpf_limpo(TEXT) FROM public, anon, authenticated;

-- Cadastro por link: o CPF e o aceite vêm nos metadados da conta. Sem CPF válido e aceite, a pessoa NÃO entra
-- na equipe (a conta de recreador nasce normal, privada).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
    meta JSONB := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
    v_tipo TEXT := meta->>'tipo';
    v_nome TEXT := COALESCE(NULLIF(meta->>'nome', ''), split_part(NEW.email, '@', 1));
    v_empresa UUID;
    v_prof UUID;
    v_mc monitor_convites%ROWTYPE;
    v_cpf TEXT := regexp_replace(COALESCE(meta->>'cpf', ''), '\D', '', 'g');
    v_versao TEXT := NULLIF(btrim(COALESCE(meta->>'consentimento_versao', '')), '');
BEGIN
    IF v_tipo = 'monitor' THEN
        SELECT * INTO v_mc FROM monitor_convites
         WHERE token = meta->>'monitor_token' AND char_length(COALESCE(meta->>'monitor_token', '')) >= 32
           AND usado_por IS NULL FOR UPDATE;
        IF NOT FOUND THEN RETURN NEW; END IF;   -- sem link válido não nasce perfil
        INSERT INTO perfis (id, tipo, nome) VALUES (NEW.id, 'monitor', v_nome) ON CONFLICT (id) DO NOTHING;
        INSERT INTO empresa_monitores (monitor_id, empresa_id, nome) VALUES (NEW.id, v_mc.empresa_id, v_nome)
        ON CONFLICT (monitor_id) DO NOTHING;
        UPDATE monitor_convites SET usado_por = NEW.id, usado_em = NOW() WHERE id = v_mc.id;
        RETURN NEW;
    END IF;

    IF v_tipo IS NULL OR v_tipo NOT IN ('proprietario', 'recreador') THEN
        RETURN NEW;
    END IF;

    INSERT INTO perfis (id, tipo, nome, empresa_nome)
    VALUES (NEW.id, v_tipo, v_nome, NULLIF(meta->>'empresa_nome', ''))
    ON CONFLICT (id) DO NOTHING;

    IF v_tipo = 'recreador' THEN
        SELECT p.id INTO v_empresa FROM perfis p
        WHERE p.tipo = 'proprietario' AND p.id::text = meta->>'empresa_id';
        -- Entrar na equipe exige CPF válido + aceite explícito
        IF v_empresa IS NOT NULL AND (v_versao IS NULL OR NOT public._form_cpf_valido(v_cpf)) THEN
            v_empresa := NULL;
        END IF;

        INSERT INTO profissionais (nome, email, telefone, pix_chave, especialidades, disponivel_rede, empresa_id, user_id)
        VALUES (
            v_nome,
            NEW.email,
            COALESCE(meta->>'telefone', ''),
            NULLIF(meta->>'pix_chave', ''),
            COALESCE(ARRAY(SELECT jsonb_array_elements_text(meta->'especialidades')), '{}'),
            COALESCE((meta->>'disponivel_rede')::boolean, FALSE),
            v_empresa,
            NEW.id
        )
        ON CONFLICT (email) DO UPDATE
           SET user_id = EXCLUDED.user_id, nome = EXCLUDED.nome, telefone = EXCLUDED.telefone,
               pix_chave = EXCLUDED.pix_chave, especialidades = EXCLUDED.especialidades,
               disponivel_rede = EXCLUDED.disponivel_rede
         WHERE profissionais.user_id IS NULL
        RETURNING id INTO v_prof;

        IF v_empresa IS NOT NULL AND v_prof IS NOT NULL THEN
            INSERT INTO profissional_cpf (profissional_id, cpf) VALUES (v_prof, v_cpf)
            ON CONFLICT (profissional_id) DO UPDATE SET cpf = EXCLUDED.cpf, atualizado_em = NOW();
            INSERT INTO equipe_membros (empresa_id, profissional_id, consentimento_em, consentimento_versao)
            VALUES (v_empresa, v_prof, NOW(), left(v_versao, 20))
            ON CONFLICT (empresa_id, profissional_id) DO UPDATE
               SET consentimento_em = NOW(), consentimento_versao = EXCLUDED.consentimento_versao;
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

-- Quem já tem conta (ou o link pessoal depois da confirmação de e-mail) aceita e entra na equipe numa só chamada.
-- Com token: também marca o cadastro da empresa como "entrou".
CREATE OR REPLACE FUNCTION public.aceitar_equipe(p_empresa UUID, p_cpf TEXT, p_versao TEXT, p_token TEXT DEFAULT NULL)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
    v_prof UUID := public.meu_profissional_id();
    v_cpf TEXT;
    v_nome TEXT;
    v_c equipe_convites%ROWTYPE;
BEGIN
    IF v_prof IS NULL THEN RAISE EXCEPTION 'SO_RECREADOR'; END IF;
    IF btrim(COALESCE(p_versao, '')) = '' THEN RAISE EXCEPTION 'ACEITE_OBRIGATORIO'; END IF;
    v_cpf := public._cpf_limpo(p_cpf);
    IF p_token IS NOT NULL THEN
        SELECT * INTO v_c FROM equipe_convites WHERE token = p_token AND char_length(p_token) >= 32 AND empresa_id = p_empresa FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'LINK_EQUIPE_INVALIDO'; END IF;
        IF v_c.profissional_id IS NOT NULL AND v_c.profissional_id <> v_prof THEN RAISE EXCEPTION 'LINK_EQUIPE_USADO'; END IF;
    END IF;
    v_nome := public.entrar_na_equipe(p_empresa);   -- valida empresa e equipe fechada
    INSERT INTO profissional_cpf (profissional_id, cpf) VALUES (v_prof, v_cpf)
    ON CONFLICT (profissional_id) DO UPDATE SET cpf = EXCLUDED.cpf, atualizado_em = NOW();
    UPDATE equipe_membros SET consentimento_em = NOW(), consentimento_versao = left(btrim(p_versao), 20)
     WHERE empresa_id = p_empresa AND profissional_id = v_prof;
    IF p_token IS NOT NULL THEN
        UPDATE equipe_convites SET profissional_id = v_prof, entrou_em = COALESCE(entrou_em, NOW()) WHERE id = v_c.id;
    END IF;
    RETURN v_nome;
END;
$$;

-- O link pessoal só liga o cadastro a quem já deu o aceite a esta empresa.
CREATE OR REPLACE FUNCTION public.vincular_convite_equipe(p_token TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
    v_prof UUID := public.meu_profissional_id();
    v_c equipe_convites%ROWTYPE;
    v_nome TEXT;
BEGIN
    IF v_prof IS NULL THEN RAISE EXCEPTION 'SO_RECREADOR'; END IF;
    SELECT * INTO v_c FROM equipe_convites WHERE token = p_token AND char_length(p_token) >= 32 FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'LINK_EQUIPE_INVALIDO'; END IF;
    IF v_c.profissional_id IS NOT NULL AND v_c.profissional_id <> v_prof THEN RAISE EXCEPTION 'LINK_EQUIPE_USADO'; END IF;
    IF NOT EXISTS (SELECT 1 FROM equipe_membros WHERE empresa_id = v_c.empresa_id AND profissional_id = v_prof AND consentimento_em IS NOT NULL) THEN
        RAISE EXCEPTION 'CONSENTIMENTO_OBRIGATORIO';
    END IF;
    v_nome := public.entrar_na_equipe(v_c.empresa_id);
    UPDATE equipe_convites SET profissional_id = v_prof, entrou_em = COALESCE(entrou_em, NOW()) WHERE id = v_c.id;
    RETURN v_nome;
END;
$$;

-- Quem recusa pelo link pessoal (ainda sem conta, por isso anon): o cadastro que a empresa fez é apagado. Só se ainda não foi usado.
CREATE OR REPLACE FUNCTION public.recusar_convite_equipe(p_token TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n INTEGER;
BEGIN
    DELETE FROM equipe_convites WHERE token = p_token AND char_length(COALESCE(p_token, '')) >= 32 AND profissional_id IS NULL;
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n > 0;
END;
$$;

-- Retirar o consentimento: sai da equipe, apaga o cadastro guardado pela empresa e (se não houver outra equipe com aceite) o CPF.
CREATE OR REPLACE FUNCTION public.retirar_consentimento_equipe(p_empresa UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_prof UUID := public.meu_profissional_id();
BEGIN
    IF v_prof IS NULL THEN RAISE EXCEPTION 'SO_RECREADOR'; END IF;
    PERFORM public.sair_da_equipe(p_empresa);
    DELETE FROM equipe_convites WHERE empresa_id = p_empresa AND profissional_id = v_prof;
END;
$$;

-- Situação do aceite do recreador logado em cada equipe (sem mostrar o CPF inteiro).
CREATE OR REPLACE FUNCTION public.meus_aceites_equipe()
RETURNS TABLE(empresa_id UUID, consentimento_em TIMESTAMPTZ, consentimento_versao TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT m.empresa_id, m.consentimento_em, m.consentimento_versao FROM equipe_membros m
     WHERE m.profissional_id = public.meu_profissional_id()
$$;

-- O recreador vê o próprio CPF (para conferir ou corrigir).
CREATE OR REPLACE FUNCTION public.meu_cpf()
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT c.cpf FROM profissional_cpf c WHERE c.profissional_id = public.meu_profissional_id()
$$;

-- A EMPRESA vê o CPF de quem está na equipe dela E aceitou. Monitor e outras empresas: nada.
CREATE OR REPLACE FUNCTION public.equipe_cpfs()
RETURNS TABLE(profissional_id UUID, cpf TEXT, consentimento_em TIMESTAMPTZ)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
    IF auth.uid() IS NULL OR NOT public.sou_proprietario() THEN RAISE EXCEPTION 'SO_PROPRIETARIO'; END IF;
    RETURN QUERY
    SELECT m.profissional_id, c.cpf, m.consentimento_em
      FROM equipe_membros m JOIN profissional_cpf c ON c.profissional_id = m.profissional_id
     WHERE m.empresa_id = auth.uid() AND m.consentimento_em IS NOT NULL;
END;
$$;

-- Equipe da empresa: também diz quem já deu o aceite (para a empresa saber quem falta).
DROP FUNCTION IF EXISTS public.equipe_da_empresa();
CREATE FUNCTION public.equipe_da_empresa()
RETURNS TABLE(profissional_id UUID, nome TEXT, tem_conta BOOLEAN, monitor BOOLEAN, especialidades TEXT[], aceitou BOOLEAN)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
    IF auth.uid() IS NULL OR NOT public.sou_proprietario() THEN RAISE EXCEPTION 'SO_PROPRIETARIO'; END IF;
    RETURN QUERY
    SELECT pr.id, pr.nome::text, pr.user_id IS NOT NULL, m.monitor, pr.especialidades, m.consentimento_em IS NOT NULL
      FROM equipe_membros m JOIN profissionais pr ON pr.id = m.profissional_id
     WHERE m.empresa_id = auth.uid() ORDER BY pr.nome;
END;
$$;

-- Exportar meus dados (LGPD) passa a incluir o CPF e os aceites.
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
        'dados_empresa', (SELECT to_jsonb(d) - 'empresa_id' FROM empresa_dados d WHERE d.empresa_id = v_uid),
        'ficha_recreador', (SELECT to_jsonb(r) FROM (
                SELECT pr.nome, pr.email, pr.telefone, pr.pix_chave, pr.especialidades, pr.apresentacao,
                       pr.disponivel_rede, pr.status, pr.foto_path IS NOT NULL AS tem_foto, pr.verificado,
                       (SELECT c.cpf FROM profissional_cpf c WHERE c.profissional_id = pr.id) AS cpf
                  FROM profissionais pr WHERE pr.user_id = v_uid) r),
        'aceites_equipe', COALESCE((SELECT jsonb_agg(jsonb_build_object('empresa_id', m.empresa_id, 'consentimento_em', m.consentimento_em, 'versao', m.consentimento_versao))
                  FROM equipe_membros m JOIN profissionais pr ON pr.id = m.profissional_id WHERE pr.user_id = v_uid), '[]'::jsonb),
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

REVOKE EXECUTE ON FUNCTION public.aceitar_equipe(UUID, TEXT, TEXT, TEXT), public.vincular_convite_equipe(TEXT),
  public.recusar_convite_equipe(TEXT), public.retirar_consentimento_equipe(UUID), public.meus_aceites_equipe(),
  public.meu_cpf(), public.equipe_cpfs(), public.equipe_da_empresa(), public.meus_dados() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.aceitar_equipe(UUID, TEXT, TEXT, TEXT), public.vincular_convite_equipe(TEXT),
  public.retirar_consentimento_equipe(UUID), public.meus_aceites_equipe(), public.meu_cpf(), public.equipe_cpfs(),
  public.equipe_da_empresa(), public.meus_dados() TO authenticated;
GRANT EXECUTE ON FUNCTION public.recusar_convite_equipe(TEXT) TO anon, authenticated;
