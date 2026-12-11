-- ========================================================
-- MARGENTA RECREAÇÃO - SCHEMA DE BANCO DE DADOS (SUPABASE/POSTGRES)
-- 100% Gratuito, Seguro e Escalável
-- ========================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Tabela de Profissionais / Freelancers Recreadores
CREATE TABLE IF NOT EXISTS profissionais (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    nome VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    telefone VARCHAR(50) NOT NULL,
    pix_chave VARCHAR(255),
    especialidades TEXT[] DEFAULT '{}', -- Ex: ['Pintura Facial', 'Balões', 'Mágico', 'Recreação Infantil']
    avaliacao DECIMAL(3,2) DEFAULT 5.00,
    status VARCHAR(20) DEFAULT 'ativo', -- 'ativo', 'indisponivel'
    criado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. Tabela de Eventos (Criados pelo Proprietário)
CREATE TABLE IF NOT EXISTS eventos (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    titulo VARCHAR(255) NOT NULL,
    cliente VARCHAR(255) NOT NULL,
    data_evento DATE NOT NULL,
    hora_inicio TIME NOT NULL,
    hora_fim TIME NOT NULL,
    localizacao TEXT NOT NULL,
    valor_cache DECIMAL(10,2) NOT NULL,
    perfil_exigido VARCHAR(100) NOT NULL,
    vagas_totais INT NOT NULL DEFAULT 1,
    vagas_confirmadas INT NOT NULL DEFAULT 0,
    status VARCHAR(20) DEFAULT 'aberto', -- 'aberto', 'preenchido', 'cancelado', 'finalizado'
    observacoes TEXT,
    criado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. Tabela de Escala / Convites aos Freelancers
CREATE TABLE IF NOT EXISTS convites_escala (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    evento_id UUID REFERENCES eventos(id) ON DELETE CASCADE,
    profissional_id UUID REFERENCES profissionais(id) ON DELETE CASCADE,
    status VARCHAR(20) DEFAULT 'pendente', -- 'pendente', 'confirmado', 'recusado'
    enviado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    respondido_em TIMESTAMP WITH TIME ZONE,
    CONSTRAINT unq_evento_profissional UNIQUE (evento_id, profissional_id)
);

-- Index para buscas rápidas por status e data
CREATE INDEX IF NOT EXISTS idx_eventos_data ON eventos(data_evento);
CREATE INDEX IF NOT EXISTS idx_convites_status ON convites_escala(status);

-- Seed Data (Dados de Exemplo para Demonstração Inicial)
INSERT INTO profissionais (id, nome, email, telefone, pix_chave, especialidades, avaliacao)
VALUES
  ('a1111111-1111-1111-1111-111111111111', 'Lucas Silva', 'lucas@margenta.app', '(11) 98888-1111', 'lucas@pix', ARRAY['Pintura Facial', 'Escultura em Balões'], 4.9),
  ('a2222222-2222-2222-2222-222222222222', 'Mariana Costa', 'mariana@margenta.app', '(11) 98888-2222', 'mariana@pix', ARRAY['Recreação Geral', 'Mágico'], 5.0),
  ('a3333333-3333-3333-3333-333333333333', 'Gabriel Santos', 'gabriel@margenta.app', '(11) 98888-3333', 'gabriel@pix', ARRAY['Escultura em Balões', 'Jogos de Quadra'], 4.8)
ON CONFLICT (email) DO NOTHING;
