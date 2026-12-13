-- ========================================================
-- MARGENTA RECREAÇÃO - HISTÓRICO, FAVORITOS, NOTA PRIVADA E CONVITE EXCLUSIVO
-- Pré-requisito: 20261216_escolher_vaga.sql. Idempotente.
--
-- O que muda:
--  1. Empresa ganha "Já trabalharam comigo": todo recreador que confirmou um evento dela
--     (nº de eventos, último evento), com convite direto para um evento aberto.
--  2. Favoritos e NOTA INTERNA por recreador. A nota é da empresa: o recreador nunca lê
--     (tabela sem nenhuma política para ele e nenhuma função devolve a nota a ele).
--  3. Recreador ganha "Empresas onde trabalhei".
--  4. Convite exclusivo: o evento pode ser oferecido só aos favoritos por algumas horas;
--     depois abre para o resto (rede e equipe), sozinho (pg_cron) ou na hora, pela empresa.
--  Privacidade mantida: só se convida quem está na equipe da empresa ou aberto na rede.
-- ========================================================

-- ---------- 1. FAVORITOS E NOTA (privado da empresa) ----------
CREATE TABLE IF NOT EXISTS empresa_recreador_notas (
    empresa_id      UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    profissional_id UUID NOT NULL REFERENCES profissionais(id) ON DELETE CASCADE,
    favorito        BOOLEAN NOT NULL DEFAULT FALSE,
    nota            TEXT CHECK (nota IS NULL OR length(nota) <= 1000),
    atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (empresa_id, profissional_id)
);
CREATE INDEX IF NOT EXISTS idx_notas_profissional ON empresa_recreador_notas(profissional_id);

ALTER TABLE empresa_recreador_notas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS notas_so_da_empresa ON empresa_recreador_notas;
CREATE POLICY notas_so_da_empresa ON empresa_recreador_notas FOR SELECT TO authenticated
  USING (empresa_id = auth.uid());                       -- recreador nunca casa com isso
REVOKE ALL ON empresa_recreador_notas FROM anon, authenticated;
GRANT SELECT ON empresa_recreador_notas TO authenticated;   -- escrita só pelas funções abaixo

-- ---------- 2. ESTRUTURA DO CONVITE EXCLUSIVO ----------
ALTER TABLE eventos ADD COLUMN IF NOT EXISTS abrir_rede_em TIMESTAMPTZ;   -- fim da janela só-favoritos
ALTER TABLE eventos ADD COLUMN IF NOT EXISTS rede_aberta_em TIMESTAMPTZ;  -- quando abriu para o resto

CREATE OR REPLACE FUNCTION public.eh_favorito(p_empresa UUID, p_prof UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM empresa_recreador_notas
                    WHERE empresa_id = p_empresa AND profissional_id = p_prof AND favorito)
$$;

-- Evento ainda na janela exclusiva dos favoritos?
CREATE OR REPLACE FUNCTION public.rede_fechada(p_evento UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT COALESCE((SELECT abrir_rede_em IS NOT NULL AND rede_aberta_em IS NULL AND NOW() < abrir_rede_em
                       FROM eventos WHERE id = p_evento), FALSE)
$$;

-- Esta pessoa já confirmou algum evento (não cancelado) desta empresa?
CREATE OR REPLACE FUNCTION public.ja_trabalhou_com(p_empresa UUID, p_prof UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM convites_escala c JOIN eventos e ON e.id = c.evento_id
                    WHERE e.proprietario_id = p_empresa AND c.profissional_id = p_prof
                      AND c.status = 'confirmado' AND e.status <> 'cancelado')
$$;

-- ---------- 3. CONVITES EM MASSA RESPEITAM A JANELA ----------
-- Mesma lógica de antes (rede ou equipe, talento do evento), com um filtro novo:
-- durante a janela, só favoritos da empresa.
DROP FUNCTION IF EXISTS public.convidar_evento(UUID);
CREATE OR REPLACE FUNCTION public.convidar_evento(p_evento UUID, p_favoritos_horas INTEGER DEFAULT NULL)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    e eventos%ROWTYPE;
    n INTEGER;
    v_abre TIMESTAMPTZ;
BEGIN
    IF NOT public.evento_e_meu(p_evento) THEN RAISE EXCEPTION 'EVENTO_NAO_ENCONTRADO'; END IF;
    SELECT * INTO e FROM eventos WHERE id = p_evento FOR UPDATE;
    IF e.status = 'cancelado' THEN RETURN 0; END IF;

    -- Janela exclusiva só pode ser pedida na criação (ninguém convidado ainda)
    IF p_favoritos_horas IS NOT NULL AND e.abrir_rede_em IS NULL
       AND NOT EXISTS (SELECT 1 FROM convites_escala WHERE evento_id = e.id) THEN
        IF p_favoritos_horas NOT BETWEEN 1 AND 168 THEN RAISE EXCEPTION 'JANELA_INVALIDA'; END IF;
        -- nunca deixa a janela passar de 12h antes do evento
        v_abre := LEAST(NOW() + make_interval(hours => p_favoritos_horas),
                        ((e.data_evento + e.hora_inicio) AT TIME ZONE 'America/Sao_Paulo') - INTERVAL '12 hours');
        IF v_abre > NOW() AND EXISTS (SELECT 1 FROM empresa_recreador_notas WHERE empresa_id = e.proprietario_id AND favorito) THEN
            UPDATE eventos SET abrir_rede_em = v_abre WHERE id = e.id;
            e.abrir_rede_em := v_abre;
        END IF;
    END IF;

    INSERT INTO convites_escala (evento_id, profissional_id, status, talento)
    SELECT e.id, pr.id, 'pendente', public.escolher_vaga(e.id, pr.especialidades, NULL, FALSE)
      FROM profissionais pr
     WHERE pr.status = 'ativo' AND pr.user_id IS NOT NULL
       AND EXISTS (SELECT 1 FROM evento_vagas v WHERE v.evento_id = e.id AND v.talento = ANY(pr.especialidades))
       AND (pr.disponivel_rede IS TRUE
            OR EXISTS (SELECT 1 FROM equipe_membros m WHERE m.empresa_id = e.proprietario_id AND m.profissional_id = pr.id))
       AND (NOT public.rede_fechada(e.id) OR public.eh_favorito(e.proprietario_id, pr.id))
    ON CONFLICT (evento_id, profissional_id) DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
END;
$$;

-- Quem chega depois (cadastro novo, entrou na equipe...) também respeita a janela
CREATE OR REPLACE FUNCTION public.convidar_para_eventos_abertos(p_prof UUID)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n INTEGER;
BEGIN
    INSERT INTO convites_escala (evento_id, profissional_id, status, talento)
    SELECT e.id, pr.id, 'pendente', public.escolher_vaga(e.id, pr.especialidades, NULL, FALSE)
      FROM profissionais pr
      JOIN eventos e
        ON e.status IN ('aberto', 'preenchido')
       AND (e.data_evento + e.hora_fim + CASE WHEN e.hora_fim <= e.hora_inicio THEN INTERVAL '1 day' ELSE INTERVAL '0' END)
           > (NOW() AT TIME ZONE 'America/Sao_Paulo')
       AND EXISTS (SELECT 1 FROM evento_vagas v WHERE v.evento_id = e.id AND v.talento = ANY(pr.especialidades))
       AND (pr.disponivel_rede IS TRUE
            OR EXISTS (SELECT 1 FROM equipe_membros m
                        WHERE m.empresa_id = e.proprietario_id AND m.profissional_id = pr.id))
       AND (NOT public.rede_fechada(e.id) OR public.eh_favorito(e.proprietario_id, pr.id))
     WHERE pr.id = p_prof AND pr.user_id IS NOT NULL AND pr.status = 'ativo'
    ON CONFLICT (evento_id, profissional_id) DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
END;
$$;

-- Abre o evento para o resto (rede e equipe) agora. Devolve quantos convites novos saíram.
CREATE OR REPLACE FUNCTION public.abrir_rede_evento(p_evento UUID)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n INTEGER;
BEGIN
    IF NOT public.evento_e_meu(p_evento) THEN RAISE EXCEPTION 'EVENTO_NAO_ENCONTRADO'; END IF;
    UPDATE eventos SET rede_aberta_em = NOW() WHERE id = p_evento AND abrir_rede_em IS NOT NULL AND rede_aberta_em IS NULL;
    RETURN public.convidar_evento(p_evento);
END;
$$;

-- Roda sozinho: abre os eventos cuja janela de favoritos acabou
CREATE OR REPLACE FUNCTION public.abrir_redes_vencidas()
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r RECORD; total INTEGER := 0;
BEGIN
    FOR r IN SELECT id, proprietario_id FROM eventos
              WHERE abrir_rede_em IS NOT NULL AND rede_aberta_em IS NULL AND abrir_rede_em <= NOW() AND status <> 'cancelado' LOOP
        UPDATE eventos SET rede_aberta_em = NOW() WHERE id = r.id;
        INSERT INTO convites_escala (evento_id, profissional_id, status, talento)
        SELECT e.id, pr.id, 'pendente', public.escolher_vaga(e.id, pr.especialidades, NULL, FALSE)
          FROM eventos e, profissionais pr
         WHERE e.id = r.id AND pr.status = 'ativo' AND pr.user_id IS NOT NULL
           AND EXISTS (SELECT 1 FROM evento_vagas v WHERE v.evento_id = e.id AND v.talento = ANY(pr.especialidades))
           AND (pr.disponivel_rede IS TRUE
                OR EXISTS (SELECT 1 FROM equipe_membros m WHERE m.empresa_id = e.proprietario_id AND m.profissional_id = pr.id))
        ON CONFLICT (evento_id, profissional_id) DO NOTHING;
        total := total + 1;
    END LOOP;
    RETURN total;
END;
$$;

DO $$
BEGIN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
    PERFORM cron.unschedule('margenta_abrir_redes') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'margenta_abrir_redes');
    PERFORM cron.schedule('margenta_abrir_redes', '*/10 * * * *', 'SELECT public.abrir_redes_vencidas()');
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'pg_cron indisponível (%); a empresa abre o evento para a rede pelo painel.', SQLERRM;
END $$;

-- ---------- 4. HISTÓRICO DA EMPRESA ----------
CREATE OR REPLACE FUNCTION public.meu_historico_recreadores()
RETURNS TABLE (profissional_id UUID, nome TEXT, especialidades TEXT[], telefone TEXT,
               eventos INTEGER, ultimo_evento DATE, ultimo_titulo TEXT,
               favorito BOOLEAN, nota TEXT, da_minha_equipe BOOLEAN, convidavel BOOLEAN)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.sou_proprietario() THEN RAISE EXCEPTION 'Apenas empresas'; END IF;
    RETURN QUERY
    SELECT pr.id, pr.nome::text, pr.especialidades,
           -- contato só de quem segue na equipe ou tem evento marcado com a empresa
           CASE WHEN public.na_minha_equipe(pr.id) OR h.proximo THEN pr.telefone::text END,
           h.qtd, h.ultimo, h.titulo,
           COALESCE(n.favorito, FALSE), n.nota,
           public.na_minha_equipe(pr.id),
           (pr.status = 'ativo' AND pr.user_id IS NOT NULL
            AND (pr.disponivel_rede IS TRUE OR public.na_minha_equipe(pr.id)))
      FROM (
        SELECT c.profissional_id AS pid,
               COUNT(*)::int AS qtd,
               MAX(e.data_evento) AS ultimo,
               (ARRAY_AGG(e.titulo::text ORDER BY e.data_evento DESC, e.hora_inicio DESC))[1] AS titulo,
               BOOL_OR(e.data_evento >= public.hoje_br()) AS proximo
          FROM convites_escala c JOIN eventos e ON e.id = c.evento_id
         WHERE e.proprietario_id = auth.uid() AND c.status = 'confirmado' AND e.status <> 'cancelado'
         GROUP BY c.profissional_id
      ) h
      JOIN profissionais pr ON pr.id = h.pid
      LEFT JOIN empresa_recreador_notas n ON n.empresa_id = auth.uid() AND n.profissional_id = pr.id
     ORDER BY COALESCE(n.favorito, FALSE) DESC, h.ultimo DESC, pr.nome;
END;
$$;

CREATE OR REPLACE FUNCTION public.definir_favorito(p_prof UUID, p_favorito BOOLEAN)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.sou_proprietario() THEN RAISE EXCEPTION 'Apenas empresas'; END IF;
    IF NOT (public.ja_trabalhou_com(auth.uid(), p_prof) OR public.na_minha_equipe(p_prof)) THEN
        RAISE EXCEPTION 'RECREADOR_NAO_ENCONTRADO';
    END IF;
    INSERT INTO empresa_recreador_notas (empresa_id, profissional_id, favorito)
    VALUES (auth.uid(), p_prof, COALESCE(p_favorito, FALSE))
    ON CONFLICT (empresa_id, profissional_id) DO UPDATE SET favorito = COALESCE(p_favorito, FALSE), atualizado_em = NOW();
END;
$$;

CREATE OR REPLACE FUNCTION public.salvar_nota_recreador(p_prof UUID, p_nota TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_nota TEXT := NULLIF(trim(COALESCE(p_nota, '')), '');
BEGIN
    IF NOT public.sou_proprietario() THEN RAISE EXCEPTION 'Apenas empresas'; END IF;
    IF NOT (public.ja_trabalhou_com(auth.uid(), p_prof) OR public.na_minha_equipe(p_prof)) THEN
        RAISE EXCEPTION 'RECREADOR_NAO_ENCONTRADO';
    END IF;
    IF length(COALESCE(v_nota, '')) > 1000 THEN RAISE EXCEPTION 'NOTA_GRANDE'; END IF;
    INSERT INTO empresa_recreador_notas (empresa_id, profissional_id, nota)
    VALUES (auth.uid(), p_prof, v_nota)
    ON CONFLICT (empresa_id, profissional_id) DO UPDATE SET nota = v_nota, atualizado_em = NOW();
END;
$$;

-- Convite direto a um recreador do histórico para um evento aberto.
-- Devolve 'convidado' (novo ou chamado de novo) ou 'ja_convidado'.
CREATE OR REPLACE FUNCTION public.convidar_recreador(p_evento UUID, p_prof UUID)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    e eventos%ROWTYPE;
    pr profissionais%ROWTYPE;
    c convites_escala%ROWTYPE;
    v_tal TEXT;
BEGIN
    IF NOT public.evento_e_meu(p_evento) THEN RAISE EXCEPTION 'EVENTO_NAO_ENCONTRADO'; END IF;
    SELECT * INTO e FROM eventos WHERE id = p_evento FOR UPDATE;
    IF e.status IN ('cancelado', 'finalizado')
       OR (e.data_evento + e.hora_fim + CASE WHEN e.hora_fim <= e.hora_inicio THEN INTERVAL '1 day' ELSE INTERVAL '0' END)
          < (NOW() AT TIME ZONE 'America/Sao_Paulo') THEN
        RAISE EXCEPTION 'EVENTO_PASSADO';
    END IF;
    SELECT * INTO pr FROM profissionais WHERE id = p_prof;
    IF NOT FOUND OR NOT (public.ja_trabalhou_com(auth.uid(), p_prof) OR public.na_minha_equipe(p_prof)) THEN
        RAISE EXCEPTION 'RECREADOR_NAO_ENCONTRADO';
    END IF;
    -- respeita a privacidade: quem saiu da equipe e fechou a rede não recebe convite
    IF pr.status <> 'ativo' OR pr.user_id IS NULL
       OR NOT (pr.disponivel_rede IS TRUE OR public.na_minha_equipe(p_prof)) THEN
        RAISE EXCEPTION 'RECREADOR_INDISPONIVEL';
    END IF;
    v_tal := public.escolher_vaga(e.id, pr.especialidades, NULL, FALSE);
    IF v_tal IS NULL THEN RAISE EXCEPTION 'SEM_TALENTO_DA_VAGA'; END IF;

    SELECT * INTO c FROM convites_escala WHERE evento_id = e.id AND profissional_id = p_prof;
    IF NOT FOUND THEN
        INSERT INTO convites_escala (evento_id, profissional_id, status, talento) VALUES (e.id, p_prof, 'pendente', v_tal);
        RETURN 'convidado';
    ELSIF c.status IN ('removido', 'desistiu', 'recusado') THEN
        UPDATE convites_escala
           SET status = 'pendente', respondido_em = NULL, talento = v_tal,
               aviso = 'A empresa chamou você de novo para este evento.'
         WHERE id = c.id;
        RETURN 'convidado';
    END IF;
    RETURN 'ja_convidado';
END;
$$;

-- ---------- 5. EMPRESAS ONDE O RECREADOR TRABALHOU ----------
-- Nunca junta a nota nem o favorito: esses dados são só da empresa.
CREATE OR REPLACE FUNCTION public.empresas_onde_trabalhei()
RETURNS TABLE (empresa_id UUID, empresa_nome TEXT, eventos INTEGER, ultimo_evento DATE, na_equipe BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT e.proprietario_id, COALESCE(p.empresa_nome, p.nome)::text,
           COUNT(*)::int, MAX(e.data_evento),
           EXISTS (SELECT 1 FROM equipe_membros m WHERE m.empresa_id = e.proprietario_id AND m.profissional_id = c.profissional_id)
      FROM convites_escala c
      JOIN eventos e ON e.id = c.evento_id
      LEFT JOIN perfis p ON p.id = e.proprietario_id
     WHERE c.profissional_id = public.meu_profissional_id() AND c.status = 'confirmado' AND e.status <> 'cancelado'
     GROUP BY e.proprietario_id, COALESCE(p.empresa_nome, p.nome), c.profissional_id
     ORDER BY MAX(e.data_evento) DESC
$$;

-- ---------- 6. PERMISSÕES ----------
REVOKE EXECUTE ON FUNCTION public.eh_favorito(UUID, UUID), public.rede_fechada(UUID), public.ja_trabalhou_com(UUID, UUID),
  public.abrir_redes_vencidas(), public.convidar_para_eventos_abertos(UUID)
  FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.convidar_evento(UUID, INTEGER), public.abrir_rede_evento(UUID),
  public.meu_historico_recreadores(), public.definir_favorito(UUID, BOOLEAN),
  public.salvar_nota_recreador(UUID, TEXT), public.convidar_recreador(UUID, UUID),
  public.empresas_onde_trabalhei()
  FROM anon, public;
GRANT EXECUTE ON FUNCTION public.convidar_evento(UUID, INTEGER), public.abrir_rede_evento(UUID),
  public.meu_historico_recreadores(), public.definir_favorito(UUID, BOOLEAN),
  public.salvar_nota_recreador(UUID, TEXT), public.convidar_recreador(UUID, UUID),
  public.empresas_onde_trabalhei()
  TO authenticated;

NOTIFY pgrst, 'reload schema';
