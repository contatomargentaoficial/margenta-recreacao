-- ========================================================
-- MARGENTA RECREAÇÃO - CRM E PAINEL DE EVENTOS SINCRONIZADOS
-- 1. Evento criado no painel aparece sozinho no CRM (festa fechada, com cliente).
-- 2. Festa fechada no CRM que precisa de freelancers abre a escala no painel
--    (evento + vagas por talento + convites) com um RPC: crm_abrir_escala.
-- 3. Data, horário, local e título ficam iguais nos dois lados; evento cancelado
--    no painel vira "perdido" no CRM.
-- Pré-requisitos: 20261226_crm.sql, 20261227_crm_plano.sql, 20261228_crm_funil.sql e as
-- migrações de vagas por talento. Idempotente. Nada é apagado.
-- ========================================================

ALTER TABLE public.crm_negocios
    ADD COLUMN IF NOT EXISTS horario_fim TIME,
    ADD COLUMN IF NOT EXISTS precisa_freelancer BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS freelancers JSONB NOT NULL DEFAULT '[]'::jsonb;

-- freelancers: [{"talento":"Mágico","vagas":2,"cache":200}, ...] (plano antes de abrir a escala)
ALTER TABLE public.crm_negocios DROP CONSTRAINT IF EXISTS crm_negocios_freelancers_chk;
ALTER TABLE public.crm_negocios
    ADD CONSTRAINT crm_negocios_freelancers_chk
        CHECK (jsonb_typeof(freelancers) = 'array' AND jsonb_array_length(freelancers) <= 30);

-- Um evento só pode estar ligado a um negócio.
CREATE UNIQUE INDEX IF NOT EXISTS ux_crm_negocios_evento ON public.crm_negocios (evento_id) WHERE evento_id IS NOT NULL;

-- ---------- 1. PAINEL -> CRM ----------
-- Cria o negócio do evento (e o cliente, se ainda não existir com esse nome).
-- Nunca atrapalha a criação do evento: se algo falhar, só avisa no log.
CREATE OR REPLACE FUNCTION public.crm_espelhar_evento(p_evento UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    e eventos%ROWTYPE;
    v_cli UUID;
BEGIN
    SELECT * INTO e FROM eventos WHERE id = p_evento;
    IF NOT FOUND OR e.proprietario_id IS NULL OR e.status = 'cancelado' THEN RETURN; END IF;
    IF EXISTS (SELECT 1 FROM crm_negocios WHERE evento_id = e.id) THEN RETURN; END IF;
    BEGIN
        SELECT id INTO v_cli FROM crm_clientes
         WHERE empresa_id = e.proprietario_id AND lower(btrim(nome)) = lower(btrim(e.cliente))
         ORDER BY criado_em LIMIT 1;
        IF v_cli IS NULL THEN
            INSERT INTO crm_clientes (empresa_id, nome, origem)
            VALUES (e.proprietario_id, left(btrim(e.cliente), 120), 'outro') RETURNING id INTO v_cli;
        END IF;
        INSERT INTO crm_negocios (empresa_id, cliente_id, titulo, data_evento, horario, horario_fim, local,
                                  status, evento_id, precisa_freelancer, valor)
        VALUES (e.proprietario_id, v_cli, left(btrim(e.titulo), 120), e.data_evento, e.hora_inicio, e.hora_fim,
                left(e.localizacao, 200),
                CASE WHEN e.data_evento < public.hoje_br() THEN 'realizado' ELSE 'fechado' END,
                e.id, TRUE, 0);
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'CRM: não foi possível espelhar o evento %: %', e.id, SQLERRM;
    END;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_eventos_para_crm()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    -- evento aberto a partir do CRM (crm_abrir_escala) já tem negócio
    IF COALESCE(current_setting('margenta.crm_origem', TRUE), '') <> 'on' THEN
        PERFORM public.crm_espelhar_evento(NEW.id);
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS eventos_para_crm ON public.eventos;
CREATE TRIGGER eventos_para_crm AFTER INSERT ON public.eventos
    FOR EACH ROW EXECUTE FUNCTION public.trg_eventos_para_crm();

-- Eventos que já existem também entram no CRM.
DO $$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT id FROM eventos e WHERE e.proprietario_id IS NOT NULL AND e.status <> 'cancelado'
                AND NOT EXISTS (SELECT 1 FROM crm_negocios n WHERE n.evento_id = e.id)
    LOOP
        PERFORM public.crm_espelhar_evento(r.id);
    END LOOP;
END $$;

-- ---------- 3a. PAINEL -> CRM (mudanças) ----------
CREATE OR REPLACE FUNCTION public.trg_eventos_sync_crm()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_cancelou BOOLEAN := NEW.status = 'cancelado' AND OLD.status IS DISTINCT FROM 'cancelado';
BEGIN
    IF COALESCE(current_setting('margenta.crm_sync', TRUE), '') = 'on' THEN RETURN NEW; END IF;
    IF NOT v_cancelou
       AND (NEW.titulo, NEW.data_evento, NEW.hora_inicio, NEW.hora_fim, NEW.localizacao)
           IS NOT DISTINCT FROM (OLD.titulo, OLD.data_evento, OLD.hora_inicio, OLD.hora_fim, OLD.localizacao) THEN
        RETURN NEW;
    END IF;
    PERFORM set_config('margenta.crm_sync', 'on', TRUE);
    UPDATE crm_negocios
       SET titulo = left(btrim(NEW.titulo), 120), data_evento = NEW.data_evento,
           horario = NEW.hora_inicio, horario_fim = NEW.hora_fim, local = left(NEW.localizacao, 200),
           status = CASE WHEN v_cancelou THEN 'perdido' ELSE status END,
           motivo_perda = CASE WHEN v_cancelou THEN 'Evento cancelado na escala' ELSE motivo_perda END
     WHERE evento_id = NEW.id;
    PERFORM set_config('margenta.crm_sync', 'off', TRUE);
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS eventos_sync_crm ON public.eventos;
CREATE TRIGGER eventos_sync_crm AFTER UPDATE ON public.eventos
    FOR EACH ROW EXECUTE FUNCTION public.trg_eventos_sync_crm();

-- ---------- 3b. CRM -> PAINEL (mudanças) ----------
-- Só empurra quando o negócio já está completo (o evento exige data, horários e local)
-- e o evento ainda não foi cancelado.
CREATE OR REPLACE FUNCTION public.trg_crm_negocios_para_evento()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NEW.evento_id IS NULL OR COALESCE(current_setting('margenta.crm_sync', TRUE), '') = 'on' THEN RETURN NEW; END IF;
    IF (NEW.titulo, NEW.data_evento, NEW.horario, NEW.horario_fim, NEW.local)
       IS NOT DISTINCT FROM (OLD.titulo, OLD.data_evento, OLD.horario, OLD.horario_fim, OLD.local) THEN
        RETURN NEW;
    END IF;
    IF NEW.data_evento IS NULL OR NEW.horario IS NULL OR NEW.horario_fim IS NULL OR COALESCE(btrim(NEW.local), '') = '' THEN
        RETURN NEW;
    END IF;
    PERFORM set_config('margenta.crm_sync', 'on', TRUE);
    UPDATE eventos
       SET titulo = NEW.titulo, data_evento = NEW.data_evento, hora_inicio = NEW.horario,
           hora_fim = NEW.horario_fim, localizacao = NEW.local
     WHERE id = NEW.evento_id AND proprietario_id = NEW.empresa_id AND status <> 'cancelado';
    PERFORM set_config('margenta.crm_sync', 'off', TRUE);
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS crm_negocios_para_evento ON public.crm_negocios;
CREATE TRIGGER crm_negocios_para_evento AFTER UPDATE OF titulo, data_evento, horario, horario_fim, local ON public.crm_negocios
    FOR EACH ROW EXECUTE FUNCTION public.trg_crm_negocios_para_evento();

-- ---------- 2. CRM -> PAINEL (abrir a escala) ----------
-- Cria o evento da festa fechada, grava as vagas por talento e convida a equipe/rede,
-- exatamente como o painel faz. Respeita o plano (teste grátis e mensalidade atrasada).
-- Erros para a tela: CRM_NEGOCIO_NAO_ENCONTRADO, CRM_PLANO_ATRASADO, CRM_ESCALA_JA_ABERTA,
-- CRM_ESCALA_NAO_APLICA, CRM_ESCALA_DADOS_FALTANDO, CRM_ESCALA_DATA_PASSADA, CRM_FREELANCERS_INVALIDOS,
-- além de PLANO_LIMITE_TESTE / PLANO_ATRASADO do limite do plano.
CREATE OR REPLACE FUNCTION public.crm_abrir_escala(p_negocio UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    n crm_negocios%ROWTYPE;
    c crm_clientes%ROWTYPE;
    v_evento UUID;
    v_conv INTEGER;
    v_tal TEXT[]; v_qtd INTEGER[]; v_cache NUMERIC[];
    v_total INTEGER; v_max NUMERIC;
BEGIN
    SELECT * INTO n FROM crm_negocios WHERE id = p_negocio AND empresa_id = auth.uid() FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'CRM_NEGOCIO_NAO_ENCONTRADO'; END IF;
    IF NOT public.crm_pode_editar(n.empresa_id) THEN RAISE EXCEPTION 'CRM_PLANO_ATRASADO'; END IF;
    IF n.evento_id IS NOT NULL THEN RAISE EXCEPTION 'CRM_ESCALA_JA_ABERTA'; END IF;
    IF n.status <> 'fechado' OR NOT n.precisa_freelancer THEN RAISE EXCEPTION 'CRM_ESCALA_NAO_APLICA'; END IF;
    IF n.data_evento IS NULL OR n.horario IS NULL OR n.horario_fim IS NULL OR COALESCE(btrim(n.local), '') = '' THEN
        RAISE EXCEPTION 'CRM_ESCALA_DADOS_FALTANDO';
    END IF;
    IF n.data_evento < public.hoje_br() THEN RAISE EXCEPTION 'CRM_ESCALA_DATA_PASSADA'; END IF;

    IF jsonb_typeof(n.freelancers) <> 'array' OR jsonb_array_length(n.freelancers) = 0 THEN
        RAISE EXCEPTION 'CRM_FREELANCERS_INVALIDOS';
    END IF;
    BEGIN
        SELECT array_agg(btrim(a.x->>'talento') ORDER BY a.o), array_agg((a.x->>'vagas')::int ORDER BY a.o),
               array_agg((a.x->>'cache')::numeric ORDER BY a.o)
          INTO v_tal, v_qtd, v_cache FROM jsonb_array_elements(n.freelancers) WITH ORDINALITY a(x, o);
    EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'CRM_FREELANCERS_INVALIDOS';
    END;
    IF EXISTS (SELECT 1 FROM unnest(v_tal) t WHERE t IS NULL OR t = '')
       OR EXISTS (SELECT 1 FROM unnest(v_qtd) q WHERE q IS NULL OR q < 1 OR q > 500)
       OR EXISTS (SELECT 1 FROM unnest(v_cache) x WHERE x IS NULL OR x <= 0 OR x > 100000)
       OR (SELECT COUNT(DISTINCT t) FROM unnest(v_tal) t) <> cardinality(v_tal) THEN
        RAISE EXCEPTION 'CRM_FREELANCERS_INVALIDOS';
    END IF;
    SELECT SUM(q), MAX(x) INTO v_total, v_max FROM unnest(v_qtd, v_cache) AS u(q, x);

    SELECT * INTO c FROM crm_clientes WHERE id = n.cliente_id AND empresa_id = n.empresa_id;

    PERFORM set_config('margenta.crm_origem', 'on', TRUE);
    INSERT INTO eventos (titulo, cliente, data_evento, hora_inicio, hora_fim, localizacao, valor_cache,
                         perfil_exigido, talentos_exigidos, vagas_totais, observacoes, proprietario_id)
    VALUES (left(n.titulo, 255), left(COALESCE(c.nome, n.titulo), 255), n.data_evento, n.horario, n.horario_fim, n.local,
            v_max, array_to_string(v_tal, ', '), v_tal, v_total, NULLIF(btrim(COALESCE(n.descricao, '')), ''), n.empresa_id)
    RETURNING id INTO v_evento;
    PERFORM public.aplicar_vagas(v_evento, (
        SELECT jsonb_agg(jsonb_build_object('talento', t, 'vagas', q, 'cache', x) ORDER BY o)
          FROM unnest(v_tal, v_qtd, v_cache) WITH ORDINALITY AS u(t, q, x, o)));
    PERFORM set_config('margenta.crm_origem', 'off', TRUE);

    UPDATE crm_negocios SET evento_id = v_evento WHERE id = n.id;
    v_conv := public.convidar_evento(v_evento);
    RETURN jsonb_build_object('evento_id', v_evento, 'convidados', v_conv);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.crm_espelhar_evento(UUID), public.trg_eventos_para_crm(), public.trg_eventos_sync_crm(),
    public.trg_crm_negocios_para_evento(), public.crm_abrir_escala(UUID) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_abrir_escala(UUID) TO authenticated;
