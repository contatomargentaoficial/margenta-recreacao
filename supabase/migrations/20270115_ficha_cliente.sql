-- ========================================================
-- MARGENTA RECREAÇÃO - FICHA COMPLETA DO CLIENTE (CRM, etapa 1)
-- Substitui a planilha "Carteira/Espelho Cliente": endereço completo, e-mail, filhos em
-- quantidade livre, perfil (faixa etária, principal dor/desejo) e, em cada festa, a nota e o
-- feedback (da equipe e do contratante).
--
-- PRIVACIDADE (LGPD): como o restante do CRM, só a empresa dona lê e escreve (RLS por empresa).
--  - CPF NÃO é coletado por padrão: só é aceito com o consentimento registrado (data/hora),
--    garantido por uma regra do banco (cpf preenchido exige cpf_consentimento_em).
--  - Filhos: nome e nascimento ficam só nesta tabela privada; nada vai à vitrine ou a outras contas.
-- Custos e lucro NÃO entram aqui (etapa 4).
-- Pré-requisito: 20270114_notificacoes.sql. Idempotente.
-- ========================================================

-- 1. Dados do cliente
ALTER TABLE public.crm_clientes
    ADD COLUMN IF NOT EXISTS email           TEXT,
    ADD COLUMN IF NOT EXISTS cep             TEXT,
    ADD COLUMN IF NOT EXISTS rua             TEXT,
    ADD COLUMN IF NOT EXISTS numero          TEXT,
    ADD COLUMN IF NOT EXISTS complemento     TEXT,
    ADD COLUMN IF NOT EXISTS bairro          TEXT,
    ADD COLUMN IF NOT EXISTS cidade          TEXT,
    ADD COLUMN IF NOT EXISTS uf              TEXT,
    ADD COLUMN IF NOT EXISTS faixa_etaria    TEXT,
    ADD COLUMN IF NOT EXISTS dor_desejo      TEXT,
    ADD COLUMN IF NOT EXISTS sem_filhos      BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS cpf             TEXT,
    ADD COLUMN IF NOT EXISTS cpf_consentimento_em TIMESTAMPTZ;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'crm_clientes_ficha_chk' AND conrelid = 'public.crm_clientes'::regclass) THEN
        ALTER TABLE public.crm_clientes ADD CONSTRAINT crm_clientes_ficha_chk CHECK (
            char_length(email) <= 120
            AND (cep IS NULL OR cep ~ '^[0-9]{8}$')
            AND char_length(rua) <= 120 AND char_length(numero) <= 20 AND char_length(complemento) <= 60
            AND char_length(bairro) <= 80 AND char_length(cidade) <= 80
            AND (uf IS NULL OR uf ~ '^[A-Z]{2}$')
            AND char_length(faixa_etaria) <= 40 AND char_length(dor_desejo) <= 1000
            AND (cpf IS NULL OR cpf ~ '^[0-9]{11}$')
            -- LGPD: sem consentimento registrado, não existe CPF guardado
            AND (cpf IS NULL OR cpf_consentimento_em IS NOT NULL)
        );
    END IF;
END $$;

-- 2. Filhos (quantidade livre)
CREATE TABLE IF NOT EXISTS public.crm_filhos (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    cliente_id UUID NOT NULL,
    nome       TEXT NOT NULL CHECK (char_length(btrim(nome)) BETWEEN 1 AND 80),
    nascimento DATE CHECK (nascimento IS NULL OR (nascimento >= DATE '1990-01-01' AND nascimento <= DATE '2100-12-31')),
    criado_em  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    FOREIGN KEY (cliente_id, empresa_id) REFERENCES public.crm_clientes (id, empresa_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_crm_filhos_cliente ON public.crm_filhos (cliente_id);
CREATE INDEX IF NOT EXISTS idx_crm_filhos_empresa ON public.crm_filhos (empresa_id);

-- Limite contra abuso: 30 filhos por cliente
CREATE OR REPLACE FUNCTION public.trg_crm_filhos_limite()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF (SELECT COUNT(*) FROM crm_filhos WHERE cliente_id = NEW.cliente_id) >= 30 THEN
        RAISE EXCEPTION 'CRM_LIMITE_FILHOS' USING HINT = 'Limite de 30 filhos por cliente.';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS crm_filhos_limite ON public.crm_filhos;
CREATE TRIGGER crm_filhos_limite BEFORE INSERT ON public.crm_filhos FOR EACH ROW EXECUTE FUNCTION public.trg_crm_filhos_limite();
REVOKE EXECUTE ON FUNCTION public.trg_crm_filhos_limite() FROM public, anon, authenticated;

ALTER TABLE public.crm_filhos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_filhos_dono ON public.crm_filhos;
CREATE POLICY crm_filhos_dono ON public.crm_filhos FOR ALL TO authenticated
    USING (empresa_id = auth.uid())
    WITH CHECK (empresa_id = auth.uid()
                AND EXISTS (SELECT 1 FROM perfis p WHERE p.id = auth.uid() AND p.tipo = 'proprietario'));
REVOKE ALL ON public.crm_filhos FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_filhos TO authenticated;

-- Mensalidade atrasada: só leitura (a mesma regra do resto do CRM)
DROP TRIGGER IF EXISTS crm_filhos_plano ON public.crm_filhos;
CREATE TRIGGER crm_filhos_plano BEFORE INSERT OR UPDATE OR DELETE ON public.crm_filhos
    FOR EACH ROW EXECUTE FUNCTION public.trg_crm_checar_plano();

-- 3. Pós-festa, em cada festa: nota e feedbacks
ALTER TABLE public.crm_negocios
    ADD COLUMN IF NOT EXISTS nota_festa           SMALLINT,
    ADD COLUMN IF NOT EXISTS feedback_equipe      TEXT,
    ADD COLUMN IF NOT EXISTS feedback_contratante TEXT;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'crm_negocios_posfesta_chk' AND conrelid = 'public.crm_negocios'::regclass) THEN
        ALTER TABLE public.crm_negocios ADD CONSTRAINT crm_negocios_posfesta_chk CHECK (
            (nota_festa IS NULL OR nota_festa BETWEEN 1 AND 5)
            AND char_length(feedback_equipe) <= 1000 AND char_length(feedback_contratante) <= 1000
        );
    END IF;
END $$;
