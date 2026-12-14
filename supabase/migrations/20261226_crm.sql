-- ========================================================
-- MARGENTA RECREAÇÃO - CRM DA EMPRESA (fase 1)
-- Clientes finais da empresa + negócios (orçamento -> fechado -> realizado).
-- Pré-requisitos: 20261212_auth.sql (perfis) e schema.sql (eventos). Idempotente.
--
-- PRIVACIDADE (LGPD): estes dados são de pessoas que NÃO são usuárias do sistema.
-- A empresa é a controladora. Só a empresa dona lê e escreve (RLS por empresa_id = auth.uid()).
-- Nem recreadores, nem outras empresas, nem a vitrine, nem o admin da Margenta têm acesso:
-- não há política para eles e nenhuma função SECURITY DEFINER lê estas tabelas.
-- Ao excluir a conta da empresa, tudo some em cascata (auth.users).
-- ========================================================

CREATE TABLE IF NOT EXISTS crm_clientes (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id  UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    nome        TEXT NOT NULL CHECK (char_length(btrim(nome)) BETWEEN 1 AND 120),
    telefone    TEXT CHECK (char_length(telefone) <= 30),
    observacoes TEXT CHECK (char_length(observacoes) <= 2000),
    origem      TEXT NOT NULL DEFAULT 'outro' CHECK (origem IN ('indicacao', 'instagram', 'vitrine', 'outro')),
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (id, empresa_id)
);
CREATE INDEX IF NOT EXISTS idx_crm_clientes_empresa ON crm_clientes (empresa_id, nome);

CREATE TABLE IF NOT EXISTS crm_negocios (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id  UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    cliente_id  UUID NOT NULL,
    titulo      TEXT NOT NULL CHECK (char_length(btrim(titulo)) BETWEEN 1 AND 120),
    descricao   TEXT CHECK (char_length(descricao) <= 2000),
    data_evento DATE,
    valor       NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (valor >= 0),
    sinal_valor NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (sinal_valor >= 0 AND sinal_valor <= valor),
    sinal_pago  BOOLEAN NOT NULL DEFAULT FALSE,
    status      TEXT NOT NULL DEFAULT 'orcamento' CHECK (status IN ('orcamento', 'fechado', 'realizado')),
    evento_id   UUID REFERENCES eventos(id) ON DELETE SET NULL,   -- escala (recreadores) deste evento, se já criada
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- o cliente tem que ser da mesma empresa (impede apontar para cliente de outra)
    FOREIGN KEY (cliente_id, empresa_id) REFERENCES crm_clientes (id, empresa_id) ON DELETE CASCADE,
    -- evento fechado ou realizado precisa de data
    CHECK (status = 'orcamento' OR data_evento IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_crm_negocios_empresa_data ON crm_negocios (empresa_id, data_evento);
CREATE INDEX IF NOT EXISTS idx_crm_negocios_cliente ON crm_negocios (cliente_id);

-- Limites contra abuso e checagem do evento vinculado
CREATE OR REPLACE FUNCTION public.trg_crm_clientes_limite()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF (SELECT COUNT(*) FROM crm_clientes WHERE empresa_id = NEW.empresa_id) >= 5000 THEN
        RAISE EXCEPTION 'CRM_LIMITE_CLIENTES' USING HINT = 'Limite de 5.000 clientes por empresa.';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS crm_clientes_limite ON crm_clientes;
CREATE TRIGGER crm_clientes_limite BEFORE INSERT ON crm_clientes FOR EACH ROW EXECUTE FUNCTION public.trg_crm_clientes_limite();

CREATE OR REPLACE FUNCTION public.trg_crm_negocios_evento()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NEW.evento_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM eventos e WHERE e.id = NEW.evento_id AND e.proprietario_id = NEW.empresa_id) THEN
        RAISE EXCEPTION 'CRM_EVENTO_INVALIDO';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS crm_negocios_evento ON crm_negocios;
CREATE TRIGGER crm_negocios_evento BEFORE INSERT OR UPDATE OF evento_id ON crm_negocios
    FOR EACH ROW EXECUTE FUNCTION public.trg_crm_negocios_evento();

-- RLS: só a empresa dona, e só quem é empresa
ALTER TABLE crm_clientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm_negocios ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS crm_clientes_dono ON crm_clientes;
CREATE POLICY crm_clientes_dono ON crm_clientes FOR ALL TO authenticated
    USING (empresa_id = auth.uid())
    WITH CHECK (empresa_id = auth.uid()
                AND EXISTS (SELECT 1 FROM perfis p WHERE p.id = auth.uid() AND p.tipo = 'proprietario'));

DROP POLICY IF EXISTS crm_negocios_dono ON crm_negocios;
CREATE POLICY crm_negocios_dono ON crm_negocios FOR ALL TO authenticated
    USING (empresa_id = auth.uid())
    WITH CHECK (empresa_id = auth.uid()
                AND EXISTS (SELECT 1 FROM perfis p WHERE p.id = auth.uid() AND p.tipo = 'proprietario'));

REVOKE ALL ON crm_clientes, crm_negocios FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON crm_clientes, crm_negocios TO authenticated;
