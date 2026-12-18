-- ========================================================
-- MARGENTA RECREAÇÃO - CADASTRO SIMPLES DA EMPRESA + CONSENTIMENTO (LGPD)
-- 1) O cadastro inicial pede só nome da empresa, nome do proprietário, e-mail e senha
--    (ou entra com Google). O restante (CPF/CNPJ, endereço, Pix) é pedido no primeiro acesso.
-- 2) Consentimento sobre os dados cadastrais: guarda DATA e VERSÃO do texto aceito.
-- 3) Entrada com Google: cria o perfil de empresa de quem ainda não tem perfil.
-- 4) "Apagar meus dados cadastrais" (CPF/CNPJ, endereço e consentimento) sem apagar a conta.
-- Pré-requisito: 20261222_dados_empresa.sql. Idempotente.
-- ========================================================

ALTER TABLE public.empresa_dados ADD COLUMN IF NOT EXISTS consentimento_em TIMESTAMPTZ;
ALTER TABLE public.empresa_dados ADD COLUMN IF NOT EXISTS consentimento_versao TEXT;

-- Salva os dados cadastrais E registra o consentimento (versão do texto + data) de uma vez.
-- A data só muda quando a versão do texto muda (aceite repetido da mesma versão não apaga o histórico).
CREATE OR REPLACE FUNCTION public.salvar_cadastro_empresa(
    p_doc_tipo TEXT, p_documento TEXT, p_cep TEXT, p_logradouro TEXT, p_numero TEXT,
    p_complemento TEXT, p_bairro TEXT, p_cidade TEXT, p_uf TEXT, p_consentimento_versao TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid UUID := auth.uid(); v_versao TEXT := left(btrim(COALESCE(p_consentimento_versao, '')), 20);
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'NAO_AUTENTICADO'; END IF;
    IF v_versao = '' THEN RAISE EXCEPTION 'CONSENTIMENTO_OBRIGATORIO'; END IF;
    PERFORM public.salvar_dados_empresa(p_doc_tipo, p_documento, p_cep, p_logradouro, p_numero,
                                        p_complemento, p_bairro, p_cidade, p_uf);
    UPDATE empresa_dados
       SET consentimento_em = CASE WHEN consentimento_versao IS DISTINCT FROM v_versao OR consentimento_em IS NULL THEN NOW() ELSE consentimento_em END,
           consentimento_versao = v_versao
     WHERE empresa_id = v_uid;
END;
$$;

-- Só o consentimento (empresa que já tinha os dados, de antes desta regra, e só confirma).
CREATE OR REPLACE FUNCTION public.registrar_consentimento_empresa(p_versao TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid UUID := auth.uid(); v_versao TEXT := left(btrim(COALESCE(p_versao, '')), 20);
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'NAO_AUTENTICADO'; END IF;
    IF v_versao = '' THEN RAISE EXCEPTION 'CONSENTIMENTO_OBRIGATORIO'; END IF;
    UPDATE empresa_dados
       SET consentimento_em = CASE WHEN consentimento_versao IS DISTINCT FROM v_versao OR consentimento_em IS NULL THEN NOW() ELSE consentimento_em END,
           consentimento_versao = v_versao
     WHERE empresa_id = v_uid;
    IF NOT FOUND THEN RAISE EXCEPTION 'SEM_DADOS_CADASTRAIS'; END IF;
END;
$$;

-- Direito de eliminação: apaga CPF/CNPJ, endereço e o consentimento. A conta e os eventos continuam.
CREATE OR REPLACE FUNCTION public.apagar_dados_empresa()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'NAO_AUTENTICADO'; END IF;
    DELETE FROM empresa_dados WHERE empresa_id = auth.uid();
END;
$$;

-- Entrada com Google: a conta nasce em auth.users sem tipo (handle_new_user não cria perfil).
-- A pessoa informa o nome da empresa e aceita os termos; aqui nasce o perfil de empresa
-- (a assinatura em 'teste' é criada pelo gatilho de perfis). Só vale para conta Google sem perfil.
CREATE OR REPLACE FUNCTION public.criar_perfil_empresa_google(p_nome TEXT, p_empresa_nome TEXT, p_aceite_versao TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid UUID := auth.uid(); v_email TEXT; v_google BOOLEAN; v_nome TEXT := btrim(COALESCE(p_nome, '')); v_emp TEXT := btrim(COALESCE(p_empresa_nome, ''));
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'NAO_AUTENTICADO'; END IF;
    SELECT u.email, COALESCE(u.raw_app_meta_data->'providers' ? 'google', FALSE) INTO v_email, v_google FROM auth.users u WHERE u.id = v_uid;
    IF NOT COALESCE(v_google, FALSE) THEN RAISE EXCEPTION 'SO_GOOGLE'; END IF;
    IF EXISTS (SELECT 1 FROM perfis WHERE id = v_uid) THEN RAISE EXCEPTION 'PERFIL_JA_EXISTE'; END IF;
    IF v_nome = '' THEN v_nome := split_part(COALESCE(v_email, ''), '@', 1); END IF;
    IF char_length(v_emp) < 2 OR char_length(v_emp) > 120 THEN RAISE EXCEPTION 'EMPRESA_NOME_INVALIDO'; END IF;
    IF btrim(COALESCE(p_aceite_versao, '')) = '' THEN RAISE EXCEPTION 'ACEITE_OBRIGATORIO'; END IF;
    INSERT INTO perfis (id, tipo, nome, empresa_nome, aceite_termos_em, aceite_termos_versao)
    VALUES (v_uid, 'proprietario', left(v_nome, 255), v_emp, NOW(), left(btrim(p_aceite_versao), 20));
END;
$$;

REVOKE ALL ON FUNCTION public.salvar_cadastro_empresa(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT),
  public.registrar_consentimento_empresa(TEXT), public.apagar_dados_empresa(),
  public.criar_perfil_empresa_google(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salvar_cadastro_empresa(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT),
  public.registrar_consentimento_empresa(TEXT), public.apagar_dados_empresa(),
  public.criar_perfil_empresa_google(TEXT, TEXT, TEXT) TO authenticated;
