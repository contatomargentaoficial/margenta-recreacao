-- ========================================================
-- Formulários por link: adaptados ao tipo de festa e já preenchidos com o que está cadastrado
--  - formulario_publico passa a devolver "atual" (só no formulário de dados da festa): endereço, horários,
--    tema, homenageado, nº de pessoas e faixa etária da festa, para o cliente conferir e corrigir.
--    NÃO volta: CPF, nascimento, filhos nem o que o cliente mais respondeu em outros campos. O link
--    continua sendo um código de 64 caracteres, com prazo e podendo ser desligado.
--  - formulario_responder aceita o endereço em uma linha ("local"). A regra continua: resposta só
--    preenche o vazio; se for diferente do que a empresa tem, vai para "conflitos".
-- Só substitui as duas funções (create or replace); idempotente.
-- ========================================================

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
        'atual', CASE WHEN f.tipo = 'pos_sinal' THEN jsonb_build_object(
            'local', n.local, 'horario', n.horario, 'horario_fim', n.horario_fim, 'tema', n.tema,
            'homenageado', n.homenageado, 'criancas', n.criancas, 'idade', n.idade) END,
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
        -- Formulário que já veio com o endereço cadastrado manda a linha inteira em "local"
        IF v_local IS NULL THEN v_local := public._form_txt(p_dados, 'local', 200); END IF;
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
