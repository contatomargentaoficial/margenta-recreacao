-- ========================================================
-- MARGENTA RECREAÇÃO - ASSINATURA DA EMPRESA (plano único R$ 150/mês)
-- Pré-requisito: 20261212_auth.sql e 20261212_rls.sql
-- Rodar no SQL Editor do Supabase (é idempotente).
--
-- Regras:
--   * Toda empresa começa em 'teste' e pode criar 1 evento grátis.
--   * 'ativa'     = pagamento em dia: eventos ilimitados.
--   * 'pendente'  = assinou, mas o 1º pagamento ainda não caiu.
--   * 'atrasada'  = boleto/PIX vencido: bloqueia novos eventos.
--                   atrasada_desde guarda o dia (a vitrine esconde após 5 dias).
--   * 'cancelada' = assinatura encerrada.
-- Só o servidor (service role, via webhook do Asaas) altera esta tabela.
-- ========================================================

CREATE TABLE IF NOT EXISTS assinaturas (
    empresa_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL DEFAULT 'teste'
        CHECK (status IN ('teste', 'pendente', 'ativa', 'atrasada', 'cancelada')),
    valor NUMERIC(10,2) NOT NULL DEFAULT 150.00,
    eventos_criados INTEGER NOT NULL DEFAULT 0,   -- conta mesmo eventos apagados (não dá para "resetar" o teste)
    asaas_customer_id VARCHAR(64),
    asaas_subscription_id VARCHAR(64) UNIQUE,
    link_pagamento TEXT,                          -- fatura atual do Asaas (PIX, boleto ou cartão)
    proximo_vencimento DATE,
    atrasada_desde DATE,
    criado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    atualizado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Empresa lê só a própria assinatura; ninguém escreve pela API pública.
ALTER TABLE assinaturas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS assinatura_propria ON assinaturas;
CREATE POLICY assinatura_propria ON assinaturas FOR SELECT TO authenticated
  USING (empresa_id = auth.uid());

-- Empresas que já existem entram em 'teste', já contando os eventos que criaram.
INSERT INTO assinaturas (empresa_id, eventos_criados)
SELECT p.id, (SELECT COUNT(*) FROM eventos e WHERE e.proprietario_id = p.id)
FROM perfis p
WHERE p.tipo = 'proprietario'
ON CONFLICT (empresa_id) DO NOTHING;

-- Nova empresa cadastrada ganha a linha de assinatura em 'teste'.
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

-- Limite do plano: aplicado no banco, então não dá para burlar pelo navegador.
CREATE OR REPLACE FUNCTION public.checar_limite_plano()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    a assinaturas%ROWTYPE;
BEGIN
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

-- Funções de gatilho não devem ser chamáveis pela API
REVOKE EXECUTE ON FUNCTION public.criar_assinatura_teste(), public.checar_limite_plano() FROM anon, authenticated, public;
