-- ========================================================
-- MARGENTA RECREAÇÃO - AVISOS DE DESISTÊNCIA E RECUSA + RECONVITE AUTOMÁTICO
-- Pré-requisito: 20261214_vagas_por_talento.sql (vagas por talento). Idempotente.
--
-- Quando um confirmado desiste ou a empresa tira alguém da escala:
--  1. a empresa (desistência) ou o recreador (recusado pela empresa) recebe um aviso no app;
--  2. a vaga reabre e quem já foi convidado e ainda não respondeu recebe o aviso "vaga abriu";
--  3. quem ainda não foi convidado e se encaixa (equipe ou rede aberta) é convidado agora.
-- Quem já recusou, desistiu ou foi removido NÃO é convidado de novo (só a empresa chama, à mão).
-- Nada aqui expõe a lista da rede aberta: tudo roda dentro de funções SECURITY DEFINER e o
-- aviso da empresa só leva o nome de quem já estava na escala dela. Sem telefone, PIX ou e-mail.
-- ========================================================

CREATE TABLE IF NOT EXISTS avisos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL CHECK (tipo IN ('desistencia', 'recusado_pela_empresa', 'vaga_aberta')),
    evento_id UUID NOT NULL REFERENCES eventos(id) ON DELETE CASCADE,
    texto TEXT NOT NULL,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    lido_em TIMESTAMPTZ,
    push_em TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_avisos_user ON avisos(user_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_avisos_evento_push ON avisos(evento_id) WHERE push_em IS NULL;

ALTER TABLE avisos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON avisos FROM anon, authenticated;   -- leitura e "lido" só pelas funções abaixo

-- Convida quem se encaixa e ainda não tem convite (nunca mexe em convite existente).
CREATE OR REPLACE FUNCTION public.convidar_elegiveis(p_evento UUID)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e eventos%ROWTYPE; n INTEGER;
BEGIN
    SELECT * INTO e FROM eventos WHERE id = p_evento;
    IF NOT FOUND OR e.status IN ('cancelado', 'finalizado') THEN RETURN 0; END IF;
    INSERT INTO convites_escala (evento_id, profissional_id, status, talento)
    SELECT e.id, pr.id, 'pendente', public.escolher_vaga(e.id, pr.especialidades, NULL, FALSE)
      FROM profissionais pr
     WHERE pr.status = 'ativo' AND pr.user_id IS NOT NULL
       AND EXISTS (SELECT 1 FROM evento_vagas v WHERE v.evento_id = e.id AND v.talento = ANY(pr.especialidades))
       AND (pr.disponivel_rede IS TRUE
            OR EXISTS (SELECT 1 FROM equipe_membros m WHERE m.empresa_id = e.proprietario_id AND m.profissional_id = pr.id))
    ON CONFLICT (evento_id, profissional_id) DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_convite_avisos()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    e eventos%ROWTYPE;
    v_nome TEXT;
    v_user UUID;
    v_empresa TEXT;
    v_quando TEXT;
    v_avisados INTEGER := 0;
    v_futuro BOOLEAN;
BEGIN
    IF NEW.status NOT IN ('desistiu', 'removido') OR OLD.status NOT IN ('confirmado', 'pendente') THEN RETURN NEW; END IF;
    IF NEW.status = 'desistiu' AND OLD.status <> 'confirmado' THEN RETURN NEW; END IF;

    SELECT * INTO e FROM eventos WHERE id = NEW.evento_id;
    IF NOT FOUND OR e.status IN ('cancelado', 'finalizado') THEN RETURN NEW; END IF;
    v_futuro := (e.data_evento + e.hora_fim + CASE WHEN e.hora_fim <= e.hora_inicio THEN INTERVAL '1 day' ELSE INTERVAL '0' END)
                > (NOW() AT TIME ZONE 'America/Sao_Paulo');
    IF NOT v_futuro THEN RETURN NEW; END IF;

    SELECT nome, user_id INTO v_nome, v_user FROM profissionais WHERE id = NEW.profissional_id;
    SELECT COALESCE(NULLIF(empresa_nome, ''), nome) INTO v_empresa FROM perfis WHERE id = e.proprietario_id;
    v_quando := to_char(e.data_evento, 'DD/MM');

    -- Vaga que abriu (só se quem saiu estava confirmado): reconvida e avisa quem pode assumir
    IF OLD.status = 'confirmado' THEN
        PERFORM public.convidar_elegiveis(NEW.evento_id);
        IF NEW.talento IS NULL OR public.vagas_abertas(NEW.evento_id, NEW.talento) >= 1 THEN
            -- um aviso "vaga abriu" não lido por pessoa e evento (sem repetir se abrir de novo)
            DELETE FROM avisos a
             WHERE a.evento_id = NEW.evento_id AND a.tipo = 'vaga_aberta' AND a.lido_em IS NULL AND a.push_em IS NULL;
            INSERT INTO avisos (user_id, tipo, evento_id, texto)
            SELECT pr.user_id, 'vaga_aberta', NEW.evento_id,
                   'Abriu uma vaga em "' || e.titulo || '" (' || v_quando || '). Quem responder primeiro fica com ela.'
              FROM convites_escala c2
              JOIN profissionais pr ON pr.id = c2.profissional_id
             WHERE c2.evento_id = NEW.evento_id AND c2.status = 'pendente' AND c2.id <> NEW.id
               AND pr.status = 'ativo' AND pr.user_id IS NOT NULL
               AND (NEW.talento IS NULL OR NEW.talento = ANY(pr.especialidades));
            GET DIAGNOSTICS v_avisados = ROW_COUNT;
        END IF;
    END IF;

    IF NEW.status = 'desistiu' THEN
        INSERT INTO avisos (user_id, tipo, evento_id, texto)
        VALUES (e.proprietario_id, 'desistencia', NEW.evento_id,
                COALESCE(v_nome, 'Um recreador') || ' desistiu de "' || e.titulo || '" (' || v_quando || ').'
                || CASE WHEN v_avisados > 0
                        THEN ' A vaga reabriu e ' || v_avisados || ' convidado(s) já foram avisados.'
                        ELSE ' A vaga reabriu, mas ninguém mais disponível foi encontrado: divulgue no WhatsApp.' END);
    ELSIF v_user IS NOT NULL THEN
        INSERT INTO avisos (user_id, tipo, evento_id, texto)
        VALUES (v_user, 'recusado_pela_empresa', NEW.evento_id,
                COALESCE(v_empresa, 'A empresa') || ' não vai contar com você em "' || e.titulo || '" (' || v_quando || ').');
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS convite_avisos ON convites_escala;
CREATE TRIGGER convite_avisos
    AFTER UPDATE OF status ON convites_escala
    FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
    EXECUTE FUNCTION public.trg_convite_avisos();

-- Avisos de quem está logado (últimos 30 dias, não lidos primeiro)
CREATE OR REPLACE FUNCTION public.meus_avisos()
RETURNS TABLE (id UUID, tipo TEXT, evento_id UUID, titulo TEXT, texto TEXT, criado_em TIMESTAMPTZ, lido BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT a.id, a.tipo, a.evento_id, e.titulo::text, a.texto, a.criado_em, a.lido_em IS NOT NULL
      FROM avisos a JOIN eventos e ON e.id = a.evento_id
     WHERE a.user_id = auth.uid() AND a.criado_em > NOW() - INTERVAL '30 days'
     ORDER BY (a.lido_em IS NOT NULL), a.criado_em DESC
     LIMIT 30
$$;

CREATE OR REPLACE FUNCTION public.marcar_avisos_lidos(p_ids UUID[] DEFAULT NULL)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    UPDATE avisos SET lido_em = NOW()
     WHERE user_id = auth.uid() AND lido_em IS NULL AND (p_ids IS NULL OR id = ANY(p_ids))
$$;

REVOKE EXECUTE ON FUNCTION public.convidar_elegiveis(UUID), public.trg_convite_avisos() FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.meus_avisos(), public.marcar_avisos_lidos(UUID[]) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.meus_avisos(), public.marcar_avisos_lidos(UUID[]) TO authenticated;
