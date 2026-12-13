-- ========================================================
-- MARGENTA RECREAÇÃO - EQUIPES, PRIVACIDADE E PAGAMENTOS
-- Pré-requisito: 20261212_escala_real.sql
-- Rodar no SQL Editor do Supabase (é idempotente).
--
-- O que muda:
--  1. O recreador pode fazer parte da equipe de várias empresas (antes era só uma).
--     Quem já tem conta e abre o link de uma empresa entra na equipe dela.
--  2. Privado por padrão: o recreador só aparece para a rede se escolher.
--  3. Histórico de pagamentos: quem pagou, quanto e qual período.
--  4. Vencimento verificado todo dia às 00:05 (Brasília), além de na hora de criar evento.
--  5. O banco recusa evento novo com data que já passou.
-- ========================================================

-- ---------- 1. EQUIPES ----------
CREATE TABLE IF NOT EXISTS equipe_membros (
    empresa_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    profissional_id UUID NOT NULL REFERENCES profissionais(id) ON DELETE CASCADE,
    criado_em TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (empresa_id, profissional_id)
);
CREATE INDEX IF NOT EXISTS idx_equipe_profissional ON equipe_membros(profissional_id);

-- Quem já estava ligado a uma empresa continua na equipe dela
INSERT INTO equipe_membros (empresa_id, profissional_id)
SELECT empresa_id, id FROM profissionais WHERE empresa_id IS NOT NULL
ON CONFLICT DO NOTHING;

ALTER TABLE equipe_membros ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS equipe_empresa_le ON equipe_membros;
CREATE POLICY equipe_empresa_le ON equipe_membros FOR SELECT TO authenticated
  USING (empresa_id = auth.uid() OR profissional_id = public.meu_profissional_id());
REVOKE ALL ON equipe_membros FROM anon, authenticated;
GRANT SELECT ON equipe_membros TO authenticated;   -- entrar/sair só pelas funções

CREATE OR REPLACE FUNCTION public.na_minha_equipe(p_prof UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM equipe_membros WHERE empresa_id = auth.uid() AND profissional_id = p_prof)
$$;

-- A empresa pode convidar: quem está aberto na rede ou é da equipe dela
CREATE OR REPLACE FUNCTION public.posso_convidar(p_prof UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.sou_proprietario() AND EXISTS (
    SELECT 1 FROM profissionais pr
     WHERE pr.id = p_prof
       AND (pr.disponivel_rede IS TRUE OR public.na_minha_equipe(pr.id))
  )
$$;

DROP POLICY IF EXISTS prof_visiveis_empresa ON profissionais;
CREATE POLICY prof_visiveis_empresa ON profissionais FOR SELECT TO authenticated
  USING (public.sou_proprietario() AND (disponivel_rede IS TRUE OR public.na_minha_equipe(id)));

DROP POLICY IF EXISTS convites_dono_criar ON convites_escala;
CREATE POLICY convites_dono_criar ON convites_escala FOR INSERT TO authenticated
  WITH CHECK (public.evento_e_meu(evento_id) AND status = 'pendente' AND public.posso_convidar(profissional_id));

-- Escala: "sua equipe" passa a vir das equipes, e o PIX de quem confirmou aparece
-- (a empresa precisa dele para pagar o cachê)
DROP FUNCTION IF EXISTS public.escala_do_evento(UUID);
CREATE FUNCTION public.escala_do_evento(p_evento UUID)
RETURNS TABLE (convite_id UUID, status TEXT, respondido_em TIMESTAMPTZ, aviso TEXT,
               nome TEXT, especialidades TEXT[], telefone TEXT, da_minha_equipe BOOLEAN, pix_chave TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.evento_e_meu(p_evento) THEN RAISE EXCEPTION 'EVENTO_NAO_ENCONTRADO'; END IF;
    RETURN QUERY
    SELECT c.id, c.status::text, c.respondido_em, c.aviso,
           pr.nome::text, pr.especialidades,
           CASE WHEN c.status = 'confirmado' OR public.na_minha_equipe(pr.id) THEN pr.telefone::text END,
           public.na_minha_equipe(pr.id),
           CASE WHEN c.status = 'confirmado' THEN pr.pix_chave::text END
      FROM convites_escala c
      JOIN profissionais pr ON pr.id = c.profissional_id
     WHERE c.evento_id = p_evento
     ORDER BY CASE c.status WHEN 'confirmado' THEN 0 WHEN 'pendente' THEN 1 ELSE 2 END, pr.nome;
END;
$$;

-- Cadastro do recreador: tem_empresa = está em pelo menos uma equipe
CREATE OR REPLACE FUNCTION public.meu_cadastro()
RETURNS TABLE (id UUID, nome TEXT, email TEXT, telefone TEXT, pix_chave TEXT,
               especialidades TEXT[], status TEXT, disponivel_rede BOOLEAN, tem_empresa BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT p.id, p.nome::text, p.email::text, p.telefone::text, p.pix_chave::text, p.especialidades,
           p.status::text, p.disponivel_rede,
           EXISTS (SELECT 1 FROM equipe_membros m WHERE m.profissional_id = p.id)
      FROM profissionais p WHERE p.user_id = auth.uid()
$$;

-- Nome da empresa do link (para a tela de cadastro dizer quem está convidando)
CREATE OR REPLACE FUNCTION public.nome_empresa_convite(p_empresa UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(empresa_nome, nome)::text FROM perfis WHERE id = p_empresa AND tipo = 'proprietario'
$$;

-- Recreador com conta abre o link da empresa: entra na equipe dela
CREATE OR REPLACE FUNCTION public.entrar_na_equipe(p_empresa UUID)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_prof UUID := public.meu_profissional_id();
    v_nome TEXT := public.nome_empresa_convite(p_empresa);
BEGIN
    IF v_prof IS NULL THEN RAISE EXCEPTION 'SO_RECREADOR'; END IF;
    IF v_nome IS NULL THEN RAISE EXCEPTION 'EMPRESA_NAO_ENCONTRADA'; END IF;
    INSERT INTO equipe_membros (empresa_id, profissional_id) VALUES (p_empresa, v_prof)
    ON CONFLICT DO NOTHING;
    UPDATE profissionais SET empresa_id = p_empresa WHERE id = v_prof AND empresa_id IS NULL;
    RETURN v_nome;
END;
$$;

-- Recreador sai da equipe de uma empresa
CREATE OR REPLACE FUNCTION public.sair_da_equipe(p_empresa UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_prof UUID := public.meu_profissional_id();
BEGIN
    DELETE FROM equipe_membros WHERE empresa_id = p_empresa AND profissional_id = v_prof;
    UPDATE profissionais
       SET empresa_id = (SELECT empresa_id FROM equipe_membros WHERE profissional_id = v_prof ORDER BY criado_em LIMIT 1)
     WHERE id = v_prof AND empresa_id = p_empresa;
END;
$$;

-- Empresas de que o recreador faz parte
CREATE OR REPLACE FUNCTION public.minhas_equipes()
RETURNS TABLE (empresa_id UUID, empresa_nome TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.empresa_id, COALESCE(p.empresa_nome, p.nome)::text
    FROM equipe_membros m JOIN perfis p ON p.id = m.empresa_id
   WHERE m.profissional_id = public.meu_profissional_id()
   ORDER BY 2
$$;

-- Equipe da empresa (nome, talentos e WhatsApp de quem é da equipe)
CREATE OR REPLACE FUNCTION public.minha_equipe()
RETURNS TABLE (profissional_id UUID, nome TEXT, especialidades TEXT[], telefone TEXT, status TEXT, tem_login BOOLEAN)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.sou_proprietario() THEN RAISE EXCEPTION 'Apenas empresas'; END IF;
    RETURN QUERY
    SELECT pr.id, pr.nome::text, pr.especialidades, pr.telefone::text, pr.status::text, pr.user_id IS NOT NULL
      FROM equipe_membros m JOIN profissionais pr ON pr.id = m.profissional_id
     WHERE m.empresa_id = auth.uid()
     ORDER BY pr.nome;
END;
$$;

-- ---------- 2. PRIVADO POR PADRÃO ----------
ALTER TABLE profissionais ALTER COLUMN disponivel_rede SET DEFAULT FALSE;

-- Cadastro novo: privado se não escolher; quem vem pelo link entra na equipe da empresa
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    meta JSONB := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
    v_tipo TEXT := meta->>'tipo';
    v_nome TEXT := COALESCE(NULLIF(meta->>'nome', ''), split_part(NEW.email, '@', 1));
    v_empresa UUID;
    v_prof UUID;
BEGIN
    -- (antes, conta sem tipo dava erro: NULL NOT IN (...) não é verdadeiro)
    IF v_tipo IS NULL OR v_tipo NOT IN ('proprietario', 'recreador') THEN
        RETURN NEW; -- conta sem tipo (ex.: criada pelo painel): ignora
    END IF;

    INSERT INTO perfis (id, tipo, nome, empresa_nome)
    VALUES (NEW.id, v_tipo, v_nome, NULLIF(meta->>'empresa_nome', ''))
    ON CONFLICT (id) DO NOTHING;

    IF v_tipo = 'recreador' THEN
        -- empresa_id só é aceito se for de fato um proprietário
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
        -- Recreador que já existia (cadastrado pela empresa) passa a ter login
        -- Ficha antiga sem login com o mesmo e-mail: a pessoa assume a ficha com os dados que ela digitou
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
$$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM anon, authenticated, public;

-- ---------- 3. HISTÓRICO DE PAGAMENTOS ----------
CREATE TABLE IF NOT EXISTS pagamentos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    valor NUMERIC(10,2) NOT NULL,
    meses INTEGER NOT NULL,
    periodo_inicio DATE NOT NULL,     -- primeiro dia coberto
    periodo_fim DATE NOT NULL,        -- novo vencimento
    forma VARCHAR(20) NOT NULL DEFAULT 'pix_manual',
    observacao TEXT,
    registrado_por UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    criado_em TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_pagamentos_empresa ON pagamentos(empresa_id, criado_em DESC);

ALTER TABLE pagamentos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pagamentos_leitura ON pagamentos;
CREATE POLICY pagamentos_leitura ON pagamentos FOR SELECT TO authenticated
  USING (empresa_id = auth.uid() OR public.sou_admin());
REVOKE ALL ON pagamentos FROM anon, authenticated;
GRANT SELECT ON pagamentos TO authenticated;   -- registrar só pelo admin_liberar

-- Liberar agora também registra o pagamento (valor = mensalidade x meses, se não informado)
DROP FUNCTION IF EXISTS public.admin_liberar(UUID, INTEGER);
DROP FUNCTION IF EXISTS public.admin_liberar(UUID, INTEGER, NUMERIC, TEXT);
CREATE FUNCTION public.admin_liberar(p_empresa UUID, p_meses INTEGER DEFAULT 1,
                                     p_valor NUMERIC DEFAULT NULL, p_observacao TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    a assinaturas%ROWTYPE;
    v_inicio DATE;
    v_fim DATE;
BEGIN
    IF NOT public.sou_admin() THEN RAISE EXCEPTION 'Acesso restrito'; END IF;
    IF p_meses < 1 OR p_meses > 12 THEN RAISE EXCEPTION 'Meses entre 1 e 12'; END IF;
    SELECT * INTO a FROM assinaturas WHERE empresa_id = p_empresa FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Empresa sem assinatura'; END IF;

    v_inicio := GREATEST(COALESCE(a.proximo_vencimento, public.hoje_br()), public.hoje_br());
    v_fim := (v_inicio + make_interval(months => p_meses))::date;

    UPDATE assinaturas
       SET status = 'ativa', proximo_vencimento = v_fim, atrasada_desde = NULL,
           pagamento_informado_em = NULL, atualizado_em = NOW()
     WHERE empresa_id = p_empresa;

    INSERT INTO pagamentos (empresa_id, valor, meses, periodo_inicio, periodo_fim, observacao, registrado_por)
    VALUES (p_empresa, COALESCE(p_valor, a.valor * p_meses), p_meses, v_inicio, v_fim, p_observacao, auth.uid());
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_liberar(UUID, INTEGER, NUMERIC, TEXT) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.admin_liberar(UUID, INTEGER, NUMERIC, TEXT) TO authenticated;

-- ---------- 4. VENCIMENTO DIÁRIO ----------
-- Já vence na hora em que a empresa tenta criar evento; aqui também roda todo dia
-- (00:05 em Brasília = 03:05 UTC), para o painel e a futura vitrine ficarem certos.
DO $$
BEGIN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
    PERFORM cron.unschedule('margenta_vencer_assinaturas')
      WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'margenta_vencer_assinaturas');
    PERFORM cron.schedule('margenta_vencer_assinaturas', '5 3 * * *', 'SELECT public.vencer_assinaturas()');
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'pg_cron indisponível (%); o vencimento segue rodando ao criar evento e ao abrir os painéis.', SQLERRM;
END $$;

-- ---------- 5. EVENTO NOVO NÃO PODE TER DATA PASSADA ----------
CREATE OR REPLACE FUNCTION public.trg_evento_antes_insert()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    NEW.vagas_confirmadas := 0;
    NEW.status := 'aberto';
    IF NEW.vagas_totais IS NULL OR NEW.vagas_totais < 1 THEN
        RAISE EXCEPTION 'VAGAS_INVALIDAS' USING HINT = 'O evento precisa de pelo menos 1 vaga.';
    END IF;
    IF NEW.data_evento < public.hoje_br() THEN
        RAISE EXCEPTION 'DATA_PASSADA' USING HINT = 'A data do evento já passou.';
    END IF;
    RETURN NEW;
END;
$$;

-- ---------- 6. QUEM CHEGA DEPOIS TAMBÉM É CONVIDADO ----------
-- Recreador que se cadastra, entra numa equipe, abre o perfil para a rede, volta da pausa
-- ou ganha um talento novo recebe os convites dos eventos abertos que combinam com ele.
CREATE OR REPLACE FUNCTION public.convidar_para_eventos_abertos(p_prof UUID)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n INTEGER;
BEGIN
    INSERT INTO convites_escala (evento_id, profissional_id, status)
    SELECT e.id, pr.id, 'pendente'
      FROM profissionais pr
      JOIN eventos e
        ON e.status IN ('aberto', 'preenchido')   -- preenchido também: se a vaga reabrir, a pessoa já está convidada
       AND (e.data_evento + e.hora_fim + CASE WHEN e.hora_fim <= e.hora_inicio THEN INTERVAL '1 day' ELSE INTERVAL '0' END)
           > (NOW() AT TIME ZONE 'America/Sao_Paulo')
       AND (CASE WHEN cardinality(e.talentos_exigidos) > 0 THEN e.talentos_exigidos
                 ELSE ARRAY[e.perfil_exigido::text] END) && pr.especialidades
       AND (pr.disponivel_rede IS TRUE
            OR EXISTS (SELECT 1 FROM equipe_membros m
                        WHERE m.empresa_id = e.proprietario_id AND m.profissional_id = pr.id))
     WHERE pr.id = p_prof AND pr.user_id IS NOT NULL AND pr.status = 'ativo'
    ON CONFLICT (evento_id, profissional_id) DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_prof_convidar()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    PERFORM public.convidar_para_eventos_abertos(NEW.id);
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_equipe_convidar()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    PERFORM public.convidar_para_eventos_abertos(NEW.profissional_id);
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prof_convidar ON profissionais;
CREATE TRIGGER prof_convidar
    AFTER INSERT OR UPDATE OF especialidades, disponivel_rede, status, user_id ON profissionais
    FOR EACH ROW EXECUTE FUNCTION public.trg_prof_convidar();
DROP TRIGGER IF EXISTS equipe_convidar ON equipe_membros;
CREATE TRIGGER equipe_convidar
    AFTER INSERT ON equipe_membros
    FOR EACH ROW EXECUTE FUNCTION public.trg_equipe_convidar();

-- Empresa desfaz uma remoção (ou chama de novo quem desistiu): volta a pendente
CREATE OR REPLACE FUNCTION public.empresa_reconvidar(p_convite UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_evento UUID;
BEGIN
    SELECT evento_id INTO v_evento FROM convites_escala WHERE id = p_convite;
    IF v_evento IS NULL OR NOT public.evento_e_meu(v_evento) THEN RAISE EXCEPTION 'CONVITE_NAO_ENCONTRADO'; END IF;
    UPDATE convites_escala
       SET status = 'pendente', respondido_em = NULL, aviso = 'A empresa chamou você de novo para este evento.'
     WHERE id = p_convite AND status IN ('removido', 'desistiu', 'recusado')
       AND EXISTS (SELECT 1 FROM eventos WHERE id = v_evento AND status <> 'cancelado');
END;
$$;
REVOKE EXECUTE ON FUNCTION public.empresa_reconvidar(UUID) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.empresa_reconvidar(UUID) TO authenticated;

-- ---------- 7. AJUSTES DE PRIVACIDADE ----------
-- Empresas não cadastram mais fichas de recreador por conta própria (a pessoa se cadastra
-- pelo link). Evita "prender" o e-mail de alguém numa ficha criada por terceiros.
DROP POLICY IF EXISTS prof_cadastro_empresa ON profissionais;
REVOKE INSERT ON profissionais FROM authenticated;
-- Com quem o recreador trabalha não é da conta das outras empresas
REVOKE SELECT (empresa_id) ON profissionais FROM authenticated;
-- Evento não é apagado (apagar sumiria com o aviso e o histórico do recreador); a empresa cancela.
REVOKE DELETE ON eventos FROM authenticated;

-- ---------- PERMISSÕES DAS FUNÇÕES ----------
REVOKE EXECUTE ON FUNCTION public.convidar_para_eventos_abertos(UUID), public.trg_prof_convidar(), public.trg_equipe_convidar()
  FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.escala_do_evento(UUID) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.escala_do_evento(UUID) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.na_minha_equipe(UUID), public.posso_convidar(UUID),
  public.entrar_na_equipe(UUID), public.sair_da_equipe(UUID), public.minhas_equipes(), public.minha_equipe(),
  public.nome_empresa_convite(UUID)
  FROM anon, public;
GRANT EXECUTE ON FUNCTION public.na_minha_equipe(UUID), public.posso_convidar(UUID),
  public.entrar_na_equipe(UUID), public.sair_da_equipe(UUID), public.minhas_equipes(), public.minha_equipe()
  TO authenticated;
-- A tela de cadastro (sem login) mostra o nome da empresa que convidou
GRANT EXECUTE ON FUNCTION public.nome_empresa_convite(UUID) TO anon, authenticated;

-- ---------- 8. AVISOS NO CELULAR (PUSH) ----------
-- Cada aparelho em que o recreador ativou os avisos. O envio é feito pelo servidor
-- do site (rota /api/push), que lê esta tabela com a chave de serviço.
CREATE TABLE IF NOT EXISTS push_inscricoes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    criado_em TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_push_user ON push_inscricoes(user_id);

-- Só endereços dos serviços de push de verdade (o servidor do site faz POST para eles)
ALTER TABLE push_inscricoes DROP CONSTRAINT IF EXISTS push_endpoint_valido;
ALTER TABLE push_inscricoes ADD CONSTRAINT push_endpoint_valido CHECK (
  endpoint ~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|web\.push\.apple\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com|[a-z0-9.-]+\.push\.apple\.com)/'
);

ALTER TABLE push_inscricoes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS push_propria ON push_inscricoes;
CREATE POLICY push_propria ON push_inscricoes FOR SELECT TO authenticated
  USING (user_id = auth.uid());
DROP POLICY IF EXISTS push_propria_apaga ON push_inscricoes;
CREATE POLICY push_propria_apaga ON push_inscricoes FOR DELETE TO authenticated
  USING (user_id = auth.uid());
REVOKE ALL ON push_inscricoes FROM anon, authenticated;
GRANT SELECT, DELETE ON push_inscricoes TO authenticated;   -- gravar só pela função abaixo

-- Guarda este aparelho para a conta logada. Celular compartilhado: o aparelho passa
-- para quem entrou por último (quem saiu deixa de receber). Máximo 5 aparelhos por conta.
CREATE OR REPLACE FUNCTION public.registrar_push(p_endpoint TEXT, p_p256dh TEXT, p_auth TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'SEM_LOGIN'; END IF;
    INSERT INTO push_inscricoes (user_id, endpoint, p256dh, auth)
    VALUES (auth.uid(), p_endpoint, p_p256dh, p_auth)
    ON CONFLICT (endpoint) DO UPDATE
       SET user_id = auth.uid(), p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, criado_em = NOW();
    DELETE FROM push_inscricoes
     WHERE user_id = auth.uid()
       AND id NOT IN (SELECT id FROM push_inscricoes WHERE user_id = auth.uid() ORDER BY criado_em DESC LIMIT 5);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.registrar_push(TEXT, TEXT, TEXT) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.registrar_push(TEXT, TEXT, TEXT) TO authenticated;
