-- ========================================================
-- MARGENTA RECREAÇÃO - FINANCEIRO GERAL DA EMPRESA, PARTE 1 (etapa 5a)
-- Despesas gerais da empresa (fixas, marketing, imposto, equipamento, assinatura, itens de recreação, bônus...),
-- com repetição mensal automática, e a depreciação mensal usada no resumo.
-- Despesa ligada a uma festa continua na tabela crm_despesas_festa (etapa 4): aqui só as gerais.
--
-- PRIVACIDADE: SÓ O DONO da empresa lê e escreve (RLS por empresa, nada público).
-- Nada é inventado: o app mostra "não informado" onde o dono não preencheu.
-- Pré-requisitos: 20261227_crm_plano.sql, 20270118_margem_cliente.sql. Idempotente.
-- ========================================================

CREATE TABLE IF NOT EXISTS public.crm_despesas_gerais (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id   UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    descricao    TEXT NOT NULL CHECK (char_length(btrim(descricao)) BETWEEN 1 AND 120),
    valor        NUMERIC(10,2) NOT NULL CHECK (valor > 0 AND valor <= 1000000),
    data         DATE NOT NULL CHECK (data >= DATE '2000-01-01' AND data <= DATE '2100-12-31'),
    categoria    TEXT NOT NULL DEFAULT 'outros'
                 CHECK (categoria IN ('fixa', 'marketing', 'imposto', 'equipamento', 'assinatura', 'itens_recreacao', 'bonus', 'outros')),
    -- Repete todo mês, no mesmo dia, a partir de "data". Sem "repetir_ate" repete até o dono encerrar.
    recorrente   BOOLEAN NOT NULL DEFAULT FALSE,
    repetir_ate  DATE CHECK (repetir_ate IS NULL OR repetir_ate <= DATE '2100-12-31'),
    criado_em    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT crm_despesas_gerais_ate CHECK (repetir_ate IS NULL OR (recorrente AND repetir_ate >= data))
);
CREATE INDEX IF NOT EXISTS idx_crm_despesas_gerais_empresa ON public.crm_despesas_gerais (empresa_id, data);

-- Limite de 1000 por empresa contra abuso (a repetição mensal não cria linhas: é calculada na tela).
CREATE OR REPLACE FUNCTION public.trg_crm_despesas_gerais()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF TG_OP = 'INSERT' AND (SELECT COUNT(*) FROM crm_despesas_gerais WHERE empresa_id = NEW.empresa_id) >= 1000 THEN
        RAISE EXCEPTION 'DESPESA_LIMITE' USING HINT = 'Limite de 1000 despesas gerais.';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS crm_despesas_gerais_chk ON public.crm_despesas_gerais;
CREATE TRIGGER crm_despesas_gerais_chk BEFORE INSERT ON public.crm_despesas_gerais
    FOR EACH ROW EXECUTE FUNCTION public.trg_crm_despesas_gerais();
REVOKE EXECUTE ON FUNCTION public.trg_crm_despesas_gerais() FROM public, anon, authenticated;

ALTER TABLE public.crm_despesas_gerais ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_despesas_gerais_dono ON public.crm_despesas_gerais;
CREATE POLICY crm_despesas_gerais_dono ON public.crm_despesas_gerais FOR ALL TO authenticated
    USING (empresa_id = auth.uid())
    WITH CHECK (empresa_id = auth.uid()
                AND EXISTS (SELECT 1 FROM perfis p WHERE p.id = auth.uid() AND p.tipo = 'proprietario'));
REVOKE ALL ON public.crm_despesas_gerais FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_despesas_gerais TO authenticated;

DROP TRIGGER IF EXISTS crm_despesas_gerais_plano ON public.crm_despesas_gerais;
CREATE TRIGGER crm_despesas_gerais_plano BEFORE INSERT OR UPDATE OR DELETE ON public.crm_despesas_gerais
    FOR EACH ROW EXECUTE FUNCTION public.trg_crm_checar_plano();

-- Depreciação mensal (valor fixo por mês, informado pelo dono). NULL = não informado.
ALTER TABLE public.crm_financeiro_config
    ADD COLUMN IF NOT EXISTS depreciacao_mensal NUMERIC(10,2)
    CHECK (depreciacao_mensal IS NULL OR (depreciacao_mensal >= 0 AND depreciacao_mensal <= 1000000));
