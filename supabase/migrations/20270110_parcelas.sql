-- ========================================================
-- MARGENTA RECREAÇÃO - PARCELAS DO SALDO DA FESTA (funil de vendas)
-- O dono divide o saldo (valor da festa menos o sinal) em parcelas com data de vencimento,
-- marca cada uma como paga e o funil lembra de cobrar. O sistema só registra: o pagamento
-- acontece fora (Pix, dinheiro, cartão da empresa).
--
-- PRIVACIDADE (LGPD): como o resto do CRM, só a empresa dona lê (RLS). Nada é público.
-- Escrita só pelas funções abaixo, que conferem dono, mensalidade e a soma das parcelas.
-- Pré-requisito: 20270109_pix_empresa.sql. Idempotente.
-- ========================================================

ALTER TABLE public.crm_negocios
    ADD COLUMN IF NOT EXISTS parcelas_pagas NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (parcelas_pagas >= 0);

CREATE TABLE IF NOT EXISTS public.crm_parcelas (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    negocio_id UUID NOT NULL REFERENCES public.crm_negocios(id) ON DELETE CASCADE,
    numero     INTEGER NOT NULL CHECK (numero BETWEEN 1 AND 36),
    valor      NUMERIC(10,2) NOT NULL CHECK (valor > 0),
    vence_em   DATE NOT NULL,
    pago_em    DATE,
    UNIQUE (negocio_id, numero)
);
CREATE INDEX IF NOT EXISTS crm_parcelas_empresa_idx ON public.crm_parcelas (empresa_id, vence_em);

ALTER TABLE public.crm_parcelas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_parcelas_dono ON public.crm_parcelas;
CREATE POLICY crm_parcelas_dono ON public.crm_parcelas FOR SELECT TO authenticated USING (empresa_id = auth.uid());
REVOKE ALL ON public.crm_parcelas FROM anon, authenticated;
GRANT SELECT ON public.crm_parcelas TO authenticated;

-- Define (ou refaz) as parcelas do saldo. Lista vazia apaga as parcelas.
-- p_parcelas: [{ "valor": 300, "vence_em": "2027-01-10" }, ...]
-- Erros: PARCELAS_NEGOCIO, PARCELAS_LISTA, PARCELAS_SOMA, PARCELAS_JA_PAGAS, CRM_PLANO_ATRASADO.
CREATE OR REPLACE FUNCTION public.parcelas_definir(p_negocio UUID, p_parcelas JSONB)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_empresa UUID := auth.uid();
    n crm_negocios;
    v_item JSONB;
    v_valor NUMERIC;
    v_data DATE;
    v_soma NUMERIC := 0;
    v_num INTEGER := 0;
BEGIN
    IF v_empresa IS NULL THEN RAISE EXCEPTION 'PARCELAS_NEGOCIO'; END IF;
    SELECT * INTO n FROM crm_negocios WHERE id = p_negocio AND empresa_id = v_empresa FOR UPDATE;
    IF NOT FOUND OR n.status = 'perdido' THEN RAISE EXCEPTION 'PARCELAS_NEGOCIO'; END IF;
    IF NOT public.crm_pode_editar(v_empresa) THEN RAISE EXCEPTION 'CRM_PLANO_ATRASADO'; END IF;
    IF p_parcelas IS NULL OR jsonb_typeof(p_parcelas) <> 'array' OR jsonb_array_length(p_parcelas) > 36 THEN
        RAISE EXCEPTION 'PARCELAS_LISTA';
    END IF;
    IF EXISTS (SELECT 1 FROM crm_parcelas WHERE negocio_id = p_negocio AND pago_em IS NOT NULL) THEN
        RAISE EXCEPTION 'PARCELAS_JA_PAGAS';
    END IF;

    DELETE FROM crm_parcelas WHERE negocio_id = p_negocio;
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_parcelas) LOOP
        IF jsonb_typeof(v_item) <> 'object' OR jsonb_typeof(v_item->'valor') IS DISTINCT FROM 'number'
           OR jsonb_typeof(v_item->'vence_em') IS DISTINCT FROM 'string' THEN
            RAISE EXCEPTION 'PARCELAS_LISTA';
        END IF;
        BEGIN
            v_data := (v_item->>'vence_em')::DATE;
        EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'PARCELAS_LISTA';
        END;
        v_valor := round((v_item->>'valor')::NUMERIC, 2);
        IF v_valor <= 0 OR v_valor > 1000000 THEN RAISE EXCEPTION 'PARCELAS_LISTA'; END IF;
        v_num := v_num + 1;
        v_soma := v_soma + v_valor;
        INSERT INTO crm_parcelas (empresa_id, negocio_id, numero, valor, vence_em) VALUES (v_empresa, p_negocio, v_num, v_valor, v_data);
    END LOOP;

    IF v_num > 0 AND v_soma <> GREATEST(n.valor - n.sinal_valor, 0) THEN RAISE EXCEPTION 'PARCELAS_SOMA'; END IF;
    UPDATE crm_negocios SET parcelas_pagas = 0, saldo_pago = FALSE WHERE id = p_negocio;
END;
$$;

-- Marca uma parcela como paga (hoje) ou desfaz. Quando todas estão pagas, o saldo da festa fica pago.
CREATE OR REPLACE FUNCTION public.parcela_marcar(p_parcela UUID, p_paga BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_empresa UUID := auth.uid();
    v_negocio UUID;
BEGIN
    IF v_empresa IS NULL THEN RAISE EXCEPTION 'PARCELAS_NEGOCIO'; END IF;
    SELECT negocio_id INTO v_negocio FROM crm_parcelas WHERE id = p_parcela AND empresa_id = v_empresa;
    IF NOT FOUND THEN RAISE EXCEPTION 'PARCELAS_NEGOCIO'; END IF;
    IF NOT public.crm_pode_editar(v_empresa) THEN RAISE EXCEPTION 'CRM_PLANO_ATRASADO'; END IF;
    PERFORM 1 FROM crm_negocios WHERE id = v_negocio FOR UPDATE;
    UPDATE crm_parcelas SET pago_em = CASE WHEN p_paga THEN public.hoje_br() END WHERE id = p_parcela;
    UPDATE crm_negocios n
       SET parcelas_pagas = COALESCE((SELECT SUM(valor) FROM crm_parcelas WHERE negocio_id = v_negocio AND pago_em IS NOT NULL), 0),
           saldo_pago = NOT EXISTS (SELECT 1 FROM crm_parcelas WHERE negocio_id = v_negocio AND pago_em IS NULL)
     WHERE n.id = v_negocio;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.parcelas_definir(UUID, JSONB), public.parcela_marcar(UUID, BOOLEAN) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.parcelas_definir(UUID, JSONB), public.parcela_marcar(UUID, BOOLEAN) TO authenticated;
