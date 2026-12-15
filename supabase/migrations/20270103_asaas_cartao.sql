-- ========================================================
-- Pagamento da mensalidade por CARTÃO (Asaas, assinatura recorrente de R$ 155).
-- O PIX continua direto na chave da Margenta, com conferência manual (R$ 150).
-- O cartão é digitado na página do Asaas (nunca passa pelo nosso servidor).
-- As funções abaixo só podem ser chamadas pelo servidor (service role), nunca pelo navegador.
-- Idempotente.
-- ========================================================

-- Pagamentos do Asaas já processados (o Asaas pode reenviar o mesmo aviso).
CREATE TABLE IF NOT EXISTS asaas_pagamentos (
    pagamento_id TEXT PRIMARY KEY,
    empresa_id   UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    valor        NUMERIC(10,2),
    criado_em    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE asaas_pagamentos ENABLE ROW LEVEL SECURITY; -- sem políticas: só o servidor acessa
REVOKE ALL ON asaas_pagamentos FROM anon, authenticated;

-- Guarda a assinatura criada no Asaas para a empresa.
CREATE OR REPLACE FUNCTION public.asaas_registrar_assinatura(p_empresa UUID, p_assinatura TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    INSERT INTO assinaturas (empresa_id) VALUES (p_empresa) ON CONFLICT (empresa_id) DO NOTHING;
    UPDATE assinaturas
       SET provedor = 'asaas', provedor_assinatura_id = p_assinatura, atualizado_em = NOW()
     WHERE empresa_id = p_empresa;
END;
$$;

-- Cartão aprovado: libera 1 mês a partir do vencimento atual (ou de hoje, se já venceu).
-- Só vale se a cobrança pertence à assinatura registrada da empresa. Retorna false se já processada.
CREATE OR REPLACE FUNCTION public.asaas_confirmar_pagamento(
    p_empresa UUID, p_assinatura TEXT, p_pagamento TEXT, p_valor NUMERIC)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE linhas INTEGER;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM assinaturas WHERE empresa_id = p_empresa AND provedor_assinatura_id = p_assinatura) THEN
        RAISE EXCEPTION 'ASSINATURA_DESCONHECIDA';
    END IF;
    INSERT INTO asaas_pagamentos (pagamento_id, empresa_id, valor) VALUES (p_pagamento, p_empresa, p_valor)
    ON CONFLICT (pagamento_id) DO NOTHING;
    GET DIAGNOSTICS linhas = ROW_COUNT;
    IF linhas = 0 THEN RETURN FALSE; END IF;
    UPDATE assinaturas
       SET status = 'ativa',
           proximo_vencimento = (GREATEST(COALESCE(proximo_vencimento, public.hoje_br()), public.hoje_br())
                                 + interval '1 month')::date,
           atrasada_desde = NULL,
           pagamento_informado_em = NULL,
           atualizado_em = NOW()
     WHERE empresa_id = p_empresa;
    RETURN TRUE;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.asaas_registrar_assinatura(UUID, TEXT),
  public.asaas_confirmar_pagamento(UUID, TEXT, TEXT, NUMERIC) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_registrar_assinatura(UUID, TEXT),
  public.asaas_confirmar_pagamento(UUID, TEXT, TEXT, NUMERIC) TO service_role;
GRANT SELECT, INSERT ON public.asaas_pagamentos TO service_role;
