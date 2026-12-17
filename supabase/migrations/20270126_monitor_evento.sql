-- ========================================================
-- MARGENTA RECREAÇÃO - MONITOR DE EVENTO (equipe própria, fatia 3)
-- Novo perfil de acesso "monitor": funcionário da empresa (pode haver vários) que escala os recreadores
-- das festas da empresa, da equipe interna ou de fora (rede). Vê TODAS as festas da empresa e só UM valor: o
-- cachê da vaga do recreador (o mesmo que o recreador vê no convite). NÃO vê cliente, pagamento, ajustes,
-- valores a pagar, custos nem financeiro. Toda ação de escala fica registrada com quem fez (escala_historico).
--
-- SEGURANÇA: o monitor é um usuário próprio (auth.uid() diferente da empresa), então NÃO herda nenhuma política
-- das tabelas da empresa (eventos, convites_escala, crm_*...: tudo é "dono = auth.uid()"). Ele só enxerga o que
-- as funções monitor_*() devolvem, e cada uma confere empresa_do_monitor(). Nenhuma tabela é aberta a ele.
-- Pré-requisitos: 20270122 (visivel_para), 20270125. Idempotente.
-- ========================================================

ALTER TABLE public.perfis DROP CONSTRAINT IF EXISTS perfis_tipo_check;
ALTER TABLE public.perfis ADD CONSTRAINT perfis_tipo_check CHECK (tipo::text IN ('proprietario', 'recreador', 'monitor'));

-- Convite do monitor (a empresa cadastra o nome e manda o link pessoal; uso único)
CREATE TABLE IF NOT EXISTS public.monitor_convites (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    nome       TEXT NOT NULL CHECK (char_length(btrim(nome)) BETWEEN 1 AND 120),
    token      TEXT NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
    usado_por  UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    usado_em   TIMESTAMPTZ,
    criado_em  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_monitor_convites_empresa ON public.monitor_convites (empresa_id, criado_em);

-- Monitor ativo de cada empresa. Desativar corta o acesso na hora e mantém o histórico.
CREATE TABLE IF NOT EXISTS public.empresa_monitores (
    monitor_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    empresa_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    nome       TEXT NOT NULL,
    ativo      BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_empresa_monitores_empresa ON public.empresa_monitores (empresa_id);

-- Quem escalou/removeu quem (nome guardado junto: o registro sobrevive se a conta do monitor for excluída)
CREATE TABLE IF NOT EXISTS public.escala_historico (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    evento_id       UUID NOT NULL REFERENCES public.eventos(id) ON DELETE CASCADE,
    profissional_id UUID NOT NULL REFERENCES public.profissionais(id) ON DELETE CASCADE,
    acao            TEXT NOT NULL CHECK (acao IN ('escalou', 'removeu', 'chamou_de_novo')),
    por             UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    por_nome        TEXT NOT NULL,
    externo         BOOLEAN NOT NULL DEFAULT FALSE,
    em              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_escala_historico_evento ON public.escala_historico (evento_id, em);

-- Limite de 100 monitores cadastrados por empresa
CREATE OR REPLACE FUNCTION public.trg_monitor_convites_limite()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF (SELECT COUNT(*) FROM monitor_convites WHERE empresa_id = NEW.empresa_id) >= 100 THEN
        RAISE EXCEPTION 'MONITORES_LIMITE' USING HINT = 'Limite de 100 monitores cadastrados.';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS monitor_convites_limite ON public.monitor_convites;
CREATE TRIGGER monitor_convites_limite BEFORE INSERT ON public.monitor_convites
    FOR EACH ROW EXECUTE FUNCTION public.trg_monitor_convites_limite();
REVOKE EXECUTE ON FUNCTION public.trg_monitor_convites_limite() FROM public, anon, authenticated;

-- RLS: só a empresa dona lê/gerencia. O monitor não lê tabela nenhuma (só as funções monitor_*).
ALTER TABLE public.monitor_convites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.empresa_monitores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.escala_historico ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS monitor_convites_dono ON public.monitor_convites;
CREATE POLICY monitor_convites_dono ON public.monitor_convites FOR ALL TO authenticated
    USING (empresa_id = auth.uid())
    WITH CHECK (empresa_id = auth.uid() AND public.sou_proprietario());
DROP POLICY IF EXISTS empresa_monitores_dono ON public.empresa_monitores;
CREATE POLICY empresa_monitores_dono ON public.empresa_monitores FOR SELECT TO authenticated
    USING (empresa_id = auth.uid() AND public.sou_proprietario());
DROP POLICY IF EXISTS empresa_monitores_dono_upd ON public.empresa_monitores;
CREATE POLICY empresa_monitores_dono_upd ON public.empresa_monitores FOR UPDATE TO authenticated
    USING (empresa_id = auth.uid() AND public.sou_proprietario())
    WITH CHECK (empresa_id = auth.uid() AND public.sou_proprietario());
DROP POLICY IF EXISTS escala_historico_dono ON public.escala_historico;
CREATE POLICY escala_historico_dono ON public.escala_historico FOR SELECT TO authenticated
    USING (public.evento_e_meu(evento_id));

REVOKE ALL ON public.monitor_convites, public.empresa_monitores, public.escala_historico FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.monitor_convites TO authenticated;
GRANT UPDATE (nome) ON public.monitor_convites TO authenticated;
GRANT SELECT ON public.empresa_monitores TO authenticated;
GRANT UPDATE (ativo) ON public.empresa_monitores TO authenticated;
GRANT SELECT ON public.escala_historico TO authenticated;

-- Cadastro: aceita tipo 'monitor' só com link pessoal válido (uso único). Resto igual ao que já existia.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
    meta JSONB := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
    v_tipo TEXT := meta->>'tipo';
    v_nome TEXT := COALESCE(NULLIF(meta->>'nome', ''), split_part(NEW.email, '@', 1));
    v_empresa UUID;
    v_prof UUID;
    v_mc monitor_convites%ROWTYPE;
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
            INSERT INTO equipe_membros (empresa_id, profissional_id) VALUES (v_empresa, v_prof)
            ON CONFLICT DO NOTHING;
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

-- Quem convidou o monitor (link anônimo): mostra a empresa e o nome para pré-preencher
CREATE OR REPLACE FUNCTION public.convite_monitor_info(p_token TEXT)
RETURNS TABLE(empresa_nome TEXT, nome TEXT, usado BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT public.nome_empresa_convite(c.empresa_id), c.nome, c.usado_por IS NOT NULL
      FROM monitor_convites c WHERE c.token = p_token AND char_length(p_token) >= 32
$$;

-- Empresa do monitor logado (NULL se não é monitor ou foi desativado)
CREATE OR REPLACE FUNCTION public.empresa_do_monitor()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT m.empresa_id FROM empresa_monitores m
      JOIN perfis p ON p.id = m.monitor_id AND p.tipo = 'monitor'
     WHERE m.monitor_id = auth.uid() AND m.ativo
$$;

CREATE OR REPLACE FUNCTION public.monitor_meu()
RETURNS TABLE(empresa_id UUID, empresa_nome TEXT, nome TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT m.empresa_id, public.nome_empresa_convite(m.empresa_id), m.nome
      FROM empresa_monitores m WHERE m.monitor_id = auth.uid() AND m.ativo
$$;

-- Todas as festas da empresa (de 60 dias atrás em diante). SEM cachê, cliente, pagamento nem financeiro.
CREATE OR REPLACE FUNCTION public.monitor_festas()
RETURNS TABLE(id UUID, titulo TEXT, data_evento DATE, hora_inicio TIME, hora_fim TIME, localizacao TEXT,
              status TEXT, vagas_totais INT, vagas_confirmadas INT, observacoes TEXT, contato_local TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_emp UUID := public.empresa_do_monitor();
BEGIN
    IF v_emp IS NULL THEN RAISE EXCEPTION 'SO_MONITOR'; END IF;
    RETURN QUERY
    SELECT e.id, e.titulo::text, e.data_evento, e.hora_inicio, e.hora_fim, e.localizacao, e.status::text,
           e.vagas_totais, e.vagas_confirmadas, e.observacoes, e.contato_local
      FROM eventos e
     WHERE e.proprietario_id = v_emp AND e.data_evento >= public.hoje_br() - 60
     ORDER BY e.data_evento, e.hora_inicio;
END;
$$;

CREATE OR REPLACE FUNCTION public.monitor_vagas(p_evento UUID)
RETURNS TABLE(talento TEXT, vagas INT, confirmados INT, pendentes INT, cache NUMERIC, a_combinar BOOLEAN)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_emp UUID := public.empresa_do_monitor();
BEGIN
    IF v_emp IS NULL THEN RAISE EXCEPTION 'SO_MONITOR'; END IF;
    IF NOT EXISTS (SELECT 1 FROM eventos e WHERE e.id = p_evento AND e.proprietario_id = v_emp) THEN
        RAISE EXCEPTION 'EVENTO_NAO_ENCONTRADO';
    END IF;
    RETURN QUERY
    SELECT v.talento, v.vagas,
           (SELECT COUNT(*)::int FROM convites_escala c WHERE c.evento_id = v.evento_id AND c.talento = v.talento AND c.status = 'confirmado'),
           (SELECT COUNT(*)::int FROM convites_escala c WHERE c.evento_id = v.evento_id AND c.talento = v.talento AND c.status = 'pendente'),
           -- cachê do recreador nesta vaga (mesma regra do cachê a pagar); "a combinar" não mostra valor nenhum
           CASE WHEN v.a_combinar THEN NULL ELSE COALESCE(v.cache, (SELECT ev.valor_cache FROM eventos ev WHERE ev.id = v.evento_id)) END::numeric,
           COALESCE(v.a_combinar, FALSE)
      FROM evento_vagas v WHERE v.evento_id = p_evento ORDER BY v.ordem;
END;
$$;

-- Escala da festa. WhatsApp só da equipe interna ou de quem já confirmou (mesma regra que a empresa vê).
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
             WHERE h.evento_id = c.evento_id AND h.profissional_id = pr.id AND h.acao IN ('escalou', 'chamou_de_novo')
             ORDER BY h.em DESC LIMIT 1)
      FROM convites_escala c JOIN profissionais pr ON pr.id = c.profissional_id
     WHERE c.evento_id = p_evento
       AND public.visivel_para(v_emp, pr.id)
     ORDER BY c.talento, pr.nome;
END;
$$;

-- Quem dá para escalar: equipe interna e rede (externos), com a disponibilidade marcada para o dia da festa.
CREATE OR REPLACE FUNCTION public.monitor_candidatos(p_evento UUID)
RETURNS TABLE(profissional_id UUID, nome TEXT, especialidades TEXT[], interna BOOLEAN, disponibilidade TEXT, convite_status TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_emp UUID := public.empresa_do_monitor(); v_dia DATE;
BEGIN
    IF v_emp IS NULL THEN RAISE EXCEPTION 'SO_MONITOR'; END IF;
    SELECT e.data_evento INTO v_dia FROM eventos e WHERE e.id = p_evento AND e.proprietario_id = v_emp;
    IF v_dia IS NULL THEN RAISE EXCEPTION 'EVENTO_NAO_ENCONTRADO'; END IF;
    RETURN QUERY
    SELECT pr.id, pr.nome::text, pr.especialidades,
           EXISTS (SELECT 1 FROM equipe_membros m WHERE m.empresa_id = v_emp AND m.profissional_id = pr.id),
           d.status,
           c.status::text
      FROM profissionais pr
      LEFT JOIN disponibilidade_recreador d ON d.profissional_id = pr.id AND d.dia = v_dia
      LEFT JOIN convites_escala c ON c.profissional_id = pr.id AND c.evento_id = p_evento
     WHERE pr.status = 'ativo' AND pr.user_id IS NOT NULL
       AND EXISTS (SELECT 1 FROM evento_vagas v WHERE v.evento_id = p_evento AND v.talento = ANY(pr.especialidades))
       AND public.visivel_para(v_emp, pr.id)
       AND (EXISTS (SELECT 1 FROM equipe_membros m WHERE m.empresa_id = v_emp AND m.profissional_id = pr.id)
            OR COALESCE(pr.disponivel_rede, FALSE))
     ORDER BY 4 DESC, pr.nome;
END;
$$;

-- Escala (convida) um recreador para a festa e registra quem fez. Também "chama de novo" quem recusou/saiu.
CREATE OR REPLACE FUNCTION public.monitor_escalar(p_evento UUID, p_prof UUID, p_talento TEXT DEFAULT NULL)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
    v_emp UUID := public.empresa_do_monitor();
    e eventos%ROWTYPE;
    pr profissionais%ROWTYPE;
    v_talento TEXT;
    v_interna BOOLEAN;
    v_nome TEXT;
    v_status TEXT;
BEGIN
    IF v_emp IS NULL THEN RAISE EXCEPTION 'SO_MONITOR'; END IF;
    SELECT * INTO e FROM eventos WHERE id = p_evento AND proprietario_id = v_emp FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'EVENTO_NAO_ENCONTRADO'; END IF;
    IF e.status = 'cancelado' THEN RAISE EXCEPTION 'EVENTO_CANCELADO'; END IF;
    SELECT * INTO pr FROM profissionais WHERE id = p_prof AND status = 'ativo' AND user_id IS NOT NULL;
    IF NOT FOUND OR NOT public.visivel_para(v_emp, pr.id) THEN RAISE EXCEPTION 'MONITOR_RECREADOR_INDISPONIVEL'; END IF;
    v_interna := EXISTS (SELECT 1 FROM equipe_membros m WHERE m.empresa_id = v_emp AND m.profissional_id = pr.id);
    IF NOT v_interna AND NOT COALESCE(pr.disponivel_rede, FALSE) THEN RAISE EXCEPTION 'MONITOR_RECREADOR_INDISPONIVEL'; END IF;

    v_talento := COALESCE(p_talento, public.escolher_vaga(e.id, pr.especialidades, NULL, FALSE));
    IF v_talento IS NULL OR NOT (v_talento = ANY(pr.especialidades))
       OR NOT EXISTS (SELECT 1 FROM evento_vagas v WHERE v.evento_id = e.id AND v.talento = v_talento) THEN
        RAISE EXCEPTION 'TALENTO_NAO_COMBINA';
    END IF;

    SELECT m.nome INTO v_nome FROM empresa_monitores m WHERE m.monitor_id = auth.uid();
    SELECT c.status INTO v_status FROM convites_escala c WHERE c.evento_id = e.id AND c.profissional_id = pr.id;
    IF v_status IS NULL THEN
        INSERT INTO convites_escala (evento_id, profissional_id, status, talento) VALUES (e.id, pr.id, 'pendente', v_talento);
        INSERT INTO escala_historico (evento_id, profissional_id, acao, por, por_nome, externo)
        VALUES (e.id, pr.id, 'escalou', auth.uid(), v_nome, NOT v_interna);
        RETURN 'convidado';
    ELSIF v_status IN ('removido', 'desistiu', 'recusado') THEN
        UPDATE convites_escala SET status = 'pendente', respondido_em = NULL, talento = v_talento,
               aviso = 'A empresa chamou você de novo para este evento.'
         WHERE evento_id = e.id AND profissional_id = pr.id;
        INSERT INTO escala_historico (evento_id, profissional_id, acao, por, por_nome, externo)
        VALUES (e.id, pr.id, 'chamou_de_novo', auth.uid(), v_nome, NOT v_interna);
        RETURN 'convidado';
    END IF;
    RETURN 'ja_na_escala';
END;
$$;

CREATE OR REPLACE FUNCTION public.monitor_remover(p_convite UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
    v_emp UUID := public.empresa_do_monitor();
    c convites_escala%ROWTYPE;
    v_nome TEXT;
BEGIN
    IF v_emp IS NULL THEN RAISE EXCEPTION 'SO_MONITOR'; END IF;
    SELECT * INTO c FROM convites_escala WHERE id = p_convite;
    IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM eventos e WHERE e.id = c.evento_id AND e.proprietario_id = v_emp) THEN
        RAISE EXCEPTION 'CONVITE_NAO_ENCONTRADO';
    END IF;
    IF c.status NOT IN ('pendente', 'confirmado') THEN RETURN; END IF;
    SELECT m.nome INTO v_nome FROM empresa_monitores m WHERE m.monitor_id = auth.uid();
    UPDATE convites_escala SET status = 'removido', respondido_em = NOW(), aviso = 'A empresa tirou você da escala deste evento.'
     WHERE id = c.id;
    INSERT INTO escala_historico (evento_id, profissional_id, acao, por, por_nome, externo)
    VALUES (c.evento_id, c.profissional_id, 'removeu', auth.uid(), v_nome,
            NOT EXISTS (SELECT 1 FROM equipe_membros m WHERE m.empresa_id = v_emp AND m.profissional_id = c.profissional_id));
END;
$$;

-- Permissões: só logado (o monitor é checado dentro de cada função); o link do monitor é aberto a visitantes.
REVOKE EXECUTE ON FUNCTION public.empresa_do_monitor(), public.monitor_meu(), public.monitor_festas(),
  public.monitor_vagas(UUID), public.monitor_escala(UUID), public.monitor_candidatos(UUID),
  public.monitor_escalar(UUID, UUID, TEXT), public.monitor_remover(UUID), public.convite_monitor_info(TEXT) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.empresa_do_monitor(), public.monitor_meu(), public.monitor_festas(),
  public.monitor_vagas(UUID), public.monitor_escala(UUID), public.monitor_candidatos(UUID),
  public.monitor_escalar(UUID, UUID, TEXT), public.monitor_remover(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.convite_monitor_info(TEXT) TO anon, authenticated;
