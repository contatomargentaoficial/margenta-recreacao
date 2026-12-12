-- ========================================================
-- MARGENTA RECREAÇÃO - ASSINATURA DA EMPRESA (plano único R$ 150/mês)
-- Pré-requisito: 20261212_auth.sql e 20261212_rls.sql
-- Rodar no SQL Editor do Supabase (é idempotente).
--
-- Fase 1 (agora): PIX direto na chave da Margenta. A empresa avisa "já paguei"
-- e um administrador libera ou bloqueia no painel /admin.
-- Fase 2 (com CNPJ): Mercado Pago confirma o pagamento sozinho e preenche
-- provedor / provedor_assinatura_id. As regras abaixo continuam as mesmas.
--
-- Status:
--   'teste'     = conta nova: pode criar 1 evento grátis.
--   'ativa'     = pago até proximo_vencimento: eventos ilimitados.
--   'atrasada'  = passou do vencimento sem pagar: bloqueia novos eventos.
--                 atrasada_desde guarda o dia (a vitrine esconde após 5 dias).
--   'cancelada' = encerrada pelo administrador.
-- ========================================================

-- ---------- ADMINISTRADORES DA MARGENTA ----------
CREATE TABLE IF NOT EXISTS admins (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    criado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
ALTER TABLE admins ENABLE ROW LEVEL SECURITY; -- sem políticas: ninguém lê nem escreve pela API

CREATE OR REPLACE FUNCTION public.sou_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM admins WHERE user_id = auth.uid())
$$;

-- ---------- ASSINATURAS ----------
CREATE TABLE IF NOT EXISTS assinaturas (
    empresa_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL DEFAULT 'teste'
        CHECK (status IN ('teste', 'ativa', 'atrasada', 'cancelada')),
    valor NUMERIC(10,2) NOT NULL DEFAULT 150.00,
    eventos_criados INTEGER NOT NULL DEFAULT 0,   -- conta mesmo eventos apagados (o teste não "reseta")
    proximo_vencimento DATE,
    atrasada_desde DATE,
    pagamento_informado_em TIMESTAMP WITH TIME ZONE, -- empresa clicou "já paguei" e aguarda conferência
    provedor VARCHAR(20) NOT NULL DEFAULT 'pix_manual', -- futuro: 'mercadopago'
    provedor_assinatura_id VARCHAR(64),
    criado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    atualizado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Empresa lê só a própria; admin lê todas. Ninguém escreve direto: só pelas funções abaixo.
ALTER TABLE assinaturas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS assinatura_propria ON assinaturas;
CREATE POLICY assinatura_propria ON assinaturas FOR SELECT TO authenticated
  USING (empresa_id = auth.uid() OR public.sou_admin());

-- Empresas que já existem entram em 'teste', já contando os eventos que criaram.
INSERT INTO assinaturas (empresa_id, eventos_criados)
SELECT p.id, (SELECT COUNT(*) FROM eventos e WHERE e.proprietario_id = p.id)
FROM perfis p
WHERE p.tipo = 'proprietario'
ON CONFLICT (empresa_id) DO NOTHING;

-- Nova empresa cadastrada ganha a linha em 'teste'.
CREATE OR REPLACE FUNCTION public.criar_assinatura_teste()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NEW.tipo = 'proprietario' THEN
        INSERT INTO assinaturas (empresa_id) VALUES (NEW.id) ON CONFLICT (empresa_id) DO NOTHING;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_perfil_criado_assinatura ON perfis;
CREATE TRIGGER on_perfil_criado_assinatura
    AFTER INSERT ON perfis
    FOR EACH ROW EXECUTE FUNCTION public.criar_assinatura_teste();

-- Hoje no fuso de Brasília
CREATE OR REPLACE FUNCTION public.hoje_br()
RETURNS DATE LANGUAGE sql STABLE AS $$
  SELECT (NOW() AT TIME ZONE 'America/Sao_Paulo')::date
$$;

-- Marca como 'atrasada' quem está 'ativa' com o vencimento no passado.
-- Roda sozinha ao criar evento, ao abrir o painel e ao abrir o /admin (sem precisar de agendador).
CREATE OR REPLACE FUNCTION public.vencer_assinaturas()
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n INTEGER;
BEGIN
    UPDATE assinaturas
       SET status = 'atrasada',
           atrasada_desde = COALESCE(atrasada_desde, proximo_vencimento + 1),
           atualizado_em = NOW()
     WHERE status = 'ativa' AND proximo_vencimento IS NOT NULL AND proximo_vencimento < public.hoje_br();
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
END;
$$;

-- Limite do plano, aplicado no banco (não dá para burlar pelo navegador).
CREATE OR REPLACE FUNCTION public.checar_limite_plano()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    a assinaturas%ROWTYPE;
BEGIN
    PERFORM public.vencer_assinaturas();
    INSERT INTO assinaturas (empresa_id) VALUES (NEW.proprietario_id) ON CONFLICT (empresa_id) DO NOTHING;
    SELECT * INTO a FROM assinaturas WHERE empresa_id = NEW.proprietario_id FOR UPDATE;

    IF a.status = 'atrasada' THEN
        RAISE EXCEPTION 'PLANO_ATRASADO' USING HINT = 'Pagamento em atraso. Regularize para criar eventos.';
    END IF;
    IF a.status <> 'ativa' AND a.eventos_criados >= 1 THEN
        RAISE EXCEPTION 'PLANO_LIMITE_TESTE' USING HINT = 'O teste grátis permite 1 evento. Assine para continuar.';
    END IF;

    UPDATE assinaturas SET eventos_criados = eventos_criados + 1, atualizado_em = NOW()
    WHERE empresa_id = NEW.proprietario_id;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS limite_plano_eventos ON eventos;
CREATE TRIGGER limite_plano_eventos
    BEFORE INSERT ON eventos
    FOR EACH ROW EXECUTE FUNCTION public.checar_limite_plano();

-- ---------- AÇÕES DA EMPRESA ----------
-- "Já paguei": avisa o administrador. Não libera nada sozinho.
CREATE OR REPLACE FUNCTION public.informar_pagamento()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.sou_proprietario() THEN RAISE EXCEPTION 'Apenas empresas'; END IF;
    INSERT INTO assinaturas (empresa_id) VALUES (auth.uid()) ON CONFLICT (empresa_id) DO NOTHING;
    UPDATE assinaturas SET pagamento_informado_em = NOW(), atualizado_em = NOW()
    WHERE empresa_id = auth.uid();
END;
$$;

-- ---------- AÇÕES DO ADMINISTRADOR ----------
-- Lista todas as empresas com nome e e-mail (já aplicando os vencimentos).
CREATE OR REPLACE FUNCTION public.admin_listar_assinaturas()
RETURNS TABLE (
    empresa_id UUID, empresa_nome TEXT, responsavel TEXT, email TEXT,
    status TEXT, valor NUMERIC, eventos_criados INTEGER, proximo_vencimento DATE,
    atrasada_desde DATE, pagamento_informado_em TIMESTAMPTZ
) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.sou_admin() THEN RAISE EXCEPTION 'Acesso restrito'; END IF;
    PERFORM public.vencer_assinaturas();
    RETURN QUERY
    SELECT a.empresa_id, p.empresa_nome::text, p.nome::text, u.email::text,
           a.status::text, a.valor, a.eventos_criados, a.proximo_vencimento,
           a.atrasada_desde, a.pagamento_informado_em
      FROM assinaturas a
      JOIN perfis p ON p.id = a.empresa_id
      JOIN auth.users u ON u.id = a.empresa_id
     ORDER BY a.pagamento_informado_em DESC NULLS LAST, p.empresa_nome;
END;
$$;

-- Confirma o PIX: libera por N meses a partir do vencimento atual (ou de hoje, se já venceu).
CREATE OR REPLACE FUNCTION public.admin_liberar(p_empresa UUID, p_meses INTEGER DEFAULT 1)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.sou_admin() THEN RAISE EXCEPTION 'Acesso restrito'; END IF;
    IF p_meses < 1 OR p_meses > 12 THEN RAISE EXCEPTION 'Meses entre 1 e 12'; END IF;
    UPDATE assinaturas
       SET status = 'ativa',
           proximo_vencimento = (GREATEST(COALESCE(proximo_vencimento, public.hoje_br()), public.hoje_br())
                                 + make_interval(months => p_meses))::date,
           atrasada_desde = NULL,
           pagamento_informado_em = NULL,
           atualizado_em = NOW()
     WHERE empresa_id = p_empresa;
END;
$$;

-- Bloqueia na hora (ex.: PIX não caiu). Conta como atraso a partir de hoje.
CREATE OR REPLACE FUNCTION public.admin_bloquear(p_empresa UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.sou_admin() THEN RAISE EXCEPTION 'Acesso restrito'; END IF;
    UPDATE assinaturas
       SET status = 'atrasada',
           atrasada_desde = COALESCE(atrasada_desde, public.hoje_br()),
           pagamento_informado_em = NULL,
           atualizado_em = NOW()
     WHERE empresa_id = p_empresa;
END;
$$;

-- Regra da vitrine (usada quando a vitrine existir): aparece se está em dia
-- ou se está atrasada há no máximo 5 dias.
CREATE OR REPLACE FUNCTION public.empresa_visivel_na_vitrine(p_empresa UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM assinaturas a
     WHERE a.empresa_id = p_empresa
       AND (a.status = 'ativa' AND (a.proximo_vencimento IS NULL OR a.proximo_vencimento >= public.hoje_br() - 5)
            OR a.status = 'atrasada' AND a.atrasada_desde >= public.hoje_br() - 5)
  )
$$;

-- ---------- PERMISSÕES ----------
REVOKE EXECUTE ON FUNCTION public.criar_assinatura_teste(), public.checar_limite_plano(),
  public.vencer_assinaturas() FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.sou_admin(), public.informar_pagamento(), public.admin_listar_assinaturas(),
  public.admin_liberar(UUID, INTEGER), public.admin_bloquear(UUID) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.sou_admin(), public.informar_pagamento(), public.admin_listar_assinaturas(),
  public.admin_liberar(UUID, INTEGER), public.admin_bloquear(UUID) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.empresa_visivel_na_vitrine(UUID) FROM public;
GRANT EXECUTE ON FUNCTION public.empresa_visivel_na_vitrine(UUID) TO anon, authenticated;

-- ---------- ADMINISTRADOR DA MARGENTA ----------
-- A conta precisa já existir (cadastrada pelo site). Para outro admin, repita trocando o e-mail.
INSERT INTO admins (user_id)
SELECT id FROM auth.users WHERE lower(email) = 'contatomargentaoficial@gmail.com'
ON CONFLICT (user_id) DO NOTHING;
