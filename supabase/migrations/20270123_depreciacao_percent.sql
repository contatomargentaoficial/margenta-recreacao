-- ========================================================
-- MARGENTA RECREAÇÃO - DEPRECIAÇÃO EM % POR FESTA
-- A depreciação deixa de ser um valor mensal em R$ e passa a ser uma porcentagem do valor de cada festa
-- (mesma base do imposto da nota). NULL = não informado.
-- A coluna antiga depreciacao_mensal NÃO é apagada nem convertida (R$ por mês não vira % sem saber o faturamento);
-- o sistema simplesmente deixa de usá-la.
-- ========================================================
ALTER TABLE public.crm_financeiro_config
    ADD COLUMN IF NOT EXISTS depreciacao_percent NUMERIC(5,2)
    CHECK (depreciacao_percent IS NULL OR (depreciacao_percent >= 0 AND depreciacao_percent <= 100));
