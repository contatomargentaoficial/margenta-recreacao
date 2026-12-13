-- ========================================================
-- Cadastro completo da empresa: CPF ou CNPJ + endereço (CEP).
-- Dado pessoal (LGPD): fica numa tabela PRÓPRIA com RLS. Só a própria empresa e o admin leem.
-- Recreadores e outras empresas NÃO veem nada daqui. Idempotente.
-- Empresas já existentes seguem funcionando: a linha só existe depois que preencherem.
-- ========================================================

CREATE TABLE IF NOT EXISTS empresa_dados (
    empresa_id   UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    doc_tipo     TEXT NOT NULL CHECK (doc_tipo IN ('cpf', 'cnpj')),
    documento    TEXT NOT NULL,
    cep          TEXT NOT NULL CHECK (cep ~ '^[0-9]{8}$'),
    logradouro   TEXT NOT NULL CHECK (char_length(logradouro) BETWEEN 1 AND 200),
    numero       TEXT NOT NULL CHECK (char_length(numero) BETWEEN 1 AND 20),
    complemento  TEXT CHECK (char_length(complemento) <= 100),
    bairro       TEXT CHECK (char_length(bairro) <= 100),
    cidade       TEXT NOT NULL CHECK (char_length(cidade) BETWEEN 1 AND 100),
    uf           TEXT NOT NULL CHECK (uf ~ '^[A-Z]{2}$'),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT empresa_dados_doc_tamanho CHECK (
        (doc_tipo = 'cpf' AND documento ~ '^[0-9]{11}$') OR (doc_tipo = 'cnpj' AND documento ~ '^[0-9]{14}$'))
);
-- Um documento = uma empresa (evita cadastro duplicado/fraude simples)
CREATE UNIQUE INDEX IF NOT EXISTS empresa_dados_documento_uq ON empresa_dados (documento);

ALTER TABLE empresa_dados ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS empresa_dados_ler ON empresa_dados;
CREATE POLICY empresa_dados_ler ON empresa_dados FOR SELECT TO authenticated
    USING (empresa_id = auth.uid() OR public.sou_admin());
-- Sem política de INSERT/UPDATE/DELETE: a escrita só passa pela função abaixo (que valida).
REVOKE ALL ON empresa_dados FROM anon, authenticated;
GRANT SELECT ON empresa_dados TO authenticated;

-- Dígito verificador de CPF/CNPJ (mesma regra do app)
CREATE OR REPLACE FUNCTION public.documento_valido(p_tipo TEXT, p_doc TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
    n INT[]; soma INT; i INT; d1 INT; d2 INT;
    pesos1 INT[]; pesos2 INT[];
BEGIN
    IF p_tipo = 'cpf' THEN
        IF p_doc !~ '^[0-9]{11}$' OR p_doc ~ '^(.)\1{10}$' THEN RETURN FALSE; END IF;
        pesos1 := ARRAY[10,9,8,7,6,5,4,3,2]; pesos2 := ARRAY[11,10,9,8,7,6,5,4,3,2];
    ELSIF p_tipo = 'cnpj' THEN
        IF p_doc !~ '^[0-9]{14}$' OR p_doc ~ '^(.)\1{13}$' THEN RETURN FALSE; END IF;
        pesos1 := ARRAY[5,4,3,2,9,8,7,6,5,4,3,2]; pesos2 := ARRAY[6,5,4,3,2,9,8,7,6,5,4,3,2];
    ELSE
        RETURN FALSE;
    END IF;
    SELECT array_agg(c::int ORDER BY o) INTO n FROM regexp_split_to_table(p_doc, '') WITH ORDINALITY AS t(c, o);
    soma := 0;
    FOR i IN 1..array_length(pesos1, 1) LOOP soma := soma + n[i] * pesos1[i]; END LOOP;
    d1 := CASE WHEN soma % 11 < 2 THEN 0 ELSE 11 - soma % 11 END;
    soma := 0;
    FOR i IN 1..array_length(pesos2, 1) LOOP soma := soma + n[i] * pesos2[i]; END LOOP;
    d2 := CASE WHEN soma % 11 < 2 THEN 0 ELSE 11 - soma % 11 END;
    RETURN d1 = n[array_length(pesos1, 1) + 1] AND d2 = n[array_length(pesos2, 1) + 1];
END;
$$;

-- Salva/atualiza os dados da empresa logada (valida tudo no servidor).
CREATE OR REPLACE FUNCTION public.salvar_dados_empresa(
    p_doc_tipo TEXT, p_documento TEXT, p_cep TEXT, p_logradouro TEXT, p_numero TEXT,
    p_complemento TEXT, p_bairro TEXT, p_cidade TEXT, p_uf TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid UUID := auth.uid();
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'NAO_AUTENTICADO'; END IF;
    IF NOT EXISTS (SELECT 1 FROM perfis WHERE id = v_uid AND tipo = 'proprietario') THEN
        RAISE EXCEPTION 'SO_EMPRESA';
    END IF;
    IF NOT public.documento_valido(p_doc_tipo, p_documento) THEN RAISE EXCEPTION 'DOCUMENTO_INVALIDO'; END IF;
    IF EXISTS (SELECT 1 FROM empresa_dados WHERE documento = p_documento AND empresa_id <> v_uid) THEN
        RAISE EXCEPTION 'DOCUMENTO_JA_CADASTRADO';
    END IF;
    INSERT INTO empresa_dados (empresa_id, doc_tipo, documento, cep, logradouro, numero, complemento, bairro, cidade, uf, atualizado_em)
    VALUES (v_uid, p_doc_tipo, p_documento, p_cep, trim(p_logradouro), trim(p_numero), NULLIF(trim(p_complemento), ''),
            NULLIF(trim(p_bairro), ''), trim(p_cidade), upper(trim(p_uf)), NOW())
    ON CONFLICT (empresa_id) DO UPDATE SET
        doc_tipo = EXCLUDED.doc_tipo, documento = EXCLUDED.documento, cep = EXCLUDED.cep,
        logradouro = EXCLUDED.logradouro, numero = EXCLUDED.numero, complemento = EXCLUDED.complemento,
        bairro = EXCLUDED.bairro, cidade = EXCLUDED.cidade, uf = EXCLUDED.uf, atualizado_em = NOW();
END;
$$;

-- Cadastro novo: o app manda os dados nos metadados do signUp; ao criar o perfil da empresa, grava aqui.
-- Dado inválido/ausente nunca derruba o cadastro (empresas antigas e clientes velhos continuam funcionando).
CREATE OR REPLACE FUNCTION public.perfis_gravar_dados_empresa()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m JSONB;
BEGIN
    IF NEW.tipo <> 'proprietario' THEN RETURN NEW; END IF;
    SELECT raw_user_meta_data INTO m FROM auth.users WHERE id = NEW.id;
    IF m IS NULL OR COALESCE(m->>'documento', '') = '' THEN RETURN NEW; END IF;
    BEGIN
        IF public.documento_valido(m->>'doc_tipo', m->>'documento')
           AND NOT EXISTS (SELECT 1 FROM empresa_dados WHERE documento = m->>'documento') THEN
            INSERT INTO empresa_dados (empresa_id, doc_tipo, documento, cep, logradouro, numero, complemento, bairro, cidade, uf)
            VALUES (NEW.id, m->>'doc_tipo', m->>'documento', m->>'cep', trim(m->>'logradouro'), trim(m->>'numero'),
                    NULLIF(trim(m->>'complemento'), ''), NULLIF(trim(m->>'bairro'), ''), trim(m->>'cidade'), upper(trim(m->>'uf')));
        END IF;
    EXCEPTION WHEN OTHERS THEN
        NULL; -- CEP/endereço malformado: a empresa completa depois pelo painel
    END;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS perfis_dados_empresa ON perfis;
CREATE TRIGGER perfis_dados_empresa AFTER INSERT ON perfis FOR EACH ROW EXECUTE FUNCTION public.perfis_gravar_dados_empresa();

-- Admin: cidade/UF/bairro e documento de cada empresa (para localizar e conferir cadastros).
CREATE OR REPLACE FUNCTION public.admin_listar_dados_empresas()
RETURNS TABLE (empresa_id UUID, doc_tipo TEXT, documento TEXT, cidade TEXT, uf TEXT, bairro TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.sou_admin() THEN RAISE EXCEPTION 'Acesso restrito'; END IF;
    RETURN QUERY SELECT d.empresa_id, d.doc_tipo, d.documento, d.cidade, d.uf, d.bairro FROM empresa_dados d;
END;
$$;

-- Meus dados (LGPD): inclui os dados cadastrais da empresa na exportação.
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

REVOKE ALL ON FUNCTION public.documento_valido(TEXT, TEXT), public.salvar_dados_empresa(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT),
  public.admin_listar_dados_empresas(), public.meus_dados() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.documento_valido(TEXT, TEXT), public.salvar_dados_empresa(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT),
  public.admin_listar_dados_empresas(), public.meus_dados() TO authenticated;
