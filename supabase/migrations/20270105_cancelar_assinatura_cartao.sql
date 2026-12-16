-- ========================================================
-- Cancelamento da assinatura no cartão pelo próprio cliente (botão "Cancelar assinatura").
-- A rota /api/asaas/cancelar encerra a assinatura no Asaas e chama asaas_marcar_cancelada.
-- O acesso continua até o fim do período já pago (proximo_vencimento); depois o status
-- vira 'cancelada' (e não 'atrasada'), sem nova cobrança. Idempotente.
-- ========================================================

ALTER TABLE assinaturas ADD COLUMN IF NOT EXISTS cancelada_em TIMESTAMPTZ;

-- Marca o cancelamento. Só o servidor (service role) chama.
CREATE OR REPLACE FUNCTION public.asaas_marcar_cancelada(p_empresa UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    UPDATE assinaturas
       SET cancelada_em = COALESCE(cancelada_em, NOW()),
           -- sem período pago em aberto: encerra já
           status = CASE WHEN status = 'ativa' AND (proximo_vencimento IS NULL OR proximo_vencimento < public.hoje_br())
                         THEN 'cancelada' ELSE status END,
           atualizado_em = NOW()
     WHERE empresa_id = p_empresa;
END;
$$;

-- Nova assinatura no cartão (assinar de novo depois de cancelar) limpa o cancelamento.
CREATE OR REPLACE FUNCTION public.asaas_registrar_assinatura(p_empresa UUID, p_assinatura TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    INSERT INTO assinaturas (empresa_id) VALUES (p_empresa) ON CONFLICT (empresa_id) DO NOTHING;
    UPDATE assinaturas
       SET provedor = 'asaas', provedor_assinatura_id = p_assinatura, cancelada_em = NULL, atualizado_em = NOW()
     WHERE empresa_id = p_empresa;
END;
$$;

-- Vencimento: quem cancelou vira 'cancelada'; quem não pagou continua 'atrasada'.
CREATE OR REPLACE FUNCTION public.vencer_assinaturas()
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n INTEGER; m INTEGER;
BEGIN
    UPDATE assinaturas
       SET status = 'cancelada', atualizado_em = NOW()
     WHERE status = 'ativa' AND cancelada_em IS NOT NULL
       AND proximo_vencimento IS NOT NULL AND proximo_vencimento < public.hoje_br();
    GET DIAGNOSTICS m = ROW_COUNT;
    UPDATE assinaturas
       SET status = 'atrasada',
           atrasada_desde = COALESCE(atrasada_desde, proximo_vencimento + 1),
           atualizado_em = NOW()
     WHERE status = 'ativa' AND proximo_vencimento IS NOT NULL AND proximo_vencimento < public.hoje_br();
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n + m;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.asaas_marcar_cancelada(UUID) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_marcar_cancelada(UUID) TO service_role;
