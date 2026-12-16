-- ========================================================
-- MARGENTA RECREAÇÃO - SININHO DE NOTIFICAÇÕES: LIDO E NÃO LIDO NO BANCO
-- Os lembretes continuam sendo calculados a partir das festas, clientes, parcelas etc. Esta tabela
-- guarda só QUAIS a empresa já leu (e quando), para valer em todos os aparelhos. Um lembrete lido some
-- da lista 24 horas depois (regra aplicada na tela).
-- Só a empresa dona lê e escreve (RLS). Marcar como lido não depende do plano em dia.
-- Pré-requisito: 20270113_ajuste_negociando.sql. Idempotente.
-- ========================================================

CREATE TABLE IF NOT EXISTS public.crm_notificacoes_lidas (
    empresa_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    chave      TEXT NOT NULL CHECK (char_length(chave) BETWEEN 1 AND 120),
    lido_em    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (empresa_id, chave)
);

ALTER TABLE public.crm_notificacoes_lidas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_notificacoes_lidas_dono ON public.crm_notificacoes_lidas;
CREATE POLICY crm_notificacoes_lidas_dono ON public.crm_notificacoes_lidas FOR ALL TO authenticated
    USING (empresa_id = auth.uid())
    WITH CHECK (empresa_id = auth.uid()
                AND EXISTS (SELECT 1 FROM perfis p WHERE p.id = auth.uid() AND p.tipo = 'proprietario'));
REVOKE ALL ON public.crm_notificacoes_lidas FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_notificacoes_lidas TO authenticated;
