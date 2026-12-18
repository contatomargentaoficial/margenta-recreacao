-- ========================================================
-- MARGENTA RECREAÇÃO - "Monitor de evento" passa a se chamar "Coordenador de evento" (também por dentro).
-- Renomeia tabelas, colunas, índices, gatilho, políticas, a marca na equipe, o tipo de perfil e TODAS as funções
-- (monitor_* -> coordenador_*, empresa_do_monitor, nome_do_monitor, convite_monitor_info, equipe_definir_monitor...),
-- com os códigos de erro (SO_MONITOR -> SO_COORDENADOR...). Dados, convites e tokens já enviados ficam como estão.
--
-- NÃO MEXE no formulário pós-festa por link: formularios.tipo continua 'monitor' (é o feedback da equipe, outra coisa).
-- As funções desse formulário (que citam 'pos_festa') ficam intactas.
-- Pré-requisitos: 20270132. Rodar uma vez (as renomeações falham se repetidas, de propósito).
-- ========================================================

SET check_function_bodies = off;

-- 1) Tabelas, colunas, índices, gatilho e políticas
ALTER TABLE public.monitor_convites RENAME TO coordenador_convites;
ALTER TABLE public.empresa_monitores RENAME TO empresa_coordenadores;
ALTER TABLE public.empresa_coordenadores RENAME COLUMN monitor_id TO coordenador_id;
ALTER TABLE public.equipe_membros RENAME COLUMN monitor TO coordenador;
ALTER INDEX public.idx_monitor_convites_empresa RENAME TO idx_coordenador_convites_empresa;
ALTER INDEX public.idx_empresa_monitores_empresa RENAME TO idx_empresa_coordenadores_empresa;
ALTER TRIGGER monitor_convites_limite ON public.coordenador_convites RENAME TO coordenador_convites_limite;
ALTER POLICY monitor_convites_dono ON public.coordenador_convites RENAME TO coordenador_convites_dono;
ALTER POLICY empresa_monitores_dono ON public.empresa_coordenadores RENAME TO empresa_coordenadores_dono;
ALTER POLICY empresa_monitores_dono_upd ON public.empresa_coordenadores RENAME TO empresa_coordenadores_dono_upd;

-- 2) Tipo de perfil (e o tipo guardado nos metadados da conta)
ALTER TABLE public.perfis DROP CONSTRAINT IF EXISTS perfis_tipo_check;
UPDATE public.perfis SET tipo = 'coordenador' WHERE tipo::text = 'monitor';
ALTER TABLE public.perfis ADD CONSTRAINT perfis_tipo_check CHECK (tipo::text IN ('proprietario', 'recreador', 'coordenador'));
UPDATE auth.users SET raw_user_meta_data = jsonb_set(raw_user_meta_data, '{tipo}', '"coordenador"')
 WHERE raw_user_meta_data->>'tipo' = 'monitor';

-- 3) Funções: renomeia todas primeiro (assim uma pode chamar a outra) e depois reescreve cada corpo.
--    Fica de fora quem trata do formulário pós-festa (cita 'pos_festa'), que continua com 'monitor'.
CREATE OR REPLACE FUNCTION public._troca_coord(t TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $f$
    SELECT replace(replace(replace(replace(replace(replace(t,
        'monitores', 'coordenadores'), 'Monitores', 'Coordenadores'), 'MONITORES', 'COORDENADORES'),
        'monitor', 'coordenador'), 'Monitor', 'Coordenador'), 'MONITOR', 'COORDENADOR')
$f$;

DO $$
DECLARE
    r RECORD;
    g RECORD;
    v_sig TEXT;
    v_acl aclitem[];
BEGIN
    CREATE TEMP TABLE _fn_coord ON COMMIT DROP AS
    SELECT p.oid AS fn_oid, p.proname::text AS antigo, public._troca_coord(p.proname::text) AS novo,
           pg_get_function_identity_arguments(p.oid) AS args, pg_get_functiondef(p.oid) AS def
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.prokind = 'f'
       AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
       AND (p.proname ILIKE '%monitor%' OR pg_get_functiondef(p.oid) ILIKE '%monitor%')
       AND pg_get_functiondef(p.oid) NOT ILIKE '%pos_festa%'
       AND p.proname <> '_troca_coord';

    -- 3a) novo nome (mantém permissões, gatilhos e dependências)
    FOR r IN SELECT * FROM _fn_coord WHERE antigo <> novo LOOP
        EXECUTE format('ALTER FUNCTION public.%I(%s) RENAME TO %I', r.antigo, r.args, r.novo);
    END LOOP;

    -- 3b) novo corpo. Se o Postgres não deixar trocar no lugar (nome de parâmetro ou coluna do retorno mudou),
    --     apaga e recria, devolvendo as mesmas permissões.
    FOR r IN SELECT * FROM _fn_coord LOOP
        BEGIN
            EXECUTE public._troca_coord(r.def);
        EXCEPTION WHEN invalid_function_definition THEN
            v_sig := r.fn_oid::regprocedure::text;
            SELECT COALESCE(p.proacl, acldefault('f', p.proowner)) INTO v_acl FROM pg_proc p WHERE p.oid = r.fn_oid;
            EXECUTE 'DROP FUNCTION ' || v_sig;
            EXECUTE public._troca_coord(r.def);
            EXECUTE 'REVOKE ALL ON FUNCTION ' || v_sig || ' FROM PUBLIC, anon, authenticated, service_role';
            FOR g IN SELECT grantee FROM aclexplode(v_acl) WHERE privilege_type = 'EXECUTE' LOOP
                IF g.grantee = 0 THEN
                    EXECUTE 'GRANT EXECUTE ON FUNCTION ' || v_sig || ' TO PUBLIC';
                ELSIF EXISTS (SELECT 1 FROM pg_roles WHERE oid = g.grantee AND rolname IN ('anon', 'authenticated', 'service_role')) THEN
                    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO %I', v_sig, pg_get_userbyid(g.grantee));
                END IF;
            END LOOP;
        END;
    END LOOP;
END $$;

DROP FUNCTION public._troca_coord(TEXT);

RESET check_function_bodies;
