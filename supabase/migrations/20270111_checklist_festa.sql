-- ========================================================
-- MARGENTA RECREAÇÃO - CHECKLIST DA FESTA (antes, véspera e depois)
-- Lista de tarefas por festa para a empresa não esquecer nada: confirmar horário e local,
-- equipe, materiais, lembrar o cliente na véspera, receber o saldo, agradecer e pedir avaliação.
--
-- PRIVACIDADE (LGPD): como o resto do CRM, só a empresa dona lê e escreve (RLS). Nada é público.
-- Pré-requisito: 20270110_parcelas.sql. Idempotente.
-- ========================================================

CREATE TABLE IF NOT EXISTS public.crm_checklist (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    negocio_id UUID NOT NULL REFERENCES public.crm_negocios(id) ON DELETE CASCADE,
    fase       TEXT NOT NULL CHECK (fase IN ('antes', 'vespera', 'depois')),
    texto      TEXT NOT NULL CHECK (char_length(btrim(texto)) BETWEEN 1 AND 120),
    feito      BOOLEAN NOT NULL DEFAULT FALSE,
    ordem      INTEGER NOT NULL DEFAULT 0,
    criado_em  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS crm_checklist_negocio_idx ON public.crm_checklist (negocio_id, fase, ordem);

ALTER TABLE public.crm_checklist ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_checklist_dono ON public.crm_checklist;
CREATE POLICY crm_checklist_dono ON public.crm_checklist FOR ALL TO authenticated
    USING (empresa_id = auth.uid())
    WITH CHECK (empresa_id = auth.uid()
                AND EXISTS (SELECT 1 FROM perfis p WHERE p.id = auth.uid() AND p.tipo = 'proprietario')
                AND EXISTS (SELECT 1 FROM crm_negocios n WHERE n.id = negocio_id AND n.empresa_id = auth.uid()));
REVOKE ALL ON public.crm_checklist FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_checklist TO authenticated;

DROP TRIGGER IF EXISTS crm_checklist_plano ON public.crm_checklist;
CREATE TRIGGER crm_checklist_plano BEFORE INSERT OR UPDATE OR DELETE ON public.crm_checklist
    FOR EACH ROW EXECUTE FUNCTION public.trg_crm_checar_plano();

-- No máximo 60 itens por festa (evita encher o banco). Erro: CHECKLIST_LIMITE.
CREATE OR REPLACE FUNCTION public.trg_crm_checklist_limite()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    IF (SELECT COUNT(*) FROM crm_checklist WHERE negocio_id = NEW.negocio_id) >= 60 THEN
        RAISE EXCEPTION 'CHECKLIST_LIMITE';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS crm_checklist_limite ON public.crm_checklist;
CREATE TRIGGER crm_checklist_limite BEFORE INSERT ON public.crm_checklist
    FOR EACH ROW EXECUTE FUNCTION public.trg_crm_checklist_limite();
