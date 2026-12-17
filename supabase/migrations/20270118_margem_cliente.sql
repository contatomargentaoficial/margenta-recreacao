-- ========================================================
-- MARGENTA RECREAÇÃO - HISTÓRICO E MARGEM POR CLIENTE (etapa 4)
-- Ao abrir um cliente, o dono vê cada festa com o que foi recebido x o que custou
-- (equipe calculada da escala, despesas diretas da festa, imposto da nota fiscal) e a margem.
--
-- PRIVACIDADE: custos e lucro são SÓ DO DONO. As tabelas abaixo têm RLS por empresa dona
-- (nada é público; recreadores e outros usuários não leem). O CRM não tem outros usuários
-- além da empresa; se um dia houver, o acesso a custos precisa de permissão própria.
-- Nada é inventado: sem custo informado, o app mostra "custo não informado" e não calcula margem.
-- Escopo: só despesas DIRETAS da festa. O cadastro geral de despesas recorrentes é da etapa 5.
-- Pré-requisitos: 20261226_crm.sql, 20261227_crm_plano.sql, 20261231_equipe_pagamentos.sql,
-- 20270102_cache_a_combinar.sql. Idempotente.
-- ========================================================

-- 1. Despesas diretas da festa
CREATE TABLE IF NOT EXISTS public.crm_despesas_festa (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    negocio_id UUID NOT NULL REFERENCES public.crm_negocios(id) ON DELETE CASCADE,
    descricao  TEXT NOT NULL CHECK (char_length(btrim(descricao)) BETWEEN 1 AND 120),
    valor      NUMERIC(10,2) NOT NULL CHECK (valor > 0 AND valor <= 1000000),
    data       DATE CHECK (data IS NULL OR (data >= DATE '2000-01-01' AND data <= DATE '2100-12-31')),
    categoria  TEXT NOT NULL DEFAULT 'outros'
               CHECK (categoria IN ('comissao', 'equipe_extra', 'material', 'transporte', 'alimentacao', 'aluguel', 'outros')),
    criado_em  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_crm_despesas_festa_negocio ON public.crm_despesas_festa (negocio_id);
CREATE INDEX IF NOT EXISTS idx_crm_despesas_festa_empresa ON public.crm_despesas_festa (empresa_id);

-- A despesa tem de ser de uma festa da mesma empresa; limite de 60 por festa contra abuso.
CREATE OR REPLACE FUNCTION public.trg_crm_despesas_festa()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM crm_negocios n WHERE n.id = NEW.negocio_id AND n.empresa_id = NEW.empresa_id) THEN
        RAISE EXCEPTION 'DESPESA_FESTA_INVALIDA';
    END IF;
    IF TG_OP = 'INSERT' AND (SELECT COUNT(*) FROM crm_despesas_festa WHERE negocio_id = NEW.negocio_id) >= 60 THEN
        RAISE EXCEPTION 'DESPESA_LIMITE' USING HINT = 'Limite de 60 despesas por festa.';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS crm_despesas_festa_chk ON public.crm_despesas_festa;
CREATE TRIGGER crm_despesas_festa_chk BEFORE INSERT OR UPDATE ON public.crm_despesas_festa
    FOR EACH ROW EXECUTE FUNCTION public.trg_crm_despesas_festa();
REVOKE EXECUTE ON FUNCTION public.trg_crm_despesas_festa() FROM public, anon, authenticated;

ALTER TABLE public.crm_despesas_festa ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_despesas_festa_dono ON public.crm_despesas_festa;
CREATE POLICY crm_despesas_festa_dono ON public.crm_despesas_festa FOR ALL TO authenticated
    USING (empresa_id = auth.uid())
    WITH CHECK (empresa_id = auth.uid()
                AND EXISTS (SELECT 1 FROM perfis p WHERE p.id = auth.uid() AND p.tipo = 'proprietario'));
REVOKE ALL ON public.crm_despesas_festa FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_despesas_festa TO authenticated;

DROP TRIGGER IF EXISTS crm_despesas_festa_plano ON public.crm_despesas_festa;
CREATE TRIGGER crm_despesas_festa_plano BEFORE INSERT OR UPDATE OR DELETE ON public.crm_despesas_festa
    FOR EACH ROW EXECUTE FUNCTION public.trg_crm_checar_plano();

-- 2. Imposto da nota fiscal: percentual da empresa (configurável) e se a festa teve nota
CREATE TABLE IF NOT EXISTS public.crm_financeiro_config (
    empresa_id        UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    imposto_nf_percent NUMERIC(5,2) CHECK (imposto_nf_percent IS NULL OR (imposto_nf_percent >= 0 AND imposto_nf_percent <= 100)),
    atualizado_em     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.crm_financeiro_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_financeiro_config_dono ON public.crm_financeiro_config;
CREATE POLICY crm_financeiro_config_dono ON public.crm_financeiro_config FOR ALL TO authenticated
    USING (empresa_id = auth.uid())
    WITH CHECK (empresa_id = auth.uid()
                AND EXISTS (SELECT 1 FROM perfis p WHERE p.id = auth.uid() AND p.tipo = 'proprietario'));
REVOKE ALL ON public.crm_financeiro_config FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_financeiro_config TO authenticated;
DROP TRIGGER IF EXISTS crm_financeiro_config_plano ON public.crm_financeiro_config;
CREATE TRIGGER crm_financeiro_config_plano BEFORE INSERT OR UPDATE OR DELETE ON public.crm_financeiro_config
    FOR EACH ROW EXECUTE FUNCTION public.trg_crm_checar_plano();

ALTER TABLE public.crm_negocios ADD COLUMN IF NOT EXISTS nf_emitida BOOLEAN NOT NULL DEFAULT FALSE;

-- 3. Custo da equipe por festa, sem a janela de 13 meses de equipe_a_pagar (o histórico do cliente é longo).
-- Só do dono da festa. Soma cachê + ajuste de quem está confirmado na escala; "qtd_a_definir" conta
-- cachês "a combinar" ainda sem valor (o custo da equipe fica incompleto, nunca vira zero).
-- Recreador que já foi pago e depois saiu da escala continua contando pelo valor pago.
CREATE OR REPLACE FUNCTION public.equipe_custo_eventos(p_eventos UUID[])
RETURNS TABLE (evento_id UUID, total NUMERIC, qtd INTEGER, qtd_a_definir INTEGER)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH meus AS (
    SELECT e.id, e.valor_cache FROM eventos e
     WHERE e.id = ANY (COALESCE(p_eventos, '{}')) AND e.proprietario_id = auth.uid()
       AND e.status IS DISTINCT FROM 'cancelado'
  ),
  linhas AS (
    SELECT m.id AS evento_id,
           (CASE WHEN ev.a_combinar THEN p.valor_combinado ELSE COALESCE(ev.cache, m.valor_cache) END)::numeric AS cache,
           COALESCE(p.ajuste, 0) AS ajuste
      FROM meus m
      JOIN convites_escala c ON c.evento_id = m.id AND c.status = 'confirmado'
      LEFT JOIN evento_vagas ev ON ev.evento_id = c.evento_id AND ev.talento = c.talento
      LEFT JOIN cache_pagamentos p ON p.evento_id = c.evento_id AND p.profissional_id = c.profissional_id
    UNION ALL
    SELECT m.id, (COALESCE(p.valor_pago, 0) - p.ajuste)::numeric, p.ajuste
      FROM meus m
      JOIN cache_pagamentos p ON p.evento_id = m.id AND p.pago_em IS NOT NULL
     WHERE NOT EXISTS (SELECT 1 FROM convites_escala c WHERE c.evento_id = p.evento_id
                          AND c.profissional_id = p.profissional_id AND c.status = 'confirmado')
  )
  SELECT l.evento_id,
         COALESCE(SUM(l.cache + l.ajuste) FILTER (WHERE l.cache IS NOT NULL), 0)::numeric,
         COUNT(*)::integer,
         COUNT(*) FILTER (WHERE l.cache IS NULL)::integer
    FROM linhas l GROUP BY l.evento_id
$$;
REVOKE EXECUTE ON FUNCTION public.equipe_custo_eventos(UUID[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.equipe_custo_eventos(UUID[]) TO authenticated;
