-- ========================================================
-- MARGENTA RECREAÇÃO - ORÇAMENTO COM ITENS (funil de vendas)
-- Lista de serviços e preços de cada empresa e orçamento por festa (itens, desconto, sinal,
-- validade). Salvar o orçamento atualiza o valor e o sinal da festa e, se ainda era
-- "Novo contato", move para "Orçamento enviado".
--
-- PRIVACIDADE (LGPD): como o restante do CRM, só a empresa dona lê e escreve (RLS por empresa).
-- Nada daqui é público. Idempotente. Pré-requisito: 20261226_crm.sql a 20270106.
-- ========================================================

-- 1. Serviços e preços da empresa
CREATE TABLE IF NOT EXISTS public.crm_servicos (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    nome       TEXT NOT NULL CHECK (char_length(btrim(nome)) BETWEEN 1 AND 80),
    preco      NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (preco >= 0 AND preco <= 1000000),
    unidade    TEXT NOT NULL DEFAULT 'por festa' CHECK (char_length(btrim(unidade)) BETWEEN 1 AND 30),
    criado_em  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (empresa_id, nome)
);

-- 2. Orçamento da festa (um por negócio)
CREATE TABLE IF NOT EXISTS public.crm_orcamentos (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    negocio_id    UUID NOT NULL UNIQUE REFERENCES public.crm_negocios(id) ON DELETE CASCADE,
    itens         JSONB NOT NULL DEFAULT '[]'::jsonb
                  CHECK (jsonb_typeof(itens) = 'array' AND jsonb_array_length(itens) <= 30),
    desconto      NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (desconto >= 0),
    total         NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (total >= 0),
    validade      DATE,
    observacoes   TEXT CHECK (char_length(observacoes) <= 1000),
    enviado_em    TIMESTAMPTZ,
    criado_em     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.crm_servicos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_orcamentos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS crm_servicos_dono ON public.crm_servicos;
CREATE POLICY crm_servicos_dono ON public.crm_servicos FOR ALL TO authenticated
    USING (empresa_id = auth.uid())
    WITH CHECK (empresa_id = auth.uid()
                AND EXISTS (SELECT 1 FROM perfis p WHERE p.id = auth.uid() AND p.tipo = 'proprietario'));

DROP POLICY IF EXISTS crm_orcamentos_dono ON public.crm_orcamentos;
CREATE POLICY crm_orcamentos_dono ON public.crm_orcamentos FOR ALL TO authenticated
    USING (empresa_id = auth.uid())
    WITH CHECK (empresa_id = auth.uid()
                AND EXISTS (SELECT 1 FROM perfis p WHERE p.id = auth.uid() AND p.tipo = 'proprietario')
                AND EXISTS (SELECT 1 FROM crm_negocios n WHERE n.id = negocio_id AND n.empresa_id = auth.uid()));

REVOKE ALL ON public.crm_servicos, public.crm_orcamentos FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_servicos, public.crm_orcamentos TO authenticated;

-- Mensalidade atrasada: só leitura (a mesma regra do resto do CRM)
DROP TRIGGER IF EXISTS crm_servicos_plano ON public.crm_servicos;
CREATE TRIGGER crm_servicos_plano BEFORE INSERT OR UPDATE OR DELETE ON public.crm_servicos
    FOR EACH ROW EXECUTE FUNCTION public.trg_crm_checar_plano();
DROP TRIGGER IF EXISTS crm_orcamentos_plano ON public.crm_orcamentos;
CREATE TRIGGER crm_orcamentos_plano BEFORE INSERT OR UPDATE OR DELETE ON public.crm_orcamentos
    FOR EACH ROW EXECUTE FUNCTION public.trg_crm_checar_plano();

-- 3. Salvar o orçamento. O total é calculado AQUI (não se confia no valor da tela).
--    p_itens: [{ "nome": "Recreação Infantil", "unidade": "por festa", "preco": 300, "qtd": 2 }, ...]
--    Erros: ORCAMENTO_NEGOCIO, ORCAMENTO_ITENS, ORCAMENTO_DESCONTO, ORCAMENTO_SINAL.
--    Roda com as permissões de quem chama (RLS e plano continuam valendo).
CREATE OR REPLACE FUNCTION public.orcamento_salvar(
    p_negocio UUID, p_itens JSONB, p_desconto NUMERIC, p_sinal NUMERIC, p_validade DATE, p_obs TEXT
)
RETURNS NUMERIC
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
    v_empresa UUID := auth.uid();
    v_item JSONB;
    v_limpos JSONB := '[]'::jsonb;
    v_subtotal NUMERIC := 0;
    v_desc NUMERIC := COALESCE(p_desconto, 0);
    v_sinal NUMERIC := COALESCE(p_sinal, 0);
    v_total NUMERIC;
    v_preco NUMERIC;
    v_qtd NUMERIC;
    v_nome TEXT;
    v_un TEXT;
BEGIN
    IF v_empresa IS NULL OR NOT EXISTS (SELECT 1 FROM crm_negocios WHERE id = p_negocio AND empresa_id = v_empresa) THEN
        RAISE EXCEPTION 'ORCAMENTO_NEGOCIO';
    END IF;
    IF p_itens IS NULL OR jsonb_typeof(p_itens) <> 'array' OR jsonb_array_length(p_itens) < 1 OR jsonb_array_length(p_itens) > 30 THEN
        RAISE EXCEPTION 'ORCAMENTO_ITENS';
    END IF;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_itens) LOOP
        IF jsonb_typeof(v_item) <> 'object'
           OR jsonb_typeof(v_item->'preco') IS DISTINCT FROM 'number' OR jsonb_typeof(v_item->'qtd') IS DISTINCT FROM 'number' THEN
            RAISE EXCEPTION 'ORCAMENTO_ITENS';
        END IF;
        v_nome := btrim(COALESCE(v_item->>'nome', ''));
        v_un := COALESCE(NULLIF(btrim(COALESCE(v_item->>'unidade', '')), ''), 'por festa');
        v_preco := round((v_item->>'preco')::NUMERIC, 2);
        v_qtd := round((v_item->>'qtd')::NUMERIC, 2);
        IF char_length(v_nome) NOT BETWEEN 1 AND 80 OR char_length(v_un) > 30
           OR v_preco < 0 OR v_preco > 1000000 OR v_qtd <= 0 OR v_qtd > 1000 THEN
            RAISE EXCEPTION 'ORCAMENTO_ITENS';
        END IF;
        v_subtotal := v_subtotal + round(v_preco * v_qtd, 2);
        v_limpos := v_limpos || jsonb_build_array(jsonb_build_object('nome', v_nome, 'unidade', v_un, 'preco', v_preco, 'qtd', v_qtd));
    END LOOP;

    IF v_desc < 0 OR v_desc > v_subtotal THEN RAISE EXCEPTION 'ORCAMENTO_DESCONTO'; END IF;
    v_total := v_subtotal - v_desc;
    IF v_sinal < 0 OR v_sinal > v_total THEN RAISE EXCEPTION 'ORCAMENTO_SINAL'; END IF;

    INSERT INTO crm_orcamentos (empresa_id, negocio_id, itens, desconto, total, validade, observacoes)
    VALUES (v_empresa, p_negocio, v_limpos, v_desc, v_total, p_validade, NULLIF(left(btrim(COALESCE(p_obs, '')), 1000), ''))
    ON CONFLICT (negocio_id) DO UPDATE
        SET itens = EXCLUDED.itens, desconto = EXCLUDED.desconto, total = EXCLUDED.total,
            validade = EXCLUDED.validade, observacoes = EXCLUDED.observacoes, atualizado_em = NOW();

    -- O funil acompanha: valor e sinal da festa vêm do orçamento; "Novo contato" vira "Orçamento enviado".
    UPDATE crm_negocios
       SET valor = v_total, sinal_valor = v_sinal, pedido_novo = FALSE,
           status = CASE WHEN status = 'contato' THEN 'orcamento' ELSE status END
     WHERE id = p_negocio AND empresa_id = v_empresa;

    RETURN v_total;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.orcamento_salvar(UUID, JSONB, NUMERIC, NUMERIC, DATE, TEXT) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.orcamento_salvar(UUID, JSONB, NUMERIC, NUMERIC, DATE, TEXT) TO authenticated;
