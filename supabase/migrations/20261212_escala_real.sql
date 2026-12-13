-- ========================================================
-- MARGENTA RECREAÇÃO - ESCALA QUE FUNCIONA NA VIDA REAL (MVP)
-- Pré-requisitos: 20261212_auth.sql, 20261212_rls.sql, 20261212_talentos.sql,
--                 20261212_assinaturas.sql
-- Rodar no SQL Editor do Supabase (é idempotente).
-- ATENÇÃO: se rodar este arquivo de novo, rode 20261213_equipes_pagamentos.sql logo depois
-- (ele substitui partes daqui; sem isso, regras de privacidade e data voltam atrás).
--
-- O que muda:
--  1. Aceite só pelo banco (RPC): respeita vagas, choque de horário, evento passado
--     e evento cancelado. Contagem de confirmados sempre certa.
--  2. A empresa vê a escala de cada evento; o WhatsApp só de quem confirmou
--     ou de quem é da própria equipe.
--  3. Mudou data, horário, local ou cachê? Quem tinha confirmado precisa aceitar de novo.
--  4. Evento é cancelado (não apagado), e o recreador vê o aviso.
--  5. Telefone, e-mail e PIX dos recreadores deixam de ficar abertos para todas as empresas.
--  6. O recreador não altera a própria avaliação.
--  7. Fecha a brecha de reusar o evento do teste grátis trocando a data.
-- ========================================================

-- ---------- 1. NOVAS COLUNAS ----------
ALTER TABLE eventos ADD COLUMN IF NOT EXISTS contato_local TEXT;     -- quem procurar no dia (nome e WhatsApp)
ALTER TABLE eventos ADD COLUMN IF NOT EXISTS pagamento_info TEXT;    -- forma e prazo do pagamento do cachê
ALTER TABLE convites_escala ADD COLUMN IF NOT EXISTS aviso TEXT;     -- motivo de um convite voltar a pendente

-- Status do convite:
--   pendente | confirmado | recusado
--   desistiu  (recreador saiu depois de confirmar)
--   removido  (empresa tirou o recreador da escala)

-- ---------- 2. CONTAGEM DE CONFIRMADOS ----------
CREATE OR REPLACE FUNCTION public.recontar_vagas(p_evento UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    UPDATE eventos e
       SET vagas_confirmadas = sub.n,
           status = CASE
                      WHEN e.status IN ('cancelado', 'finalizado') THEN e.status
                      WHEN sub.n >= e.vagas_totais THEN 'preenchido'
                      ELSE 'aberto'
                    END
      FROM (SELECT COUNT(*)::int AS n FROM convites_escala
             WHERE evento_id = p_evento AND status = 'confirmado') sub
     WHERE e.id = p_evento;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_convite_recontar()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        PERFORM public.recontar_vagas(OLD.evento_id);
        RETURN OLD;
    END IF;
    PERFORM public.recontar_vagas(NEW.evento_id);
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS convite_recontar ON convites_escala;
CREATE TRIGGER convite_recontar
    AFTER INSERT OR UPDATE OF status OR DELETE ON convites_escala
    FOR EACH ROW EXECUTE FUNCTION public.trg_convite_recontar();

-- ---------- 3. REGRAS AO EDITAR UM EVENTO ----------
-- Antes de gravar: a empresa não escreve a contagem nem o status "preenchido"
-- por conta própria, e no teste grátis (ou em atraso) não troca a data do evento.
CREATE OR REPLACE FUNCTION public.trg_evento_antes_update()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_status_plano TEXT;
    n INTEGER;
BEGIN
    -- Corrigir a data antes do dia do evento pode; "reciclar" um evento que já
    -- aconteceu (ou é hoje) só com o plano ativo.
    IF NEW.data_evento IS DISTINCT FROM OLD.data_evento AND OLD.data_evento <= public.hoje_br() THEN
        SELECT status INTO v_status_plano FROM assinaturas WHERE empresa_id = OLD.proprietario_id;
        IF COALESCE(v_status_plano, 'teste') <> 'ativa' THEN
            RAISE EXCEPTION 'PLANO_TROCA_DATA'
              USING HINT = 'Este evento já aconteceu. No teste grátis ou com pagamento em atraso, assine para criar outro evento.';
        END IF;
    END IF;

    -- Cancelado é definitivo: não reabre nem muda os dados (só a contagem interna)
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

DROP TRIGGER IF EXISTS evento_antes_update ON eventos;
CREATE TRIGGER evento_antes_update
    BEFORE UPDATE ON eventos
    FOR EACH ROW EXECUTE FUNCTION public.trg_evento_antes_update();

-- Depois de gravar: se mudou algo que pesa na decisão do recreador,
-- quem tinha confirmado volta a pendente com um aviso. Se cancelou, avisa todos.
CREATE OR REPLACE FUNCTION public.trg_evento_depois_update()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    mudancas TEXT[] := '{}';
BEGIN
    IF NEW.status = 'cancelado' AND OLD.status <> 'cancelado' THEN
        UPDATE convites_escala SET aviso = 'Evento cancelado pela empresa.'
         WHERE evento_id = NEW.id AND status IN ('pendente', 'confirmado');
        RETURN NEW;
    END IF;

    IF NEW.data_evento IS DISTINCT FROM OLD.data_evento THEN mudancas := array_append(mudancas, 'data'); END IF;
    IF NEW.hora_inicio IS DISTINCT FROM OLD.hora_inicio OR NEW.hora_fim IS DISTINCT FROM OLD.hora_fim THEN mudancas := array_append(mudancas, 'horário'); END IF;
    IF NEW.localizacao IS DISTINCT FROM OLD.localizacao THEN mudancas := array_append(mudancas, 'local'); END IF;
    IF NEW.valor_cache IS DISTINCT FROM OLD.valor_cache THEN mudancas := array_append(mudancas, 'cachê'); END IF;

    IF array_length(mudancas, 1) > 0 THEN
        UPDATE convites_escala
           SET status = 'pendente',
               respondido_em = NULL,
               aviso = 'O evento mudou (' || array_to_string(mudancas, ', ') || '). Confirme de novo se ainda puder ir.'
         WHERE evento_id = NEW.id AND status = 'confirmado';
        -- Quem estava pendente também fica sabendo da mudança
        UPDATE convites_escala
           SET aviso = 'O evento mudou (' || array_to_string(mudancas, ', ') || ').'
         WHERE evento_id = NEW.id AND status = 'pendente' AND aviso IS NULL;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS evento_depois_update ON eventos;
CREATE TRIGGER evento_depois_update
    AFTER UPDATE ON eventos
    FOR EACH ROW EXECUTE FUNCTION public.trg_evento_depois_update();

-- Evento novo sempre começa zerado
CREATE OR REPLACE FUNCTION public.trg_evento_antes_insert()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    NEW.vagas_confirmadas := 0;
    NEW.status := 'aberto';
    IF NEW.vagas_totais IS NULL OR NEW.vagas_totais < 1 THEN
        RAISE EXCEPTION 'VAGAS_INVALIDAS' USING HINT = 'O evento precisa de pelo menos 1 vaga.';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS evento_antes_insert ON eventos;
CREATE TRIGGER evento_antes_insert
    BEFORE INSERT ON eventos
    FOR EACH ROW EXECUTE FUNCTION public.trg_evento_antes_insert();

-- ---------- 4. RECREADOR RESPONDE PELO BANCO ----------
-- p_resposta: 'confirmado' | 'recusado' | 'desistiu'
-- Erros (para a tela traduzir): CONVITE_NAO_ENCONTRADO, EVENTO_CANCELADO, EVENTO_PASSADO,
-- VAGAS_ESGOTADAS, CHOQUE_HORARIO, RESPOSTA_INVALIDA
CREATE OR REPLACE FUNCTION public.responder_convite(p_convite UUID, p_resposta TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    c convites_escala%ROWTYPE;
    e eventos%ROWTYPE;
    v_prof UUID := public.meu_profissional_id();
    v_inicio TIMESTAMP;
    v_fim TIMESTAMP;
    n INTEGER;
BEGIN
    IF v_prof IS NULL THEN RAISE EXCEPTION 'CONVITE_NAO_ENCONTRADO'; END IF;

    -- Ordem das travas: ficha do recreador -> evento -> convite (a mesma ordem da edição
    -- do evento, que trava o evento e depois os convites; assim não há deadlock).
    -- A ficha serializa dois aceites do mesmo recreador (choque de horário);
    -- o evento serializa dois aceites para a mesma vaga.
    PERFORM 1 FROM profissionais WHERE id = v_prof FOR UPDATE;
    SELECT * INTO c FROM convites_escala WHERE id = p_convite AND profissional_id = v_prof;
    IF NOT FOUND THEN RAISE EXCEPTION 'CONVITE_NAO_ENCONTRADO'; END IF;
    SELECT * INTO e FROM eventos WHERE id = c.evento_id FOR UPDATE;
    SELECT * INTO c FROM convites_escala WHERE id = p_convite FOR UPDATE;  -- relê já travado
    IF e.status = 'cancelado' THEN RAISE EXCEPTION 'EVENTO_CANCELADO'; END IF;
    IF e.status = 'finalizado' THEN RAISE EXCEPTION 'EVENTO_PASSADO'; END IF;
    -- Já terminou? (considera evento que passa da meia-noite)
    IF (e.data_evento + e.hora_fim + CASE WHEN e.hora_fim <= e.hora_inicio THEN INTERVAL '1 day' ELSE INTERVAL '0' END)
         < (NOW() AT TIME ZONE 'America/Sao_Paulo') THEN
        RAISE EXCEPTION 'EVENTO_PASSADO';
    END IF;
    IF c.status = 'removido' THEN RAISE EXCEPTION 'RESPOSTA_INVALIDA'; END IF;

    IF p_resposta = 'confirmado' THEN
        IF c.status = 'confirmado' THEN RETURN 'confirmado'; END IF;
        SELECT COUNT(*)::int INTO n FROM convites_escala WHERE evento_id = e.id AND status = 'confirmado';
        IF n >= e.vagas_totais THEN RAISE EXCEPTION 'VAGAS_ESGOTADAS'; END IF;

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
       SET status = p_resposta, respondido_em = NOW(), aviso = NULL
     WHERE id = c.id;
    RETURN p_resposta;
END;
$$;

-- ---------- 5. O QUE O RECREADOR VÊ ----------
-- Convites com tudo que ele precisa para decidir. Não mostra o nome do cliente final.
-- Contato no local só depois de confirmado.
CREATE OR REPLACE FUNCTION public.meus_convites()
RETURNS TABLE (
    convite_id UUID, status TEXT, aviso TEXT, respondido_em TIMESTAMPTZ,
    evento_id UUID, titulo TEXT, empresa_nome TEXT,
    data_evento DATE, hora_inicio TIME, hora_fim TIME, localizacao TEXT,
    valor_cache NUMERIC, talentos TEXT[], observacoes TEXT, pagamento_info TEXT,
    contato_local TEXT, evento_status TEXT, vagas_restantes INTEGER
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT c.id, c.status::text, c.aviso, c.respondido_em,
           e.id, e.titulo::text, COALESCE(p.empresa_nome, p.nome)::text,
           e.data_evento, e.hora_inicio, e.hora_fim, e.localizacao,
           e.valor_cache,
           CASE WHEN array_length(e.talentos_exigidos, 1) > 0 THEN e.talentos_exigidos ELSE ARRAY[e.perfil_exigido::text] END,
           e.observacoes, e.pagamento_info,
           CASE WHEN c.status = 'confirmado' THEN e.contato_local END,
           e.status::text, GREATEST(e.vagas_totais - e.vagas_confirmadas, 0)
      FROM convites_escala c
      JOIN eventos e ON e.id = c.evento_id
      LEFT JOIN perfis p ON p.id = e.proprietario_id
     WHERE c.profissional_id = public.meu_profissional_id()
     ORDER BY e.data_evento, e.hora_inicio
$$;

-- Ficha completa do próprio recreador (telefone e PIX deixam de ser lidos direto da tabela)
CREATE OR REPLACE FUNCTION public.meu_cadastro()
RETURNS TABLE (id UUID, nome TEXT, email TEXT, telefone TEXT, pix_chave TEXT,
               especialidades TEXT[], status TEXT, disponivel_rede BOOLEAN, tem_empresa BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT id, nome::text, email::text, telefone::text, pix_chave::text, especialidades,
           status::text, disponivel_rede, empresa_id IS NOT NULL
      FROM profissionais WHERE user_id = auth.uid()
$$;

-- ---------- 6. O QUE A EMPRESA VÊ ----------
-- Escala do evento: nome e talentos de todos os convidados; WhatsApp só de quem
-- confirmou (ou é da própria equipe). PIX e e-mail nunca.
DROP FUNCTION IF EXISTS public.escala_do_evento(UUID);
CREATE FUNCTION public.escala_do_evento(p_evento UUID)
RETURNS TABLE (convite_id UUID, status TEXT, respondido_em TIMESTAMPTZ, aviso TEXT,
               nome TEXT, especialidades TEXT[], telefone TEXT, da_minha_equipe BOOLEAN)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.evento_e_meu(p_evento) THEN RAISE EXCEPTION 'EVENTO_NAO_ENCONTRADO'; END IF;
    RETURN QUERY
    SELECT c.id, c.status::text, c.respondido_em, c.aviso,
           pr.nome::text, pr.especialidades,
           CASE WHEN c.status = 'confirmado' OR COALESCE(pr.empresa_id = auth.uid(), FALSE) THEN pr.telefone::text END,
           COALESCE(pr.empresa_id = auth.uid(), FALSE)
      FROM convites_escala c
      JOIN profissionais pr ON pr.id = c.profissional_id
     WHERE c.evento_id = p_evento
     ORDER BY CASE c.status WHEN 'confirmado' THEN 0 WHEN 'pendente' THEN 1 ELSE 2 END, pr.nome;
END;
$$;

-- Empresa tira alguém da escala (ex.: não vai mais / substituição). A vaga reabre.
CREATE OR REPLACE FUNCTION public.empresa_remover_convite(p_convite UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_evento UUID;
BEGIN
    SELECT evento_id INTO v_evento FROM convites_escala WHERE id = p_convite;
    IF v_evento IS NULL OR NOT public.evento_e_meu(v_evento) THEN RAISE EXCEPTION 'CONVITE_NAO_ENCONTRADO'; END IF;
    UPDATE convites_escala
       SET status = 'removido', respondido_em = NOW(), aviso = 'A empresa tirou você da escala deste evento.'
     WHERE id = p_convite;
END;
$$;

-- ---------- 7. PERMISSÕES ----------
-- Convites: a empresa só cria (status pendente) e lê; mudanças passam pelas funções acima.
-- O recreador só lê; responde pela função responder_convite.
DROP POLICY IF EXISTS convites_dono ON convites_escala;
DROP POLICY IF EXISTS convites_dono_ler ON convites_escala;
CREATE POLICY convites_dono_ler ON convites_escala FOR SELECT TO authenticated
  USING (public.evento_e_meu(evento_id));
DROP POLICY IF EXISTS convites_dono_criar ON convites_escala;
CREATE POLICY convites_dono_criar ON convites_escala FOR INSERT TO authenticated
  WITH CHECK (
    public.evento_e_meu(evento_id) AND status = 'pendente'
    -- só convida quem ela pode ver (rede aberta ou a própria equipe)
    AND EXISTS (SELECT 1 FROM profissionais pr WHERE pr.id = profissional_id
                 AND (pr.disponivel_rede IS TRUE OR pr.empresa_id = auth.uid()))
  );
DROP POLICY IF EXISTS convites_recreador_responde ON convites_escala;
REVOKE UPDATE, DELETE ON convites_escala FROM authenticated;

-- Eventos: o recreador lê pela função meus_convites (sem nome do cliente final)
DROP POLICY IF EXISTS eventos_convidado ON eventos;

-- Recreadores: as empresas veem só colunas não sensíveis direto na tabela.
REVOKE SELECT, UPDATE ON profissionais FROM authenticated;
GRANT SELECT (id, nome, especialidades, avaliacao, status, disponivel_rede, empresa_id, user_id, criado_em)
  ON profissionais TO authenticated;
-- O recreador atualiza o próprio cadastro, mas não a avaliação nem os vínculos.
GRANT UPDATE (nome, telefone, pix_chave, especialidades, status, disponivel_rede)
  ON profissionais TO authenticated;

-- Funções
REVOKE EXECUTE ON FUNCTION public.recontar_vagas(UUID), public.trg_convite_recontar(),
  public.trg_evento_antes_update(), public.trg_evento_depois_update(), public.trg_evento_antes_insert()
  FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.responder_convite(UUID, TEXT), public.meus_convites(),
  public.meu_cadastro(), public.escala_do_evento(UUID), public.empresa_remover_convite(UUID)
  FROM anon, public;
GRANT EXECUTE ON FUNCTION public.responder_convite(UUID, TEXT), public.meus_convites(),
  public.meu_cadastro(), public.escala_do_evento(UUID), public.empresa_remover_convite(UUID)
  TO authenticated;

-- ---------- 8. ACERTA A CONTAGEM DOS EVENTOS QUE JÁ EXISTEM ----------
DO $$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT id FROM eventos LOOP
        PERFORM public.recontar_vagas(r.id);
    END LOOP;
END $$;
