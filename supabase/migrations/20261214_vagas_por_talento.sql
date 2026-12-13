-- ========================================================
-- MARGENTA RECREAÇÃO - VAGAS POR TALENTO NO EVENTO
-- Pré-requisitos: todas as migrações anteriores (até 20261213_equipes_pagamentos.sql).
-- Rodar no SQL Editor do Supabase (é idempotente).
--
-- O que muda:
--  1. O evento passa a ter vagas POR talento (ex.: 1 mágico, 1 palhaço, 2 garçons).
--     Fonte da verdade: tabela evento_vagas. eventos.vagas_totais continua existindo
--     e é sempre a soma; eventos.talentos_exigidos é sempre a lista de talentos.
--  2. Cada convite guarda o talento da vaga (convites_escala.talento). Quem aceita
--     ocupa a vaga daquele talento. Se a pessoa tem mais de um talento do evento e a
--     vaga principal já encheu, o aceite cai em outro talento dela que ainda tem vaga.
--  3. O limite por talento é aplicado no banco, com trava do evento: aceites
--     simultâneos nunca passam do limite.
--  4. Corrige o evento com muitos talentos que não salvava (perfil_exigido era
--     VARCHAR(100) e recebia a lista inteira de talentos).
--  5. Eventos existentes são migrados sem perder dados (ver bloco 9).
-- ========================================================

-- ---------- 1. ESTRUTURA ----------
ALTER TABLE eventos ALTER COLUMN perfil_exigido TYPE TEXT;      -- bug dos 100 caracteres
ALTER TABLE convites_escala ADD COLUMN IF NOT EXISTS talento TEXT;   -- vaga que o convite ocupa

CREATE TABLE IF NOT EXISTS evento_vagas (
    evento_id UUID NOT NULL REFERENCES eventos(id) ON DELETE CASCADE,
    talento   TEXT NOT NULL CHECK (length(trim(talento)) BETWEEN 1 AND 200),
    vagas     INTEGER NOT NULL CHECK (vagas BETWEEN 1 AND 500),
    ordem     INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (evento_id, talento)
);

ALTER TABLE evento_vagas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS evento_vagas_dono_ler ON evento_vagas;
CREATE POLICY evento_vagas_dono_ler ON evento_vagas FOR SELECT TO authenticated
  USING (public.evento_e_meu(evento_id));
REVOKE ALL ON evento_vagas FROM anon, authenticated;
GRANT SELECT ON evento_vagas TO authenticated;   -- escrita só pelas funções abaixo

-- ---------- 2. FUNÇÕES AUXILIARES ----------
-- Confirmados naquele talento do evento
CREATE OR REPLACE FUNCTION public.vagas_ocupadas(p_evento UUID, p_talento TEXT)
RETURNS INTEGER LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT COUNT(*)::int FROM convites_escala
     WHERE evento_id = p_evento AND status = 'confirmado' AND talento = p_talento
$$;

-- Vagas que ainda restam naquele talento
CREATE OR REPLACE FUNCTION public.vagas_abertas(p_evento UUID, p_talento TEXT)
RETURNS INTEGER LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT COALESCE((SELECT GREATEST(v.vagas - public.vagas_ocupadas(v.evento_id, v.talento), 0)
                       FROM evento_vagas v WHERE v.evento_id = p_evento AND v.talento = p_talento), 0)
$$;

-- Em qual vaga do evento esta pessoa entra? Entre os talentos dela que o evento pede:
-- prefere uma vaga com lugar, depois a preferida (p_pref), depois a ordem do evento.
-- p_so_abertas = TRUE devolve NULL se todas estiverem cheias.
CREATE OR REPLACE FUNCTION public.escolher_vaga(p_evento UUID, p_esp TEXT[], p_pref TEXT, p_so_abertas BOOLEAN)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT x.talento FROM (
        SELECT v.talento, v.ordem,
               public.vagas_ocupadas(v.evento_id, v.talento) < v.vagas AS aberta
          FROM evento_vagas v
         WHERE v.evento_id = p_evento AND v.talento = ANY(COALESCE(p_esp, '{}'))
    ) x
    WHERE NOT p_so_abertas OR x.aberta
    ORDER BY x.aberta DESC, (x.talento IS NOT DISTINCT FROM p_pref) DESC, x.ordem
    LIMIT 1
$$;

-- ---------- 3. GRAVAR AS VAGAS DE UM EVENTO (uso interno) ----------
-- p_vagas: [{"talento":"Mágico","vagas":1}, ...] (a ordem é a ordem de exibição).
-- Troca todas as vagas do evento de uma vez e mantém eventos.vagas_totais e
-- eventos.talentos_exigidos em dia. Nunca deixa um talento com menos vagas do que
-- já tem confirmados. Convites pendentes de talento que saiu mudam de vaga ou somem.
CREATE OR REPLACE FUNCTION public.aplicar_vagas(p_evento UUID, p_vagas JSONB)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    novos TEXT[];
    qtds INTEGER[];
    n_itens INTEGER;
    n_dist INTEGER;
    total INTEGER;
    r RECORD;
BEGIN
    IF p_vagas IS NULL OR jsonb_typeof(p_vagas) <> 'array' OR jsonb_array_length(p_vagas) = 0 THEN
        RAISE EXCEPTION 'VAGAS_INVALIDAS';
    END IF;
    PERFORM 1 FROM eventos WHERE id = p_evento FOR UPDATE;          -- mesma trava do aceite
    IF NOT FOUND THEN RAISE EXCEPTION 'EVENTO_NAO_ENCONTRADO'; END IF;

    -- (sem tabela temporária: o Supabase bloqueia DELETE sem WHERE)
    SELECT array_agg(trim(a.x->>'talento') ORDER BY a.o), array_agg((a.x->>'vagas')::int ORDER BY a.o)
      INTO novos, qtds FROM jsonb_array_elements(p_vagas) WITH ORDINALITY a(x, o);
    n_itens := cardinality(novos);
    SELECT COUNT(DISTINCT t) INTO n_dist FROM unnest(novos) t;
    SELECT COALESCE(SUM(q), 0) INTO total FROM unnest(qtds) q;
    IF EXISTS (SELECT 1 FROM unnest(novos) t WHERE t IS NULL OR t = '')
       OR EXISTS (SELECT 1 FROM unnest(qtds) q WHERE q IS NULL OR q < 1)
       OR n_itens <> n_dist THEN
        RAISE EXCEPTION 'VAGAS_INVALIDAS';
    END IF;

    -- Não deixa tirar ou reduzir vaga que já tem gente confirmada
    IF EXISTS (
        SELECT 1 FROM (SELECT talento, COUNT(*) AS n FROM convites_escala
                        WHERE evento_id = p_evento AND status = 'confirmado' AND talento IS NOT NULL
                        GROUP BY talento) c
          LEFT JOIN unnest(novos, qtds) AS v(talento, vagas) ON v.talento = c.talento
         WHERE v.talento IS NULL OR c.n > v.vagas
    ) THEN
        RAISE EXCEPTION 'VAGAS_MENOR_QUE_CONFIRMADOS'
          USING HINT = 'Já há mais confirmados do que essas vagas. Tire alguém da escala antes.';
    END IF;

    DELETE FROM evento_vagas WHERE evento_id = p_evento AND talento <> ALL(novos);
    INSERT INTO evento_vagas (evento_id, talento, vagas, ordem)
    SELECT p_evento, v.talento, v.vagas, v.ordem::int FROM unnest(novos, qtds) WITH ORDINALITY AS v(talento, vagas, ordem)
    ON CONFLICT (evento_id, talento) DO UPDATE SET vagas = EXCLUDED.vagas, ordem = EXCLUDED.ordem;

    -- Convites pendentes de um talento que saiu: muda para outra vaga da pessoa ou remove
    FOR r IN
        SELECT c.id, pr.especialidades FROM convites_escala c
          JOIN profissionais pr ON pr.id = c.profissional_id
         WHERE c.evento_id = p_evento AND c.status = 'pendente'
           AND (c.talento IS NULL OR c.talento <> ALL(novos))
    LOOP
        UPDATE convites_escala SET talento = public.escolher_vaga(p_evento, r.especialidades, NULL, FALSE)
         WHERE id = r.id;
    END LOOP;
    DELETE FROM convites_escala WHERE evento_id = p_evento AND status = 'pendente' AND talento IS NULL;

    -- Totais do evento: o gatilho de edição recalcula confirmados e status
    PERFORM set_config('margenta.vagas', 'on', TRUE);
    UPDATE eventos
       SET talentos_exigidos = novos,
           perfil_exigido = array_to_string(novos, ', '),
           vagas_totais = total
     WHERE id = p_evento;
    PERFORM set_config('margenta.vagas', 'off', TRUE);
END;
$$;

-- ---------- 4. O QUE A TELA CHAMA ----------
-- Empresa define as vagas do próprio evento (criação e edição)
CREATE OR REPLACE FUNCTION public.definir_vagas_evento(p_evento UUID, p_vagas JSONB)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.evento_e_meu(p_evento) THEN RAISE EXCEPTION 'EVENTO_NAO_ENCONTRADO'; END IF;
    PERFORM public.aplicar_vagas(p_evento, p_vagas);
END;
$$;

-- Convida quem tem algum talento do evento (rede aberta ou equipe da empresa), com o
-- talento da vaga já anotado no convite. Devolve quantos convites novos foram criados.
CREATE OR REPLACE FUNCTION public.convidar_evento(p_evento UUID)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    e eventos%ROWTYPE;
    n INTEGER;
BEGIN
    IF NOT public.evento_e_meu(p_evento) THEN RAISE EXCEPTION 'EVENTO_NAO_ENCONTRADO'; END IF;
    SELECT * INTO e FROM eventos WHERE id = p_evento;
    IF e.status = 'cancelado' THEN RETURN 0; END IF;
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

-- ---------- 5. EVENTO NOVO SEMPRE TEM VAGAS ----------
-- Evento criado sem vagas por talento (cliente antigo, importação) ganha uma divisão
-- padrão a partir de talentos_exigidos e vagas_totais. A tela depois grava as vagas certas.
CREATE OR REPLACE FUNCTION public.criar_vagas_padrao(p_evento UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    e eventos%ROWTYPE;
    tal TEXT[];
    k INTEGER; conf INTEGER; sobra INTEGER; q INTEGER; i INTEGER;
    v JSONB := '[]'::jsonb;
BEGIN
    SELECT * INTO e FROM eventos WHERE id = p_evento;
    IF NOT FOUND OR EXISTS (SELECT 1 FROM evento_vagas WHERE evento_id = p_evento) THEN RETURN; END IF;

    tal := ARRAY(SELECT t FROM unnest(CASE WHEN cardinality(e.talentos_exigidos) > 0 THEN e.talentos_exigidos
                                           ELSE ARRAY[e.perfil_exigido] END) WITH ORDINALITY u(t, o)
                  WHERE t IS NOT NULL AND trim(t) <> '' GROUP BY t ORDER BY min(o));
    k := COALESCE(cardinality(tal), 0);
    IF k = 0 THEN RETURN; END IF;

    -- Convites com resposta sem talento: primeiro talento do evento que a pessoa tem
    -- (quem já confirmou e não bate com nenhum fica na primeira vaga)
    UPDATE convites_escala c
       SET talento = COALESCE(
             (SELECT t FROM unnest(tal) WITH ORDINALITY u(t, o) WHERE t = ANY(pr.especialidades) ORDER BY o LIMIT 1),
             CASE WHEN c.status = 'confirmado' THEN tal[1] END)
      FROM profissionais pr
     WHERE c.evento_id = p_evento AND pr.id = c.profissional_id AND c.talento IS NULL;

    SELECT COUNT(*) INTO conf FROM convites_escala WHERE evento_id = p_evento AND status = 'confirmado';
    sobra := GREATEST(e.vagas_totais - conf, 0);
    IF e.vagas_totais < k THEN
        RAISE NOTICE 'Evento % tinha % vaga(s) para % talentos: cada talento ficou com pelo menos 1 vaga.', p_evento, e.vagas_totais, k;
    END IF;
    FOR i IN 1..k LOOP
        q := (SELECT COUNT(*)::int FROM convites_escala WHERE evento_id = p_evento AND status = 'confirmado' AND talento = tal[i])
             + sobra / k + CASE WHEN i <= sobra % k THEN 1 ELSE 0 END;
        v := v || jsonb_build_object('talento', tal[i], 'vagas', GREATEST(q, 1));
    END LOOP;
    PERFORM public.aplicar_vagas(p_evento, v);
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_evento_depois_insert()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    PERFORM public.criar_vagas_padrao(NEW.id);
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS evento_depois_insert ON eventos;
CREATE TRIGGER evento_depois_insert
    AFTER INSERT ON eventos
    FOR EACH ROW EXECUTE FUNCTION public.trg_evento_depois_insert();

-- ---------- 6. EDIÇÃO DO EVENTO ----------
-- Igual à versão anterior, mais uma trava: a empresa não muda talentos nem vagas
-- direto na tabela (isso desalinharia evento_vagas); passa por definir_vagas_evento.
CREATE OR REPLACE FUNCTION public.trg_evento_antes_update()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_status_plano TEXT;
    n INTEGER;
BEGIN
    IF auth.uid() IS NOT NULL AND COALESCE(current_setting('margenta.vagas', TRUE), '') <> 'on'
       AND (NEW.talentos_exigidos IS DISTINCT FROM OLD.talentos_exigidos
            OR NEW.vagas_totais IS DISTINCT FROM OLD.vagas_totais
            OR NEW.perfil_exigido IS DISTINCT FROM OLD.perfil_exigido) THEN
        RAISE EXCEPTION 'USE_VAGAS_POR_TALENTO'
          USING HINT = 'Atualize a página: as vagas agora são definidas por talento.';
    END IF;

    IF NEW.data_evento IS DISTINCT FROM OLD.data_evento AND OLD.data_evento <= public.hoje_br() THEN
        SELECT status INTO v_status_plano FROM assinaturas WHERE empresa_id = OLD.proprietario_id;
        IF COALESCE(v_status_plano, 'teste') <> 'ativa' THEN
            RAISE EXCEPTION 'PLANO_TROCA_DATA'
              USING HINT = 'Este evento já aconteceu. No teste grátis ou com pagamento em atraso, assine para criar outro evento.';
        END IF;
    END IF;

    IF OLD.status = 'cancelado' AND (
         NEW.status <> 'cancelado'
         OR (NEW.titulo, NEW.cliente, NEW.data_evento, NEW.hora_inicio, NEW.hora_fim, NEW.localizacao,
             NEW.valor_cache, NEW.vagas_totais, NEW.observacoes, NEW.contato_local, NEW.pagamento_info,
             NEW.talentos_exigidos)
            IS DISTINCT FROM
            (OLD.titulo, OLD.cliente, OLD.data_evento, OLD.hora_inicio, OLD.hora_fim, OLD.localizacao,
             OLD.valor_cache, OLD.vagas_totais, OLD.observacoes, OLD.contato_local, OLD.pagamento_info,
             OLD.talentos_exigidos)) THEN
        RAISE EXCEPTION 'EVENTO_CANCELADO' USING HINT = 'Evento cancelado não pode ser alterado. Crie um novo.';
    END IF;

    IF NEW.vagas_totais IS NULL OR NEW.vagas_totais < 1 THEN
        RAISE EXCEPTION 'VAGAS_INVALIDAS' USING HINT = 'O evento precisa de pelo menos 1 vaga.';
    END IF;

    SELECT COUNT(*)::int INTO n FROM convites_escala WHERE evento_id = NEW.id AND status = 'confirmado';
    IF NEW.vagas_totais < n AND NEW.vagas_totais IS DISTINCT FROM OLD.vagas_totais THEN
        RAISE EXCEPTION 'VAGAS_MENOR_QUE_CONFIRMADOS'
          USING HINT = 'Já há mais confirmados do que essas vagas. Tire alguém da escala antes.';
    END IF;
    NEW.vagas_confirmadas := n;
    IF NEW.status NOT IN ('cancelado', 'finalizado') THEN
        NEW.status := CASE WHEN n >= NEW.vagas_totais THEN 'preenchido' ELSE 'aberto' END;
    END IF;
    RETURN NEW;
END;
$$;

-- ---------- 7. ACEITE: A VAGA É DO TALENTO ----------
-- Mesmas regras de antes (travas na mesma ordem, choque de horário, evento passado e
-- cancelado), mas o limite agora é por talento. Erro novo: nenhum.
CREATE OR REPLACE FUNCTION public.responder_convite(p_convite UUID, p_resposta TEXT)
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

    -- Ordem das travas: ficha do recreador -> evento -> convite.
    -- A ficha serializa dois aceites do mesmo recreador (choque de horário);
    -- o evento serializa todos os aceites do evento (vagas por talento).
    SELECT especialidades INTO v_esp FROM profissionais WHERE id = v_prof FOR UPDATE;
    SELECT * INTO c FROM convites_escala WHERE id = p_convite AND profissional_id = v_prof;
    IF NOT FOUND THEN RAISE EXCEPTION 'CONVITE_NAO_ENCONTRADO'; END IF;
    SELECT * INTO e FROM eventos WHERE id = c.evento_id FOR UPDATE;
    SELECT * INTO c FROM convites_escala WHERE id = p_convite FOR UPDATE;  -- relê já travado
    IF e.status = 'cancelado' THEN RAISE EXCEPTION 'EVENTO_CANCELADO'; END IF;
    IF e.status = 'finalizado' THEN RAISE EXCEPTION 'EVENTO_PASSADO'; END IF;
    IF (e.data_evento + e.hora_fim + CASE WHEN e.hora_fim <= e.hora_inicio THEN INTERVAL '1 day' ELSE INTERVAL '0' END)
         < (NOW() AT TIME ZONE 'America/Sao_Paulo') THEN
        RAISE EXCEPTION 'EVENTO_PASSADO';
    END IF;
    IF c.status = 'removido' THEN RAISE EXCEPTION 'RESPOSTA_INVALIDA'; END IF;

    v_tal := c.talento;
    IF p_resposta = 'confirmado' THEN
        IF c.status = 'confirmado' THEN RETURN 'confirmado'; END IF;
        -- Vaga do talento do convite; se encheu, outro talento da pessoa que ainda tenha vaga
        v_tal := public.escolher_vaga(e.id, v_esp, c.talento, TRUE);
        IF v_tal IS NULL THEN RAISE EXCEPTION 'VAGAS_ESGOTADAS'; END IF;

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

-- ---------- 8. TELAS ----------
-- Recreador: a vaga (talento) do convite e quantas restam NAQUELA vaga
DROP FUNCTION IF EXISTS public.meus_convites();
CREATE FUNCTION public.meus_convites()
RETURNS TABLE (
    convite_id UUID, status TEXT, aviso TEXT, respondido_em TIMESTAMPTZ,
    evento_id UUID, titulo TEXT, empresa_nome TEXT,
    data_evento DATE, hora_inicio TIME, hora_fim TIME, localizacao TEXT,
    valor_cache NUMERIC, talentos TEXT[], observacoes TEXT, pagamento_info TEXT,
    contato_local TEXT, evento_status TEXT, vagas_restantes INTEGER, talento TEXT
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT c.id, c.status::text, c.aviso, c.respondido_em,
           e.id, e.titulo::text, COALESCE(p.empresa_nome, p.nome)::text,
           e.data_evento, e.hora_inicio, e.hora_fim, e.localizacao,
           e.valor_cache,
           CASE WHEN array_length(e.talentos_exigidos, 1) > 0 THEN e.talentos_exigidos ELSE ARRAY[e.perfil_exigido::text] END,
           e.observacoes, e.pagamento_info,
           CASE WHEN c.status = 'confirmado' THEN e.contato_local END,
           e.status::text,
           public.vagas_abertas(e.id, v.t), v.t
      FROM convites_escala c
      JOIN eventos e ON e.id = c.evento_id
      JOIN profissionais pr ON pr.id = c.profissional_id
      LEFT JOIN perfis p ON p.id = e.proprietario_id
      CROSS JOIN LATERAL (
          SELECT CASE WHEN c.status = 'confirmado' THEN c.talento
                      ELSE COALESCE(public.escolher_vaga(e.id, pr.especialidades, c.talento, TRUE), c.talento) END AS t
      ) v
     WHERE c.profissional_id = public.meu_profissional_id()
     ORDER BY e.data_evento, e.hora_inicio
$$;

-- Empresa: escala do evento, agora com o talento de cada convite
DROP FUNCTION IF EXISTS public.escala_do_evento(UUID);
CREATE FUNCTION public.escala_do_evento(p_evento UUID)
RETURNS TABLE (convite_id UUID, status TEXT, respondido_em TIMESTAMPTZ, aviso TEXT,
               nome TEXT, especialidades TEXT[], telefone TEXT, da_minha_equipe BOOLEAN, pix_chave TEXT,
               talento TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.evento_e_meu(p_evento) THEN RAISE EXCEPTION 'EVENTO_NAO_ENCONTRADO'; END IF;
    RETURN QUERY
    SELECT c.id, c.status::text, c.respondido_em, c.aviso,
           pr.nome::text, pr.especialidades,
           CASE WHEN c.status = 'confirmado' OR public.na_minha_equipe(pr.id) THEN pr.telefone::text END,
           public.na_minha_equipe(pr.id),
           CASE WHEN c.status = 'confirmado' THEN pr.pix_chave::text END,
           c.talento
      FROM convites_escala c
      JOIN profissionais pr ON pr.id = c.profissional_id
     WHERE c.evento_id = p_evento
     ORDER BY CASE c.status WHEN 'confirmado' THEN 0 WHEN 'pendente' THEN 1 ELSE 2 END, pr.nome;
END;
$$;

-- Quem chega depois (cadastro novo, entrou na equipe, ganhou talento) também é convidado,
-- já com o talento da vaga
CREATE OR REPLACE FUNCTION public.convidar_para_eventos_abertos(p_prof UUID)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n INTEGER;
BEGIN
    INSERT INTO convites_escala (evento_id, profissional_id, status, talento)
    SELECT e.id, pr.id, 'pendente', public.escolher_vaga(e.id, pr.especialidades, NULL, FALSE)
      FROM profissionais pr
      JOIN eventos e
        ON e.status IN ('aberto', 'preenchido')   -- preenchido também: se a vaga reabrir, a pessoa já está convidada
       AND (e.data_evento + e.hora_fim + CASE WHEN e.hora_fim <= e.hora_inicio THEN INTERVAL '1 day' ELSE INTERVAL '0' END)
           > (NOW() AT TIME ZONE 'America/Sao_Paulo')
       AND EXISTS (SELECT 1 FROM evento_vagas v WHERE v.evento_id = e.id AND v.talento = ANY(pr.especialidades))
       AND (pr.disponivel_rede IS TRUE
            OR EXISTS (SELECT 1 FROM equipe_membros m
                        WHERE m.empresa_id = e.proprietario_id AND m.profissional_id = pr.id))
     WHERE pr.id = p_prof AND pr.user_id IS NOT NULL AND pr.status = 'ativo'
    ON CONFLICT (evento_id, profissional_id) DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
END;
$$;

-- ---------- 9. PERMISSÕES ----------
REVOKE EXECUTE ON FUNCTION public.vagas_ocupadas(UUID, TEXT), public.vagas_abertas(UUID, TEXT),
  public.escolher_vaga(UUID, TEXT[], TEXT, BOOLEAN), public.aplicar_vagas(UUID, JSONB),
  public.criar_vagas_padrao(UUID), public.trg_evento_depois_insert(), public.trg_evento_antes_update(),
  public.convidar_para_eventos_abertos(UUID)
  FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.definir_vagas_evento(UUID, JSONB), public.convidar_evento(UUID),
  public.meus_convites(), public.escala_do_evento(UUID), public.responder_convite(UUID, TEXT)
  FROM anon, public;
GRANT EXECUTE ON FUNCTION public.definir_vagas_evento(UUID, JSONB), public.convidar_evento(UUID),
  public.meus_convites(), public.escala_do_evento(UUID), public.responder_convite(UUID, TEXT)
  TO authenticated;

-- ---------- 10. MIGRA OS EVENTOS QUE JÁ EXISTEM ----------
-- Eventos que estavam com "N vagas para qualquer um dos talentos" viram vagas por talento:
-- quem já confirmou fica na vaga do seu talento e as vagas que sobram são divididas
-- entre os talentos, na ordem. O total de vagas e os confirmados não mudam (exceção: evento
-- com menos vagas do que talentos fica com 1 vaga por talento; a empresa ajusta ao editar).
DO $$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT id FROM eventos e WHERE NOT EXISTS (SELECT 1 FROM evento_vagas v WHERE v.evento_id = e.id) LOOP
        PERFORM public.criar_vagas_padrao(r.id);
    END LOOP;
    -- convites antigos que ainda estão sem talento (ex.: pendentes): a vaga que combina com a pessoa
    UPDATE convites_escala c
       SET talento = public.escolher_vaga(c.evento_id, pr.especialidades, NULL, FALSE)
      FROM profissionais pr
     WHERE pr.id = c.profissional_id AND c.talento IS NULL;
END $$;

-- ---------- 11. CORREÇÃO: EMPRESA VOLTA A LER A PRÓPRIA ASSINATURA ----------
-- Em produção a tabela estava sem SELECT para "authenticated"; a RLS (assinatura_propria)
-- já limita a cada empresa à própria linha. Sem o grant o painel caía no "Teste grátis".
GRANT SELECT ON assinaturas TO authenticated;
