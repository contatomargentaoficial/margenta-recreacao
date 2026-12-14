-- ========================================================
-- MARGENTA RECREAÇÃO - CRM EM FUNIL (fase 2)
-- Funil do primeiro contato até a festa realizada e paga: etapas novas, dados da
-- festa (horário, local, crianças, idade), pagamento do saldo, próximo passo com
-- data (follow-up) e mais origens de cliente.
-- Pré-requisitos: 20261226_crm.sql e 20261227_crm_plano.sql. Idempotente.
-- As permissões e a RLS continuam as da tabela (só a empresa dona).
-- ========================================================

-- Etapas: troca as regras antigas de "status" por regras novas.
DO $$
DECLARE c RECORD;
BEGIN
    FOR c IN SELECT conname FROM pg_constraint
              WHERE conrelid = 'public.crm_negocios'::regclass AND contype = 'c'
                AND pg_get_constraintdef(oid) ILIKE '%status%'
    LOOP
        EXECUTE format('ALTER TABLE public.crm_negocios DROP CONSTRAINT %I', c.conname);
    END LOOP;
END $$;

ALTER TABLE public.crm_negocios
    ADD CONSTRAINT crm_negocios_status_chk
        CHECK (status IN ('contato', 'orcamento', 'negociando', 'fechado', 'realizado', 'perdido')),
    ADD CONSTRAINT crm_negocios_data_chk
        CHECK (status NOT IN ('fechado', 'realizado') OR data_evento IS NOT NULL);

-- Origem do cliente: mais opções.
DO $$
DECLARE c RECORD;
BEGIN
    FOR c IN SELECT conname FROM pg_constraint
              WHERE conrelid = 'public.crm_clientes'::regclass AND contype = 'c'
                AND pg_get_constraintdef(oid) ILIKE '%origem%'
    LOOP
        EXECUTE format('ALTER TABLE public.crm_clientes DROP CONSTRAINT %I', c.conname);
    END LOOP;
END $$;

ALTER TABLE public.crm_clientes
    ADD CONSTRAINT crm_clientes_origem_chk
        CHECK (origem IN ('indicacao', 'instagram', 'facebook', 'whatsapp', 'google', 'vitrine', 'cliente_antigo', 'outro'));

-- Dados da festa, saldo e próximo passo.
ALTER TABLE public.crm_negocios
    ADD COLUMN IF NOT EXISTS horario TIME,
    ADD COLUMN IF NOT EXISTS local TEXT CHECK (char_length(local) <= 200),
    ADD COLUMN IF NOT EXISTS criancas INTEGER CHECK (criancas BETWEEN 0 AND 1000),
    ADD COLUMN IF NOT EXISTS idade TEXT CHECK (char_length(idade) <= 40),
    ADD COLUMN IF NOT EXISTS saldo_pago BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS proximo_passo TEXT CHECK (char_length(proximo_passo) <= 200),
    ADD COLUMN IF NOT EXISTS proximo_passo_em DATE,
    ADD COLUMN IF NOT EXISTS motivo_perda TEXT CHECK (char_length(motivo_perda) <= 200),
    ADD COLUMN IF NOT EXISTS etapa_desde TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Guarda desde quando o negócio está na etapa (para avisar de orçamento parado).
CREATE OR REPLACE FUNCTION public.trg_crm_negocios_etapa()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
        NEW.etapa_desde := NOW();
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS crm_negocios_etapa ON public.crm_negocios;
CREATE TRIGGER crm_negocios_etapa BEFORE UPDATE OF status ON public.crm_negocios
    FOR EACH ROW EXECUTE FUNCTION public.trg_crm_negocios_etapa();
REVOKE EXECUTE ON FUNCTION public.trg_crm_negocios_etapa() FROM public, anon, authenticated;
