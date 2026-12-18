-- ========================================================
-- MARGENTA RECREAÇÃO - EQUIPE E ESCALA (monitor como marca, escalar da equipe, auto escala)
-- 1) O monitor deixa de ser um tipo de conta: é um recreador da equipe com a marca "monitor"
--    (equipe_membros.monitor). A empresa liga e desliga a marca. As contas de monitor que já existem viram recreador.
-- 2) A empresa ou o monitor coloca alguém da equipe direto numa vaga: fica "aguardando aceite" (status pendente).
-- 3) Criar a festa NÃO convida mais a rede toda: a empresa dispara quando quiser (eventos.rede_disparada).
--    Festas que já existem continuam como estavam (rede_disparada = TRUE).
-- 4) Quando a vaga enche, os outros convites daquele talento expiram (status 'expirado') e saem das listas; se a vaga
--    reabrir, voltam a pendente.
-- 5) Membro da equipe aparece para a empresa/monitor mesmo sem o talento da vaga (o talento só filtra a rede).
-- 6) O monitor pode se auto escalar: entra já confirmado, com o cachê da vaga.
-- Pré-requisitos: 20270126, 20270127. Idempotente.
-- ========================================================

ALTER TABLE public.equipe_membros ADD COLUMN IF NOT EXISTS monitor BOOLEAN NOT NULL DEFAULT FALSE;

-- Festas que já existem ficam TRUE (já foram convidadas); as novas começam FALSE.
-- ADD COLUMN com valor padrão constante não dispara os gatilhos de eventos.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'eventos' AND column_name = 'rede_disparada') THEN
    ALTER TABLE public.eventos ADD COLUMN rede_disparada BOOLEAN NOT NULL DEFAULT TRUE;
    ALTER TABLE public.eventos ALTER COLUMN rede_disparada SET DEFAULT FALSE;
  END IF;
END $$;

ALTER TABLE public.escala_historico DROP CONSTRAINT IF EXISTS escala_historico_acao_check;
ALTER TABLE public.escala_historico ADD CONSTRAINT escala_historico_acao_check
    CHECK (acao IN ('escalou', 'removeu', 'chamou_de_novo', 'auto_escalou'));

GRANT SELECT ON public.equipe_membros TO service_role;

-- ---------- Monitor = marca de quem está na equipe ----------
CREATE OR REPLACE FUNCTION public.empresa_do_monitor()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT m.empresa_id FROM equipe_membros m
      JOIN profissionais p ON p.id = m.profissional_id
     WHERE p.user_id = auth.uid() AND m.monitor AND p.status = 'ativo'
     ORDER BY m.criado_em LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.nome_do_monitor()
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT COALESCE((SELECT p.nome::text FROM profissionais p WHERE p.user_id = auth.uid()), 'Monitor')
$$;

DROP FUNCTION IF EXISTS public.monitor_meu();
CREATE FUNCTION public.monitor_meu()
RETURNS TABLE(empresa_id UUID, empresa_nome TEXT, nome TEXT, profissional_id UUID)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT m.empresa_id, public.nome_empresa_convite(m.empresa_id), p.nome::text, p.id
      FROM equipe_membros m JOIN profissionais p ON p.id = m.profissional_id
     WHERE p.user_id = auth.uid() AND m.monitor AND p.status = 'ativo'
     ORDER BY m.criado_em LIMIT 1
$$;

-- A empresa liga/desliga a marca de monitor num membro da equipe (precisa ter conta no app)
CREATE OR REPLACE FUNCTION public.equipe_definir_monitor(p_prof UUID, p_monitor BOOLEAN)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
    IF auth.uid() IS NULL OR NOT public.sou_proprietario() THEN RAISE EXCEPTION 'SO_PROPRIETARIO'; END IF;
    IF NOT EXISTS (SELECT 1 FROM equipe_membros WHERE empresa_id = auth.uid() AND profissional_id = p_prof) THEN
        RAISE EXCEPTION 'RECREADOR_NAO_ENCONTRADO';
    END IF;
    IF p_monitor AND NOT EXISTS (SELECT 1 FROM profissionais WHERE id = p_prof AND user_id IS NOT NULL) THEN
        RAISE EXCEPTION 'MONITOR_SEM_CONTA';
    END IF;
    UPDATE equipe_membros SET monitor = p_monitor WHERE empresa_id = auth.uid() AND profissional_id = p_prof;
END;
$$;

-- Equipe da empresa com a marca de monitor
CREATE OR REPLACE FUNCTION public.equipe_da_empresa()
RETURNS TABLE(profissional_id UUID, nome TEXT, tem_conta BOOLEAN, monitor BOOLEAN, especialidades TEXT[])
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
    IF auth.uid() IS NULL OR NOT public.sou_proprietario() THEN RAISE EXCEPTION 'SO_PROPRIETARIO'; END IF;
    RETURN QUERY
    SELECT pr.id, pr.nome::text, pr.user_id IS NOT NULL, m.monitor, pr.especialidades
      FROM equipe_membros m JOIN profissionais pr ON pr.id = m.profissional_id
     WHERE m.empresa_id = auth.uid() ORDER BY pr.nome;
END;
$$;

-- Contas de monitor que já existiam viram recreador da equipe, com a marca de monitor
DO $$
DECLARE r RECORD; v_prof UUID;
BEGIN
    FOR r IN SELECT m.monitor_id, m.empresa_id, m.nome, m.ativo, u.email
               FROM public.empresa_monitores m
               JOIN auth.users u ON u.id = m.monitor_id
               JOIN public.perfis p ON p.id = m.monitor_id AND p.tipo = 'monitor'
    LOOP
        UPDATE public.perfis SET tipo = 'recreador' WHERE id = r.monitor_id;
        INSERT INTO public.profissionais (nome, email, telefone, especialidades, disponivel_rede, user_id)
        VALUES (r.nome, r.email, '', '{}', FALSE, r.monitor_id)
        ON CONFLICT (email) DO UPDATE SET user_id = COALESCE(public.profissionais.user_id, EXCLUDED.user_id)
        RETURNING id INTO v_prof;
        INSERT INTO public.equipe_membros (empresa_id, profissional_id, monitor) VALUES (r.empresa_id, v_prof, r.ativo)
        ON CONFLICT (empresa_id, profissional_id) DO UPDATE SET monitor = EXCLUDED.monitor;
    END LOOP;
END $$;

-- ---------- Disparar a rede só quando a empresa quiser ----------
CREATE OR REPLACE FUNCTION public.convidar_elegiveis(p_evento uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE e eventos%ROWTYPE; n INTEGER;
BEGIN
    SELECT * INTO e FROM eventos WHERE id = p_evento;
    IF NOT FOUND OR e.status IN ('cancelado', 'finalizado') OR NOT e.rede_disparada THEN RETURN 0; END IF;
    INSERT INTO convites_escala (evento_id, profissional_id, status, talento)
    SELECT e.id, pr.id, 'pendente', public.escolher_vaga(e.id, pr.especialidades, NULL, FALSE)
      FROM profissionais pr
     WHERE pr.status = 'ativo' AND pr.user_id IS NOT NULL
       AND EXISTS (SELECT 1 FROM evento_vagas v WHERE v.evento_id = e.id AND v.talento = ANY(pr.especialidades))
       AND public.visivel_para(e.proprietario_id, pr.id)
    ON CONFLICT (evento_id, profissional_id) DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
END;
$function$;

CREATE OR REPLACE FUNCTION public.convidar_evento(p_evento uuid, p_favoritos_horas integer DEFAULT NULL::integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
    e eventos%ROWTYPE;
    n INTEGER;
    v_abre TIMESTAMPTZ;
BEGIN
    IF NOT public.evento_e_meu(p_evento) THEN RAISE EXCEPTION 'EVENTO_NAO_ENCONTRADO'; END IF;
    SELECT * INTO e FROM eventos WHERE id = p_evento FOR UPDATE;
    IF e.status = 'cancelado' THEN RETURN 0; END IF;

    IF p_favoritos_horas IS NOT NULL AND e.abrir_rede_em IS NULL
       AND NOT EXISTS (SELECT 1 FROM convites_escala WHERE evento_id = e.id) THEN
        IF p_favoritos_horas NOT BETWEEN 1 AND 168 THEN RAISE EXCEPTION 'JANELA_INVALIDA'; END IF;
        v_abre := LEAST(NOW() + make_interval(hours => p_favoritos_horas),
                        ((e.data_evento + e.hora_inicio) AT TIME ZONE 'America/Sao_Paulo') - INTERVAL '12 hours');
        IF v_abre > NOW() AND EXISTS (SELECT 1 FROM empresa_recreador_notas WHERE empresa_id = e.proprietario_id AND favorito) THEN
            UPDATE eventos SET abrir_rede_em = v_abre WHERE id = e.id;
            e.abrir_rede_em := v_abre;
        END IF;
    END IF;

    IF NOT e.rede_disparada THEN
        UPDATE eventos SET rede_disparada = TRUE WHERE id = e.id;
        e.rede_disparada := TRUE;
    END IF;

    INSERT INTO convites_escala (evento_id, profissional_id, status, talento)
    SELECT e.id, pr.id, 'pendente', public.escolher_vaga(e.id, pr.especialidades, NULL, FALSE)
      FROM profissionais pr
     WHERE pr.status = 'ativo' AND pr.user_id IS NOT NULL
       AND EXISTS (SELECT 1 FROM evento_vagas v WHERE v.evento_id = e.id AND v.talento = ANY(pr.especialidades))
       AND public.visivel_para(e.proprietario_id, pr.id)
       AND (NOT public.rede_fechada(e.id) OR public.eh_favorito(e.proprietario_id, pr.id))
    ON CONFLICT (evento_id, profissional_id) DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
END;
$function$;

CREATE OR REPLACE FUNCTION public.convidar_para_eventos_abertos(p_prof uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE n INTEGER;
BEGIN
    INSERT INTO convites_escala (evento_id, profissional_id, status, talento)
    SELECT e.id, pr.id, 'pendente', public.escolher_vaga(e.id, pr.especialidades, NULL, FALSE)
      FROM profissionais pr
      JOIN eventos e
        ON e.status IN ('aberto', 'preenchido') AND e.rede_disparada
       AND (e.data_evento + e.hora_fim + CASE WHEN e.hora_fim <= e.hora_inicio THEN INTERVAL '1 day' ELSE INTERVAL '0' END)
           > (NOW() AT TIME ZONE 'America/Sao_Paulo')
       AND EXISTS (SELECT 1 FROM evento_vagas v WHERE v.evento_id = e.id AND v.talento = ANY(pr.especialidades))
       AND public.visivel_para(e.proprietario_id, pr.id)
       AND (NOT public.rede_fechada(e.id) OR public.eh_favorito(e.proprietario_id, pr.id))
     WHERE pr.id = p_prof AND pr.user_id IS NOT NULL AND pr.status = 'ativo'
    ON CONFLICT (evento_id, profissional_id) DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
END;
$function$;

-- ---------- Vaga cheia: os outros convites daquele talento expiram; vaga reaberta: voltam ----------
CREATE OR REPLACE FUNCTION public.trg_convite_expirar()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NEW.status = 'confirmado' THEN
        UPDATE convites_escala c SET status = 'expirado', aviso = NULL
         WHERE c.evento_id = NEW.evento_id AND c.status = 'pendente' AND c.id <> NEW.id
           AND public.vagas_abertas(c.evento_id, c.talento) < 1
           AND public.escolher_vaga(c.evento_id, (SELECT pr.especialidades FROM profissionais pr WHERE pr.id = c.profissional_id), c.talento, TRUE) IS NULL;
    ELSIF OLD.status = 'confirmado' AND NEW.status IN ('desistiu', 'removido') THEN
        UPDATE convites_escala c SET status = 'pendente'
         WHERE c.evento_id = NEW.evento_id AND c.status = 'expirado'
           AND (public.vagas_abertas(c.evento_id, c.talento) >= 1
                OR public.escolher_vaga(c.evento_id, (SELECT pr.especialidades FROM profissionais pr WHERE pr.id = c.profissional_id), c.talento, TRUE) IS NOT NULL);
    END IF;
    RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.trg_convite_expirar() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS convite_a_expirar ON public.convites_escala;
CREATE TRIGGER convite_a_expirar AFTER UPDATE OF status ON public.convites_escala
    FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION public.trg_convite_expirar();

-- Aceitar: vale a vaga marcada no convite (também quando o talento da pessoa não é o da vaga, caso da equipe)
CREATE OR REPLACE FUNCTION public.responder_convite(p_convite UUID, p_resposta TEXT, p_talento TEXT DEFAULT NULL)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    c convites_escala%ROWTYPE;
    e eventos%ROWTYPE;
    v_prof UUID := public.meu_profissional_id();
    v_esp TEXT[];
    v_tal TEXT;
    v_inicio TIMESTAMP;
    v_fim TIMESTAMP;
BEGIN
    IF v_prof IS NULL THEN RAISE EXCEPTION 'CONVITE_NAO_ENCONTRADO'; END IF;

    SELECT especialidades INTO v_esp FROM profissionais WHERE id = v_prof FOR UPDATE;
    SELECT * INTO c FROM convites_escala WHERE id = p_convite AND profissional_id = v_prof;
    IF NOT FOUND THEN RAISE EXCEPTION 'CONVITE_NAO_ENCONTRADO'; END IF;
    SELECT * INTO e FROM eventos WHERE id = c.evento_id FOR UPDATE;
    SELECT * INTO c FROM convites_escala WHERE id = p_convite FOR UPDATE;
    IF e.status = 'cancelado' THEN RAISE EXCEPTION 'EVENTO_CANCELADO'; END IF;
    IF e.status = 'finalizado' THEN RAISE EXCEPTION 'EVENTO_PASSADO'; END IF;
    IF (e.data_evento + e.hora_fim + CASE WHEN e.hora_fim <= e.hora_inicio THEN INTERVAL '1 day' ELSE INTERVAL '0' END)
         < (NOW() AT TIME ZONE 'America/Sao_Paulo') THEN
        RAISE EXCEPTION 'EVENTO_PASSADO';
    END IF;
    IF c.status = 'removido' THEN RAISE EXCEPTION 'RESPOSTA_INVALIDA'; END IF;
    IF c.status = 'expirado' THEN RAISE EXCEPTION 'VAGAS_ESGOTADAS'; END IF;

    v_tal := c.talento;
    IF p_resposta = 'confirmado' THEN
        IF c.status = 'confirmado' THEN RETURN 'confirmado'; END IF;
        IF p_talento IS NOT NULL THEN
            IF p_talento <> ALL(COALESCE(v_esp, '{}'))
               OR NOT EXISTS (SELECT 1 FROM evento_vagas WHERE evento_id = e.id AND talento = p_talento) THEN
                RAISE EXCEPTION 'VAGA_INVALIDA';
            END IF;
            IF public.vagas_abertas(e.id, p_talento) < 1 THEN RAISE EXCEPTION 'VAGAS_ESGOTADAS'; END IF;
            v_tal := p_talento;
        ELSIF c.talento IS NOT NULL AND public.vagas_abertas(e.id, c.talento) >= 1 THEN
            v_tal := c.talento;
        ELSE
            v_tal := public.escolher_vaga(e.id, v_esp, c.talento, TRUE);
            IF v_tal IS NULL THEN RAISE EXCEPTION 'VAGAS_ESGOTADAS'; END IF;
        END IF;

        v_inicio := e.data_evento + e.hora_inicio;
        v_fim := e.data_evento + e.hora_fim + CASE WHEN e.hora_fim <= e.hora_inicio THEN INTERVAL '1 day' ELSE INTERVAL '0' END;
        IF EXISTS (
            SELECT 1 FROM convites_escala c2 JOIN eventos e2 ON e2.id = c2.evento_id
             WHERE c2.profissional_id = v_prof AND c2.status = 'confirmado' AND c2.id <> c.id
               AND e2.status <> 'cancelado'
               AND tsrange(e2.data_evento + e2.hora_inicio,
                           e2.data_evento + e2.hora_fim + CASE WHEN e2.hora_fim <= e2.hora_inicio THEN INTERVAL '1 day' ELSE INTERVAL '0' END)
                   && tsrange(v_inicio, v_fim)
        ) THEN
            RAISE EXCEPTION 'CHOQUE_HORARIO';
        END IF;
    ELSIF p_resposta = 'recusado' THEN
        IF c.status NOT IN ('pendente') THEN RAISE EXCEPTION 'RESPOSTA_INVALIDA'; END IF;
    ELSIF p_resposta = 'desistiu' THEN
        IF c.status <> 'confirmado' THEN RAISE EXCEPTION 'RESPOSTA_INVALIDA'; END IF;
    ELSE
        RAISE EXCEPTION 'RESPOSTA_INVALIDA';
    END IF;

    UPDATE convites_escala
       SET status = p_resposta, respondido_em = NOW(), aviso = NULL, talento = v_tal
     WHERE id = c.id;
    RETURN p_resposta;
END;
$$;

-- ---------- Escalar alguém numa vaga (empresa ou monitor), sempre registrando quem fez ----------
CREATE OR REPLACE FUNCTION public.candidatos_da_empresa(p_emp UUID, p_evento UUID, p_incluir_rede BOOLEAN)
RETURNS TABLE(profissional_id UUID, nome TEXT, especialidades TEXT[], interna BOOLEAN, disponibilidade TEXT, convite_status TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_dia DATE;
BEGIN
    SELECT e.data_evento INTO v_dia FROM eventos e WHERE e.id = p_evento AND e.proprietario_id = p_emp;
    IF v_dia IS NULL THEN RAISE EXCEPTION 'EVENTO_NAO_ENCONTRADO'; END IF;
    RETURN QUERY
    SELECT pr.id, pr.nome::text, pr.especialidades,
           EXISTS (SELECT 1 FROM equipe_membros m WHERE m.empresa_id = p_emp AND m.profissional_id = pr.id),
           d.status, c.status::text
      FROM profissionais pr
      LEFT JOIN disponibilidade_recreador d ON d.profissional_id = pr.id AND d.dia = v_dia
      LEFT JOIN convites_escala c ON c.profissional_id = pr.id AND c.evento_id = p_evento
     WHERE pr.status = 'ativo' AND pr.user_id IS NOT NULL AND pr.user_id IS DISTINCT FROM auth.uid()
       AND public.visivel_para(p_emp, pr.id)
       AND (EXISTS (SELECT 1 FROM equipe_membros m WHERE m.empresa_id = p_emp AND m.profissional_id = pr.id)
            OR (p_incluir_rede AND COALESCE(pr.disponivel_rede, FALSE)
                AND EXISTS (SELECT 1 FROM evento_vagas v WHERE v.evento_id = p_evento AND v.talento = ANY(pr.especialidades))))
     ORDER BY 4 DESC, pr.nome;
END;
$$;

CREATE OR REPLACE FUNCTION public.escalar_na_vaga(p_emp UUID, p_evento UUID, p_prof UUID, p_talento TEXT, p_por UUID, p_por_nome TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
    e eventos%ROWTYPE;
    pr profissionais%ROWTYPE;
    v_talento TEXT;
    v_interna BOOLEAN;
    v_status TEXT;
BEGIN
    SELECT * INTO e FROM eventos WHERE id = p_evento AND proprietario_id = p_emp FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'EVENTO_NAO_ENCONTRADO'; END IF;
    IF e.status = 'cancelado' THEN RAISE EXCEPTION 'EVENTO_CANCELADO'; END IF;
    IF e.status = 'finalizado'
       OR (e.data_evento + e.hora_fim + CASE WHEN e.hora_fim <= e.hora_inicio THEN INTERVAL '1 day' ELSE INTERVAL '0' END)
          < (NOW() AT TIME ZONE 'America/Sao_Paulo') THEN
        RAISE EXCEPTION 'EVENTO_PASSADO';
    END IF;
    SELECT * INTO pr FROM profissionais WHERE id = p_prof AND status = 'ativo' AND user_id IS NOT NULL;
    IF NOT FOUND OR NOT public.visivel_para(p_emp, pr.id) THEN RAISE EXCEPTION 'MONITOR_RECREADOR_INDISPONIVEL'; END IF;
    v_interna := EXISTS (SELECT 1 FROM equipe_membros m WHERE m.empresa_id = p_emp AND m.profissional_id = pr.id);
    IF NOT v_interna AND NOT COALESCE(pr.disponivel_rede, FALSE) THEN RAISE EXCEPTION 'MONITOR_RECREADOR_INDISPONIVEL'; END IF;

    IF p_talento IS NOT NULL THEN
        v_talento := p_talento;
        IF NOT EXISTS (SELECT 1 FROM evento_vagas v WHERE v.evento_id = e.id AND v.talento = v_talento) THEN RAISE EXCEPTION 'TALENTO_NAO_COMBINA'; END IF;
        -- quem é da rede só entra numa vaga do próprio talento; a equipe, em qualquer vaga que a empresa escolher
        IF NOT v_interna AND NOT (v_talento = ANY(pr.especialidades)) THEN RAISE EXCEPTION 'TALENTO_NAO_COMBINA'; END IF;
    ELSE
        v_talento := public.escolher_vaga(e.id, pr.especialidades, NULL, FALSE);
        IF v_talento IS NULL AND v_interna THEN
            SELECT v.talento INTO v_talento FROM evento_vagas v WHERE v.evento_id = e.id
             ORDER BY (public.vagas_abertas(v.evento_id, v.talento) > 0) DESC, v.ordem LIMIT 1;
        END IF;
        IF v_talento IS NULL THEN RAISE EXCEPTION 'TALENTO_NAO_COMBINA'; END IF;
    END IF;

    SELECT c.status INTO v_status FROM convites_escala c WHERE c.evento_id = e.id AND c.profissional_id = pr.id;
    IF v_status IN ('pendente', 'confirmado') THEN RETURN 'ja_na_escala'; END IF;
    IF public.vagas_abertas(e.id, v_talento) < 1 THEN RAISE EXCEPTION 'VAGAS_ESGOTADAS'; END IF;

    IF v_status IS NULL THEN
        INSERT INTO convites_escala (evento_id, profissional_id, status, talento, aviso)
        VALUES (e.id, pr.id, 'pendente', v_talento, 'A empresa escalou você para este evento. Aceite no app para confirmar.');
        INSERT INTO escala_historico (evento_id, profissional_id, acao, por, por_nome, externo)
        VALUES (e.id, pr.id, 'escalou', p_por, p_por_nome, NOT v_interna);
    ELSE
        UPDATE convites_escala SET status = 'pendente', respondido_em = NULL, talento = v_talento,
               aviso = 'A empresa chamou você de novo para este evento.'
         WHERE evento_id = e.id AND profissional_id = pr.id;
        INSERT INTO escala_historico (evento_id, profissional_id, acao, por, por_nome, externo)
        VALUES (e.id, pr.id, 'chamou_de_novo', p_por, p_por_nome, NOT v_interna);
    END IF;
    RETURN 'convidado';
END;
$$;
REVOKE EXECUTE ON FUNCTION public.candidatos_da_empresa(UUID, UUID, BOOLEAN),
  public.escalar_na_vaga(UUID, UUID, UUID, TEXT, UUID, TEXT) FROM public, anon, authenticated;

-- Empresa: escala alguém da equipe (ou da rede) numa vaga
CREATE OR REPLACE FUNCTION public.empresa_escalar(p_evento UUID, p_prof UUID, p_talento TEXT DEFAULT NULL)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_nome TEXT;
BEGIN
    IF auth.uid() IS NULL OR NOT public.sou_proprietario() THEN RAISE EXCEPTION 'SO_PROPRIETARIO'; END IF;
    SELECT COALESCE(NULLIF(p.empresa_nome, ''), p.nome) INTO v_nome FROM perfis p WHERE p.id = auth.uid();
    RETURN public.escalar_na_vaga(auth.uid(), p_evento, p_prof, p_talento, auth.uid(), v_nome);
END;
$$;

CREATE OR REPLACE FUNCTION public.empresa_candidatos(p_evento UUID)
RETURNS TABLE(profissional_id UUID, nome TEXT, especialidades TEXT[], interna BOOLEAN, disponibilidade TEXT, convite_status TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
    IF auth.uid() IS NULL OR NOT public.sou_proprietario() THEN RAISE EXCEPTION 'SO_PROPRIETARIO'; END IF;
    RETURN QUERY SELECT * FROM public.candidatos_da_empresa(auth.uid(), p_evento, FALSE);
END;
$$;

-- Monitor: mesmas regras, em nome dele
CREATE OR REPLACE FUNCTION public.monitor_candidatos(p_evento UUID)
RETURNS TABLE(profissional_id UUID, nome TEXT, especialidades TEXT[], interna BOOLEAN, disponibilidade TEXT, convite_status TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_emp UUID := public.empresa_do_monitor();
BEGIN
    IF v_emp IS NULL THEN RAISE EXCEPTION 'SO_MONITOR'; END IF;
    RETURN QUERY SELECT * FROM public.candidatos_da_empresa(v_emp, p_evento, TRUE);
END;
$$;

CREATE OR REPLACE FUNCTION public.monitor_escalar(p_evento UUID, p_prof UUID, p_talento TEXT DEFAULT NULL)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_emp UUID := public.empresa_do_monitor();
BEGIN
    IF v_emp IS NULL THEN RAISE EXCEPTION 'SO_MONITOR'; END IF;
    RETURN public.escalar_na_vaga(v_emp, p_evento, p_prof, p_talento, auth.uid(), public.nome_do_monitor());
END;
$$;

-- O monitor se coloca numa vaga: já fica confirmado (sem aceite), com o cachê da vaga
CREATE OR REPLACE FUNCTION public.monitor_auto_escalar(p_evento UUID, p_talento TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
    v_emp UUID := public.empresa_do_monitor();
    v_prof UUID := public.meu_profissional_id();
    e eventos%ROWTYPE;
    v_status TEXT;
    v_inicio TIMESTAMP;
    v_fim TIMESTAMP;
BEGIN
    IF v_emp IS NULL OR v_prof IS NULL THEN RAISE EXCEPTION 'SO_MONITOR'; END IF;
    SELECT * INTO e FROM eventos WHERE id = p_evento AND proprietario_id = v_emp FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'EVENTO_NAO_ENCONTRADO'; END IF;
    IF e.status = 'cancelado' THEN RAISE EXCEPTION 'EVENTO_CANCELADO'; END IF;
    v_inicio := e.data_evento + e.hora_inicio;
    v_fim := e.data_evento + e.hora_fim + CASE WHEN e.hora_fim <= e.hora_inicio THEN INTERVAL '1 day' ELSE INTERVAL '0' END;
    IF e.status = 'finalizado' OR v_fim < (NOW() AT TIME ZONE 'America/Sao_Paulo') THEN RAISE EXCEPTION 'EVENTO_PASSADO'; END IF;
    IF NOT EXISTS (SELECT 1 FROM evento_vagas v WHERE v.evento_id = e.id AND v.talento = p_talento) THEN RAISE EXCEPTION 'VAGA_INVALIDA'; END IF;

    SELECT c.status INTO v_status FROM convites_escala c WHERE c.evento_id = e.id AND c.profissional_id = v_prof;
    IF v_status = 'confirmado' THEN RETURN 'ja_na_escala'; END IF;
    IF public.vagas_abertas(e.id, p_talento) < 1 THEN RAISE EXCEPTION 'VAGAS_ESGOTADAS'; END IF;
    IF EXISTS (
        SELECT 1 FROM convites_escala c2 JOIN eventos e2 ON e2.id = c2.evento_id
         WHERE c2.profissional_id = v_prof AND c2.status = 'confirmado' AND c2.evento_id <> e.id AND e2.status <> 'cancelado'
           AND tsrange(e2.data_evento + e2.hora_inicio,
                       e2.data_evento + e2.hora_fim + CASE WHEN e2.hora_fim <= e2.hora_inicio THEN INTERVAL '1 day' ELSE INTERVAL '0' END)
               && tsrange(v_inicio, v_fim)
    ) THEN RAISE EXCEPTION 'CHOQUE_HORARIO'; END IF;

    IF v_status IS NULL THEN
        INSERT INTO convites_escala (evento_id, profissional_id, status, talento) VALUES (e.id, v_prof, 'pendente', p_talento);
    END IF;
    UPDATE convites_escala SET status = 'confirmado', respondido_em = NOW(), aviso = NULL, talento = p_talento
     WHERE evento_id = e.id AND profissional_id = v_prof;
    INSERT INTO escala_historico (evento_id, profissional_id, acao, por, por_nome, externo)
    VALUES (e.id, v_prof, 'auto_escalou', auth.uid(), public.nome_do_monitor(), FALSE);
    RETURN 'confirmado';
END;
$$;

CREATE OR REPLACE FUNCTION public.monitor_remover(p_convite UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
    v_emp UUID := public.empresa_do_monitor();
    c convites_escala%ROWTYPE;
BEGIN
    IF v_emp IS NULL THEN RAISE EXCEPTION 'SO_MONITOR'; END IF;
    SELECT * INTO c FROM convites_escala WHERE id = p_convite;
    IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM eventos e WHERE e.id = c.evento_id AND e.proprietario_id = v_emp) THEN
        RAISE EXCEPTION 'CONVITE_NAO_ENCONTRADO';
    END IF;
    IF c.status NOT IN ('pendente', 'confirmado') THEN RETURN; END IF;
    UPDATE convites_escala SET status = 'removido', respondido_em = NOW(), aviso = 'A empresa tirou você da escala deste evento.'
     WHERE id = c.id;
    INSERT INTO escala_historico (evento_id, profissional_id, acao, por, por_nome, externo)
    VALUES (c.evento_id, c.profissional_id, 'removeu', auth.uid(), public.nome_do_monitor(),
            NOT EXISTS (SELECT 1 FROM equipe_membros m WHERE m.empresa_id = v_emp AND m.profissional_id = c.profissional_id));
END;
$$;

-- A escala não mostra convites expirados (vaga que já encheu)
CREATE OR REPLACE FUNCTION public.monitor_escala(p_evento UUID)
RETURNS TABLE(convite_id UUID, profissional_id UUID, nome TEXT, talento TEXT, status TEXT, interna BOOLEAN,
              telefone TEXT, aviso TEXT, escalado_por TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_emp UUID := public.empresa_do_monitor();
BEGIN
    IF v_emp IS NULL THEN RAISE EXCEPTION 'SO_MONITOR'; END IF;
    IF NOT EXISTS (SELECT 1 FROM eventos e WHERE e.id = p_evento AND e.proprietario_id = v_emp) THEN
        RAISE EXCEPTION 'EVENTO_NAO_ENCONTRADO';
    END IF;
    RETURN QUERY
    SELECT c.id, pr.id, pr.nome::text, c.talento, c.status::text,
           EXISTS (SELECT 1 FROM equipe_membros m WHERE m.empresa_id = v_emp AND m.profissional_id = pr.id),
           CASE WHEN c.status = 'confirmado'
                  OR EXISTS (SELECT 1 FROM equipe_membros m WHERE m.empresa_id = v_emp AND m.profissional_id = pr.id)
                THEN pr.telefone::text END,
           c.aviso,
           (SELECT h.por_nome FROM escala_historico h
             WHERE h.evento_id = c.evento_id AND h.profissional_id = pr.id AND h.acao IN ('escalou', 'chamou_de_novo', 'auto_escalou')
             ORDER BY h.em DESC LIMIT 1)
      FROM convites_escala c JOIN profissionais pr ON pr.id = c.profissional_id
     WHERE c.evento_id = p_evento AND c.status <> 'expirado'
       AND public.visivel_para(v_emp, pr.id)
     ORDER BY CASE c.status WHEN 'confirmado' THEN 0 WHEN 'pendente' THEN 1 ELSE 2 END, c.talento, pr.nome;
END;
$$;

-- ---------- Permissões ----------
REVOKE EXECUTE ON FUNCTION public.empresa_do_monitor(), public.nome_do_monitor(), public.monitor_meu(),
  public.equipe_definir_monitor(UUID, BOOLEAN), public.equipe_da_empresa(),
  public.empresa_escalar(UUID, UUID, TEXT), public.empresa_candidatos(UUID),
  public.monitor_candidatos(UUID), public.monitor_escalar(UUID, UUID, TEXT), public.monitor_auto_escalar(UUID, TEXT),
  public.monitor_remover(UUID), public.monitor_escala(UUID),
  public.convidar_elegiveis(UUID), public.convidar_para_eventos_abertos(UUID) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.empresa_do_monitor(), public.nome_do_monitor(), public.monitor_meu(),
  public.equipe_definir_monitor(UUID, BOOLEAN), public.equipe_da_empresa(),
  public.empresa_escalar(UUID, UUID, TEXT), public.empresa_candidatos(UUID),
  public.monitor_candidatos(UUID), public.monitor_escalar(UUID, UUID, TEXT), public.monitor_auto_escalar(UUID, TEXT),
  public.monitor_remover(UUID), public.monitor_escala(UUID) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.convidar_elegiveis(UUID), public.convidar_para_eventos_abertos(UUID) FROM authenticated;

-- Abrir a escala pelo CRM cria a festa e as vagas, mas NÃO convida a rede sozinho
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
    v_conv := 0;   -- a rede só é convidada quando a empresa mandar (botão na escala da festa)
    RETURN jsonb_build_object('evento_id', v_evento, 'convidados', v_conv);
END;
$$;
