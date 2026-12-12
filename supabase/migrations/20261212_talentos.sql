-- ========================================================
-- MARGENTA RECREAÇÃO - TALENTOS
-- Lista de talentos/funções (padrão + criados pelas empresas)
-- e evento pedindo vários talentos. Pré-requisito: 20261212_rls.sql
-- ========================================================

CREATE TABLE IF NOT EXISTS talentos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nome VARCHAR(100) NOT NULL CHECK (length(trim(nome)) BETWEEN 2 AND 100),
    criado_por UUID REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(), -- NULL = padrão Margenta
    criado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS talentos_nome_unico ON talentos (lower(trim(nome)));

-- Talentos padrão + os que já existem nas fichas e eventos
INSERT INTO talentos (nome, criado_por)
SELECT DISTINCT trim(t), NULL::uuid FROM (
    SELECT unnest(ARRAY['Recreação Geral', 'Pintura Facial', 'Escultura em Balões', 'Mágico']) AS t
    UNION SELECT unnest(especialidades) FROM profissionais
    UNION SELECT perfil_exigido FROM eventos
) x
WHERE t IS NOT NULL AND length(trim(t)) >= 2
ON CONFLICT ((lower(trim(nome)))) DO NOTHING;

-- Evento pode pedir vários talentos
ALTER TABLE eventos ADD COLUMN IF NOT EXISTS talentos_exigidos TEXT[] NOT NULL DEFAULT '{}';
UPDATE eventos SET talentos_exigidos = ARRAY[perfil_exigido]
WHERE talentos_exigidos = '{}' AND perfil_exigido IS NOT NULL AND perfil_exigido <> '';

-- Busca rápida de recreadores por talento
CREATE INDEX IF NOT EXISTS idx_profissionais_especialidades ON profissionais USING GIN (especialidades);

-- Segurança: qualquer um lê a lista (a tela de cadastro é pública);
-- só empresas logadas criam talentos novos.
ALTER TABLE talentos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS talentos_leitura ON talentos;
CREATE POLICY talentos_leitura ON talentos FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS talentos_empresa_cria ON talentos;
CREATE POLICY talentos_empresa_cria ON talentos FOR INSERT TO authenticated
  WITH CHECK (public.sou_proprietario() AND criado_por = auth.uid());

REVOKE ALL ON talentos FROM anon, authenticated;
GRANT SELECT ON talentos TO anon, authenticated;
GRANT INSERT ON talentos TO authenticated;
