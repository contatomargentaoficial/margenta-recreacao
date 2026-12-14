-- CRM: ficha da festa (segmento, serviços, condição de pagamento, tema e homenageado).
-- Só adiciona colunas opcionais em crm_negocios; nada muda para os dados existentes.
ALTER TABLE crm_negocios
    ADD COLUMN IF NOT EXISTS segmento TEXT CHECK (char_length(segmento) <= 40),
    ADD COLUMN IF NOT EXISTS servicos TEXT[] NOT NULL DEFAULT '{}' CHECK (cardinality(servicos) <= 10),
    ADD COLUMN IF NOT EXISTS condicao_pagto TEXT CHECK (char_length(condicao_pagto) <= 40),
    ADD COLUMN IF NOT EXISTS tema TEXT CHECK (char_length(tema) <= 80),
    -- Quem é o centro da festa: aniversariante, noivos, turma, empresa...
    ADD COLUMN IF NOT EXISTS homenageado TEXT CHECK (char_length(homenageado) <= 80),
    -- Só faz sentido para aniversário (a tela só mostra nesse segmento). Opcional.
    ADD COLUMN IF NOT EXISTS homenageado_nasc DATE;
