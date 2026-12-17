-- ========================================================
-- MARGENTA RECREAÇÃO - FORMULÁRIOS POR LINK (CRM, etapa 3)
-- Três formulários públicos, sem login, que alimentam a ficha do cliente:
--   pos_sinal : o cliente completa filhos, endereço da festa, tema, homenageado, horários,
--               quantidade de crianças, faixa etária, dor/desejo e o que a criança gosta.
--               CPF só se ele marcar o consentimento.
--   pos_festa : o cliente dá nota de 1 a 5 e conta o que mais gostou e o que melhorar.
--   monitor   : o monitor/equipe do evento dá o feedback da festa (até 10 respostas).
--
-- PRIVACIDADE (LGPD) E SEGURANÇA
--  - O visitante NÃO lê tabelas. Só chama formulario_publico(token) e formulario_responder(token, dados),
--    com um código aleatório de 64 caracteres que abre UM formulário de UMA festa.
--  - formulario_publico devolve só: nome da empresa (e marca), nome da festa, data, primeiro nome do
--    cliente. Nenhum dado já cadastrado volta para o visitante (ninguém vê endereço, filhos nem CPF).
--  - Só a empresa dona lê as respostas (RLS). Mensalidade atrasada/cancelada desliga os links.
--  - O link expira (45 dias, renovável) e a empresa pode desligar e religar.
--  - Anti-abuso: tamanhos limitados, 1 resposta por formulário do cliente, no máximo 10 do monitor,
--    no máximo 10 filhos por envio (30 por cliente, já limitado pelo banco).
--  - O CPF digitado nunca fica na cópia das respostas; só vai ao cadastro se o cliente consentiu
--    (e a regra do banco continua exigindo o consentimento registrado).
-- REGRA DE OURO: a resposta preenche o que está vazio. Se a empresa já tinha preenchido o campo e o
-- valor do cliente é diferente, NADA é sobrescrito: a diferença fica em "conflitos" e a empresa decide
-- (formulario_resolver: usar o do cliente ou manter o seu).
-- Pós-festa e monitor só aceitam resposta a partir do dia da festa.
-- Pré-requisitos: 20270115_ficha_cliente.sql e 20270116_filtros_clientes.sql. Idempotente.
-- ========================================================

-- 0. O que a criança gosta (para a reativação mostrar o que o cliente gostou)
ALTER TABLE public.crm_filhos ADD COLUMN IF NOT EXISTS gosta TEXT;
ALTER TABLE public.crm_filhos DROP CONSTRAINT IF EXISTS crm_filhos_gosta_chk;
ALTER TABLE public.crm_filhos ADD CONSTRAINT crm_filhos_gosta_chk CHECK (char_length(gosta) <= 300);

-- 1. Formulários
CREATE TABLE IF NOT EXISTS public.crm_formularios (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id   UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    negocio_id   UUID NOT NULL REFERENCES public.crm_negocios(id) ON DELETE CASCADE,
    tipo         TEXT NOT NULL CHECK (tipo IN ('pos_sinal', 'pos_festa', 'monitor')),
    token        TEXT NOT NULL DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
    link_ativo   BOOLEAN NOT NULL DEFAULT TRUE,
    expira_em    TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '45 days',
    aberto_em    TIMESTAMPTZ,
    abertos      INTEGER NOT NULL DEFAULT 0,
    respondido_em TIMESTAMPTZ,
    -- cópia das respostas (sem CPF); o cliente tem 1, o monitor até 10
    respostas    JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(respostas) = 'array' AND jsonb_array_length(respostas) <= 10),
    -- campo -> valor do cliente que ficou de fora porque a empresa já tinha outro valor
    conflitos    JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(conflitos) = 'object'),
    criado_em    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (negocio_id, tipo)
);
CREATE UNIQUE INDEX IF NOT EXISTS crm_formularios_token_uq ON public.crm_formularios (token);
CREATE INDEX IF NOT EXISTS idx_crm_formularios_empresa ON public.crm_formularios (empresa_id);

ALTER TABLE public.crm_formularios ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_formularios_ler ON public.crm_formularios;
CREATE POLICY crm_formularios_ler ON public.crm_formularios FOR SELECT TO authenticated USING (empresa_id = auth.uid());
DROP POLICY IF EXISTS crm_formularios_prazo ON public.crm_formularios;
CREATE POLICY crm_formularios_prazo ON public.crm_formularios FOR UPDATE TO authenticated
    USING (empresa_id = auth.uid()) WITH CHECK (empresa_id = auth.uid());
REVOKE ALL ON public.crm_formularios FROM anon, authenticated;
GRANT SELECT ON public.crm_formularios TO authenticated;
-- A empresa só liga/desliga e renova o prazo por aqui; o resto muda pelas funções abaixo.
GRANT UPDATE (link_ativo, expira_em) ON public.crm_formularios TO authenticated;

DROP TRIGGER IF EXISTS crm_formularios_plano ON public.crm_formularios;
CREATE TRIGGER crm_formularios_plano BEFORE INSERT OR UPDATE OR DELETE ON public.crm_formularios
    FOR EACH ROW EXECUTE FUNCTION public.trg_crm_checar_plano();

-- 2. Funções de apoio (internas: ninguém as chama de fora)
CREATE OR REPLACE FUNCTION public._form_txt(j JSONB, k TEXT, p_max INTEGER)
RETURNS TEXT LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE v TEXT;
BEGIN
    IF j->k IS NULL OR jsonb_typeof(j->k) = 'null' THEN RETURN NULL; END IF;
    IF jsonb_typeof(j->k) <> 'string' THEN RAISE EXCEPTION 'FORMULARIO_DADOS'; END IF;
    v := btrim(regexp_replace(j->>k, '[[:cntrl:]]', ' ', 'g'));
    IF char_length(v) > p_max THEN RAISE EXCEPTION 'FORMULARIO_DADOS'; END IF;
    RETURN NULLIF(v, '');
END;
$$;

CREATE OR REPLACE FUNCTION public._form_data(j JSONB, k TEXT, p_min DATE, p_max DATE)
RETURNS DATE LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE v TEXT := public._form_txt(j, k, 10); d DATE;
BEGIN
    IF v IS NULL THEN RETURN NULL; END IF;
    IF v !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'FORMULARIO_DADOS'; END IF;
    BEGIN d := v::DATE; EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'FORMULARIO_DADOS'; END;
    IF d < p_min OR d > p_max THEN RAISE EXCEPTION 'FORMULARIO_DADOS'; END IF;
    RETURN d;
END;
$$;

CREATE OR REPLACE FUNCTION public._form_hora(j JSONB, k TEXT)
RETURNS TEXT LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE v TEXT := public._form_txt(j, k, 5);
BEGIN
    IF v IS NULL THEN RETURN NULL; END IF;
    IF v !~ '^([01]\d|2[0-3]):[0-5]\d$' THEN RAISE EXCEPTION 'FORMULARIO_DADOS'; END IF;
    RETURN v;
END;
$$;

CREATE OR REPLACE FUNCTION public._form_cpf_valido(p TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE s INTEGER; r INTEGER; i INTEGER;
BEGIN
    IF p IS NULL OR p !~ '^\d{11}$' OR p ~ '^(\d)\1{10}$' THEN RETURN FALSE; END IF;
    FOR n IN 9..10 LOOP
        s := 0;
        FOR i IN 1..n LOOP s := s + substr(p, i, 1)::INTEGER * (n + 2 - i); END LOOP;
        r := (s * 10) % 11;
        IF r = 10 THEN r := 0; END IF;
        IF r <> substr(p, n + 1, 1)::INTEGER THEN RETURN FALSE; END IF;
    END LOOP;
    RETURN TRUE;
END;
$$;

-- Grava UM campo da festa ou do cliente sem sobrescrever o que a empresa já preencheu.
-- Devolve 'gravado', 'igual' (já era esse valor) ou 'conflito' (já havia outro valor e p_forcar é falso).
CREATE OR REPLACE FUNCTION public._formulario_aplicar(p_negocio UUID, p_campo TEXT, p_valor TEXT, p_forcar BOOLEAN)
RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_tabela TEXT; v_tipo TEXT; v_id UUID; v_vazio BOOLEAN; v_igual BOOLEAN;
BEGIN
    IF p_valor IS NULL THEN RETURN 'igual'; END IF;
    v_tipo := CASE p_campo
        WHEN 'local' THEN 'text' WHEN 'tema' THEN 'text' WHEN 'homenageado' THEN 'text' WHEN 'idade' THEN 'text'
        WHEN 'horario' THEN 'time' WHEN 'horario_fim' THEN 'time' WHEN 'criancas' THEN 'integer'
        WHEN 'homenageado_nasc' THEN 'date' WHEN 'nota_festa' THEN 'smallint'
        WHEN 'feedback_contratante' THEN 'text' WHEN 'feedback_equipe' THEN 'text'
        WHEN 'faixa_etaria' THEN 'text' WHEN 'dor_desejo' THEN 'text' WHEN 'cpf' THEN 'text'
        ELSE NULL END;
    IF v_tipo IS NULL THEN RAISE EXCEPTION 'FORMULARIO_DADOS'; END IF;
    v_tabela := CASE WHEN p_campo IN ('faixa_etaria', 'dor_desejo', 'cpf') THEN 'crm_clientes' ELSE 'crm_negocios' END;
    IF v_tabela = 'crm_clientes' THEN
        SELECT cliente_id INTO v_id FROM crm_negocios WHERE id = p_negocio;
    ELSE
        v_id := p_negocio;
    END IF;

    EXECUTE format('SELECT (%1$I IS NULL OR btrim(%1$I::text) = ''''), (%1$I IS NOT DISTINCT FROM $2::%2$s) FROM public.%3$I WHERE id = $1',
                   p_campo, v_tipo, v_tabela)
       INTO v_vazio, v_igual USING v_id, p_valor;
    IF v_igual THEN RETURN 'igual'; END IF;
    IF NOT v_vazio AND NOT p_forcar THEN RETURN 'conflito'; END IF;

    IF p_campo = 'cpf' THEN
        UPDATE crm_clientes SET cpf = p_valor, cpf_consentimento_em = COALESCE(cpf_consentimento_em, NOW()) WHERE id = v_id;
    ELSE
        EXECUTE format('UPDATE public.%1$I SET %2$I = $2::%3$s WHERE id = $1', v_tabela, p_campo, v_tipo) USING v_id, p_valor;
    END IF;
    RETURN 'gravado';
END;
$$;
REVOKE EXECUTE ON FUNCTION public._formulario_aplicar(UUID, TEXT, TEXT, BOOLEAN) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._form_txt(JSONB, TEXT, INTEGER), public._form_data(JSONB, TEXT, DATE, DATE),
    public._form_hora(JSONB, TEXT), public._form_cpf_valido(TEXT) FROM public, anon, authenticated;

-- 3. Empresa: cria (uma vez) e devolve o link de cada formulário da festa
CREATE OR REPLACE FUNCTION public.formulario_link(p_negocio UUID, p_tipo TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_empresa UUID := auth.uid();
    f crm_formularios;
BEGIN
    IF v_empresa IS NULL OR NOT EXISTS (SELECT 1 FROM crm_negocios WHERE id = p_negocio AND empresa_id = v_empresa) THEN
        RAISE EXCEPTION 'FORMULARIO_INDISPONIVEL';
    END IF;
    IF p_tipo NOT IN ('pos_sinal', 'pos_festa', 'monitor') THEN RAISE EXCEPTION 'FORMULARIO_DADOS'; END IF;
    IF NOT public.crm_pode_editar(v_empresa) THEN RAISE EXCEPTION 'CRM_PLANO_ATRASADO'; END IF;
    INSERT INTO crm_formularios (empresa_id, negocio_id, tipo) VALUES (v_empresa, p_negocio, p_tipo)
    ON CONFLICT (negocio_id, tipo) DO NOTHING;
    SELECT * INTO f FROM crm_formularios WHERE negocio_id = p_negocio AND tipo = p_tipo;
    RETURN jsonb_build_object('id', f.id, 'token', f.token, 'link_ativo', f.link_ativo, 'expira_em', f.expira_em);
END;
$$;

-- Empresa decide um conflito: usar o valor do cliente (p_aceitar) ou manter o seu.
-- p_campo: nome do campo ou 'filho:<id>:nascimento' / 'filho:<id>:gosta'.
CREATE OR REPLACE FUNCTION public.formulario_resolver(p_formulario UUID, p_campo TEXT, p_aceitar BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_empresa UUID := auth.uid();
    f crm_formularios;
    v_valor TEXT;
    p TEXT[];
BEGIN
    SELECT * INTO f FROM crm_formularios WHERE id = p_formulario AND empresa_id = v_empresa FOR UPDATE;
    IF v_empresa IS NULL OR NOT FOUND OR NOT (f.conflitos ? p_campo) THEN RAISE EXCEPTION 'FORMULARIO_INDISPONIVEL'; END IF;
    IF NOT public.crm_pode_editar(v_empresa) THEN RAISE EXCEPTION 'CRM_PLANO_ATRASADO'; END IF;
    v_valor := f.conflitos->>p_campo;
    IF p_aceitar THEN
        IF p_campo LIKE 'filho:%' THEN
            p := string_to_array(p_campo, ':');
            IF p[3] = 'nascimento' THEN
                UPDATE crm_filhos SET nascimento = v_valor::DATE WHERE id = p[2]::UUID AND empresa_id = v_empresa;
            ELSIF p[3] = 'gosta' THEN
                UPDATE crm_filhos SET gosta = v_valor WHERE id = p[2]::UUID AND empresa_id = v_empresa;
            END IF;
        ELSE
            PERFORM public._formulario_aplicar(f.negocio_id, p_campo, v_valor, TRUE);
        END IF;
    END IF;
    UPDATE crm_formularios SET conflitos = conflitos - p_campo WHERE id = f.id;
END;
$$;

-- 4. Cliente / monitor (sem login)
CREATE OR REPLACE FUNCTION public.formulario_publico(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    f crm_formularios;
    n crm_negocios;
    v_empresa TEXT;
    v_cliente TEXT;
BEGIN
    IF char_length(COALESCE(p_token, '')) <> 64 THEN RETURN NULL; END IF;
    SELECT * INTO f FROM crm_formularios WHERE token = p_token AND link_ativo AND expira_em > NOW();
    IF NOT FOUND OR NOT public.crm_pode_editar(f.empresa_id) THEN RETURN NULL; END IF;
    SELECT * INTO n FROM crm_negocios WHERE id = f.negocio_id;
    SELECT COALESCE(NULLIF(btrim(empresa_nome), ''), nome) INTO v_empresa FROM perfis WHERE id = f.empresa_id;
    SELECT split_part(btrim(nome), ' ', 1) INTO v_cliente FROM crm_clientes WHERE id = n.cliente_id;

    UPDATE crm_formularios SET aberto_em = COALESCE(aberto_em, NOW()), abertos = abertos + 1 WHERE id = f.id;

    RETURN jsonb_build_object(
        'tipo', f.tipo, 'empresa', v_empresa, 'marca', public.marca_publica(f.empresa_id),
        'titulo', n.titulo, 'data_evento', n.data_evento, 'cliente', v_cliente,
        'segmento', n.segmento,
        'respondido', (f.tipo <> 'monitor' AND jsonb_array_length(f.respostas) >= 1)
                      OR (f.tipo = 'monitor' AND jsonb_array_length(f.respostas) >= 10),
        'cedo', (f.tipo <> 'pos_sinal' AND (n.data_evento IS NULL OR n.data_evento > public.hoje_br()))
    );
END;
$$;

-- Erros: FORMULARIO_INDISPONIVEL, FORMULARIO_CEDO, FORMULARIO_JA_RESPONDIDO, FORMULARIO_DADOS
CREATE OR REPLACE FUNCTION public.formulario_responder(p_token TEXT, p_dados JSONB)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    f crm_formularios;
    n crm_negocios;
    hoje DATE := public.hoje_br();
    v_conf JSONB := '{}'::jsonb;
    v_copia JSONB;
    v_res TEXT;
    v_kid JSONB;
    v_kids JSONB;
    v_nome TEXT; v_nasc DATE; v_gosta TEXT; v_fid UUID; v_fnasc DATE; v_fgosta TEXT;
    v_novos INTEGER := 0;
    v_rua TEXT; v_num TEXT; v_comp TEXT; v_bairro TEXT; v_cidade TEXT; v_uf TEXT; v_local TEXT;
    v_faixa TEXT; v_cpf TEXT; v_nota INTEGER; v_a TEXT; v_b TEXT; v_texto TEXT; v_atual TEXT; v_criancas INTEGER;
BEGIN
    IF char_length(COALESCE(p_token, '')) <> 64 OR p_dados IS NULL OR jsonb_typeof(p_dados) <> 'object'
       OR char_length(p_dados::TEXT) > 20000 THEN
        RAISE EXCEPTION 'FORMULARIO_INDISPONIVEL';
    END IF;
    SELECT * INTO f FROM crm_formularios WHERE token = p_token AND link_ativo AND expira_em > NOW() FOR UPDATE;
    IF NOT FOUND OR NOT public.crm_pode_editar(f.empresa_id) THEN RAISE EXCEPTION 'FORMULARIO_INDISPONIVEL'; END IF;
    SELECT * INTO n FROM crm_negocios WHERE id = f.negocio_id;
    IF f.tipo <> 'pos_sinal' AND (n.data_evento IS NULL OR n.data_evento > hoje) THEN RAISE EXCEPTION 'FORMULARIO_CEDO'; END IF;
    IF (f.tipo = 'monitor' AND jsonb_array_length(f.respostas) >= 10) OR (f.tipo <> 'monitor' AND jsonb_array_length(f.respostas) >= 1) THEN
        RAISE EXCEPTION 'FORMULARIO_JA_RESPONDIDO';
    END IF;

    IF f.tipo = 'pos_sinal' THEN
        -- Endereço da festa vira o "local" da festa (uma linha)
        v_rua := public._form_txt(p_dados, 'rua', 120); v_num := public._form_txt(p_dados, 'numero', 20);
        v_comp := public._form_txt(p_dados, 'complemento', 60); v_bairro := public._form_txt(p_dados, 'bairro', 80);
        v_cidade := public._form_txt(p_dados, 'cidade', 80); v_uf := upper(public._form_txt(p_dados, 'uf', 2));
        IF v_uf IS NOT NULL AND v_uf !~ '^[A-Z]{2}$' THEN RAISE EXCEPTION 'FORMULARIO_DADOS'; END IF;
        v_local := NULLIF(concat_ws(', ',
            NULLIF(concat_ws(', ', v_rua, v_num), ''),
            v_comp, v_bairro,
            NULLIF(concat_ws('/', v_cidade, v_uf), '')), '');
        IF char_length(v_local) > 200 THEN v_local := left(v_local, 200); END IF;

        v_faixa := public._form_txt(p_dados, 'faixa_etaria', 40);
        IF jsonb_typeof(p_dados->'criancas') = 'number' THEN
            v_criancas := (p_dados->>'criancas')::NUMERIC::INTEGER;
            IF v_criancas < 0 OR v_criancas > 1000 THEN RAISE EXCEPTION 'FORMULARIO_DADOS'; END IF;
        ELSIF p_dados->'criancas' IS NOT NULL AND jsonb_typeof(p_dados->'criancas') <> 'null' THEN
            RAISE EXCEPTION 'FORMULARIO_DADOS';
        END IF;

        -- Campos da festa e do cliente: preenche o vazio, guarda a diferença como conflito
        FOR v_nome, v_texto IN
            SELECT * FROM (VALUES
                ('local', v_local),
                ('tema', public._form_txt(p_dados, 'tema', 80)),
                ('homenageado', public._form_txt(p_dados, 'homenageado', 80)),
                ('homenageado_nasc', public._form_data(p_dados, 'homenageado_nasc', DATE '1900-01-01', hoje)::TEXT),
                ('horario', public._form_hora(p_dados, 'horario')),
                ('horario_fim', public._form_hora(p_dados, 'horario_fim')),
                ('criancas', v_criancas::TEXT),
                ('idade', v_faixa),
                ('faixa_etaria', v_faixa),
                ('dor_desejo', public._form_txt(p_dados, 'dor_desejo', 1000))
            ) AS t(campo, valor)
        LOOP
            IF v_texto IS NULL THEN CONTINUE; END IF;
            v_res := public._formulario_aplicar(f.negocio_id, v_nome, v_texto, FALSE);
            IF v_res = 'conflito' THEN v_conf := v_conf || jsonb_build_object(v_nome, v_texto); END IF;
        END LOOP;

        -- CPF: só com consentimento explícito e CPF válido
        IF p_dados->'cpf_consentimento' = 'true'::jsonb THEN
            v_cpf := regexp_replace(COALESCE(public._form_txt(p_dados, 'cpf', 14), ''), '\D', '', 'g');
            IF v_cpf <> '' THEN
                IF NOT public._form_cpf_valido(v_cpf) THEN RAISE EXCEPTION 'FORMULARIO_DADOS'; END IF;
                v_res := public._formulario_aplicar(f.negocio_id, 'cpf', v_cpf, FALSE);
                IF v_res = 'conflito' THEN v_conf := v_conf || jsonb_build_object('cpf', v_cpf); END IF;
            END IF;
        END IF;

        -- Filhos (até 10 por envio): cria os novos e completa os que já existem sem sobrescrever
        v_kids := COALESCE(p_dados->'filhos', '[]'::jsonb);
        IF jsonb_typeof(v_kids) <> 'array' OR jsonb_array_length(v_kids) > 10 THEN RAISE EXCEPTION 'FORMULARIO_DADOS'; END IF;
        FOR v_kid IN SELECT * FROM jsonb_array_elements(v_kids) LOOP
            IF jsonb_typeof(v_kid) <> 'object' THEN RAISE EXCEPTION 'FORMULARIO_DADOS'; END IF;
            v_nome := public._form_txt(v_kid, 'nome', 80);
            v_nasc := public._form_data(v_kid, 'nascimento', DATE '1990-01-01', hoje);
            v_gosta := public._form_txt(v_kid, 'gosta', 300);
            IF v_nome IS NULL THEN CONTINUE; END IF;
            SELECT id, nascimento, gosta INTO v_fid, v_fnasc, v_fgosta FROM crm_filhos
             WHERE cliente_id = n.cliente_id AND lower(btrim(nome)) = lower(v_nome) ORDER BY criado_em LIMIT 1;
            IF v_fid IS NULL THEN
                BEGIN
                    INSERT INTO crm_filhos (empresa_id, cliente_id, nome, nascimento, gosta)
                    VALUES (f.empresa_id, n.cliente_id, v_nome, v_nasc, v_gosta);
                    v_novos := v_novos + 1;
                EXCEPTION WHEN OTHERS THEN
                    IF SQLERRM NOT LIKE '%CRM_LIMITE_FILHOS%' THEN RAISE; END IF;
                END;
            ELSE
                IF v_nasc IS NOT NULL THEN
                    IF v_fnasc IS NULL THEN UPDATE crm_filhos SET nascimento = v_nasc WHERE id = v_fid;
                    ELSIF v_fnasc <> v_nasc THEN v_conf := v_conf || jsonb_build_object('filho:' || v_fid || ':nascimento', v_nasc::TEXT);
                    END IF;
                END IF;
                IF v_gosta IS NOT NULL THEN
                    IF COALESCE(btrim(v_fgosta), '') = '' THEN UPDATE crm_filhos SET gosta = v_gosta WHERE id = v_fid;
                    ELSIF v_fgosta <> v_gosta THEN v_conf := v_conf || jsonb_build_object('filho:' || v_fid || ':gosta', v_gosta);
                    END IF;
                END IF;
            END IF;
        END LOOP;
        IF v_novos > 0 THEN UPDATE crm_clientes SET sem_filhos = FALSE WHERE id = n.cliente_id; END IF;

        -- Cópia das respostas, sem o CPF
        v_copia := (p_dados - 'cpf' - 'cpf_consentimento') || jsonb_build_object('cpf_informado', v_cpf IS NOT NULL AND v_cpf <> '');

    ELSIF f.tipo = 'pos_festa' THEN
        IF jsonb_typeof(p_dados->'nota') <> 'number' THEN RAISE EXCEPTION 'FORMULARIO_DADOS'; END IF;
        v_nota := (p_dados->>'nota')::NUMERIC::INTEGER;
        IF v_nota < 1 OR v_nota > 5 THEN RAISE EXCEPTION 'FORMULARIO_DADOS'; END IF;
        v_a := public._form_txt(p_dados, 'gostou', 450);
        v_b := public._form_txt(p_dados, 'melhorar', 450);
        v_res := public._formulario_aplicar(f.negocio_id, 'nota_festa', v_nota::TEXT, FALSE);
        IF v_res = 'conflito' THEN v_conf := v_conf || jsonb_build_object('nota_festa', v_nota::TEXT); END IF;
        v_texto := NULLIF(concat_ws(E'\n',
            CASE WHEN v_a IS NOT NULL THEN 'O que mais gostou: ' || v_a END,
            CASE WHEN v_b IS NOT NULL THEN 'O que melhorar: ' || v_b END), '');
        IF v_texto IS NOT NULL THEN
            v_res := public._formulario_aplicar(f.negocio_id, 'feedback_contratante', v_texto, FALSE);
            IF v_res = 'conflito' THEN v_conf := v_conf || jsonb_build_object('feedback_contratante', v_texto); END IF;
        END IF;
        v_copia := jsonb_build_object('nota', v_nota, 'gostou', v_a, 'melhorar', v_b);

    ELSE -- monitor
        v_nome := public._form_txt(p_dados, 'nome', 60);
        v_a := public._form_txt(p_dados, 'correu', 400);
        v_b := public._form_txt(p_dados, 'melhorar', 400);
        IF v_a IS NULL AND v_b IS NULL THEN RAISE EXCEPTION 'FORMULARIO_DADOS'; END IF;
        v_texto := concat_ws(E'\n',
            COALESCE(v_nome, 'Equipe') || ':',
            CASE WHEN v_a IS NOT NULL THEN 'Como foi: ' || v_a END,
            CASE WHEN v_b IS NOT NULL THEN 'O que melhorar: ' || v_b END);
        SELECT feedback_equipe INTO v_atual FROM crm_negocios WHERE id = f.negocio_id;
        v_atual := concat_ws(E'\n\n', NULLIF(btrim(COALESCE(v_atual, '')), ''), v_texto);
        -- O campo da ficha comporta 1000 caracteres; o que passar disso fica só na cópia da resposta
        IF char_length(v_atual) <= 1000 THEN UPDATE crm_negocios SET feedback_equipe = v_atual WHERE id = f.negocio_id; END IF;
        v_copia := jsonb_build_object('nome', v_nome, 'correu', v_a, 'melhorar', v_b);
    END IF;

    UPDATE crm_formularios
       SET respostas = respostas || jsonb_build_array(v_copia || jsonb_build_object('em', NOW())),
           conflitos = conflitos || v_conf,
           respondido_em = NOW(), aberto_em = COALESCE(aberto_em, NOW())
     WHERE id = f.id;
    RETURN jsonb_build_object('ok', TRUE);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.formulario_link(UUID, TEXT), public.formulario_resolver(UUID, TEXT, BOOLEAN) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.formulario_link(UUID, TEXT), public.formulario_resolver(UUID, TEXT, BOOLEAN) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.formulario_publico(TEXT), public.formulario_responder(TEXT, JSONB) FROM public;
GRANT EXECUTE ON FUNCTION public.formulario_publico(TEXT), public.formulario_responder(TEXT, JSONB) TO anon, authenticated;
