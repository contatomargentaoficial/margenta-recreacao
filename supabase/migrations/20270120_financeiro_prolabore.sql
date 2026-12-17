-- ========================================================
-- MARGENTA RECREAÇÃO - FINANCEIRO GERAL, PARTE 2 (etapa 5b): PRÓ-LABORE DOS SÓCIOS
-- Quanto do resultado de cada festa vira pró-labore (% da empresa) e como se divide entre os sócios
-- (percentual por sócio, para o pró-labore e para a comissão). Nenhum nome ou percentual fixo no código:
-- tudo é cadastrado pelo dono.
--
-- PRIVACIDADE: SÓ O DONO lê e escreve (RLS por empresa). Nada público.
-- Pré-requisito: 20270119_financeiro_despesas.sql. Idempotente.
-- ========================================================

ALTER TABLE public.crm_financeiro_config
    ADD COLUMN IF NOT EXISTS pro_labore_percent NUMERIC(5,2)
    CHECK (pro_labore_percent IS NULL OR (pro_labore_percent >= 0 AND pro_labore_percent <= 100));

CREATE TABLE IF NOT EXISTS public.crm_socios (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    nome               TEXT NOT NULL CHECK (char_length(btrim(nome)) BETWEEN 1 AND 60),
    pro_labore_percent NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (pro_labore_percent >= 0 AND pro_labore_percent <= 100),
    comissao_percent   NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (comissao_percent >= 0 AND comissao_percent <= 100),
    criado_em          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_crm_socios_empresa ON public.crm_socios (empresa_id);

-- Máximo de 10 sócios por empresa.
CREATE OR REPLACE FUNCTION public.trg_crm_socios()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF TG_OP = 'INSERT' AND (SELECT COUNT(*) FROM crm_socios WHERE empresa_id = NEW.empresa_id) >= 10 THEN
        RAISE EXCEPTION 'SOCIO_LIMITE' USING HINT = 'Limite de 10 sócios.';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS crm_socios_chk ON public.crm_socios;
CREATE TRIGGER crm_socios_chk BEFORE INSERT ON public.crm_socios
    FOR EACH ROW EXECUTE FUNCTION public.trg_crm_socios();
REVOKE EXECUTE ON FUNCTION public.trg_crm_socios() FROM public, anon, authenticated;

ALTER TABLE public.crm_socios ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_socios_dono ON public.crm_socios;
CREATE POLICY crm_socios_dono ON public.crm_socios FOR ALL TO authenticated
    USING (empresa_id = auth.uid())
    WITH CHECK (empresa_id = auth.uid()
                AND EXISTS (SELECT 1 FROM perfis p WHERE p.id = auth.uid() AND p.tipo = 'proprietario'));
REVOKE ALL ON public.crm_socios FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_socios TO authenticated;

DROP TRIGGER IF EXISTS crm_socios_plano ON public.crm_socios;
CREATE TRIGGER crm_socios_plano BEFORE INSERT OR UPDATE OR DELETE ON public.crm_socios
    FOR EACH ROW EXECUTE FUNCTION public.trg_crm_checar_plano();
