-- ========================================================
-- MARGENTA RECREAÇÃO - EQUIPE PRÓPRIA, FATIA 2: A EMPRESA CADASTRA O INTEGRANTE E CONVIDA PELO LINK PESSOAL
-- A empresa registra nome, WhatsApp e função de quem é da equipe dela. Cada cadastro gera um link pessoal
-- (/login/recreador?empresa=...&c=TOKEN). Quem abre o link cria a conta (ou entra) e vira membro da equipe
-- (equipe_membros, mesma regra de "Equipe fechada" do PR #59); o cadastro fica marcado como "entrou".
--
-- PRIVACIDADE (LGPD): só a empresa dona lê e escreve os cadastros (RLS). O token é de uso único e só
-- devolve nome/WhatsApp para pré-preencher o cadastro de quem recebeu o link. A empresa pode apagar o cadastro.
-- Pré-requisitos: 20270122_equipe_fechada.sql (entrar_na_equipe). Idempotente.
-- ========================================================

CREATE TABLE IF NOT EXISTS public.equipe_convites (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id      UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    nome            TEXT NOT NULL CHECK (char_length(btrim(nome)) BETWEEN 1 AND 120),
    telefone        TEXT CHECK (telefone IS NULL OR char_length(telefone) <= 30),
    funcao          TEXT CHECK (funcao IS NULL OR char_length(funcao) <= 80),
    token           TEXT NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
    profissional_id UUID REFERENCES public.profissionais(id) ON DELETE SET NULL,
    entrou_em       TIMESTAMPTZ,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_equipe_convites_empresa ON public.equipe_convites (empresa_id, criado_em);

-- Limite de 300 cadastros por empresa (contra abuso).
CREATE OR REPLACE FUNCTION public.trg_equipe_convites_limite()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF (SELECT COUNT(*) FROM equipe_convites WHERE empresa_id = NEW.empresa_id) >= 300 THEN
        RAISE EXCEPTION 'EQUIPE_CONVITES_LIMITE' USING HINT = 'Limite de 300 integrantes cadastrados.';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS equipe_convites_limite ON public.equipe_convites;
CREATE TRIGGER equipe_convites_limite BEFORE INSERT ON public.equipe_convites
    FOR EACH ROW EXECUTE FUNCTION public.trg_equipe_convites_limite();
REVOKE EXECUTE ON FUNCTION public.trg_equipe_convites_limite() FROM public, anon, authenticated;

ALTER TABLE public.equipe_convites ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS equipe_convites_dono ON public.equipe_convites;
CREATE POLICY equipe_convites_dono ON public.equipe_convites FOR ALL TO authenticated
    USING (empresa_id = auth.uid())
    WITH CHECK (empresa_id = auth.uid()
                AND EXISTS (SELECT 1 FROM perfis p WHERE p.id = auth.uid() AND p.tipo = 'proprietario'));
REVOKE ALL ON public.equipe_convites FROM anon, authenticated;
-- A empresa não troca token nem vínculo à mão: só nome, telefone e função.
GRANT SELECT, INSERT, DELETE ON public.equipe_convites TO authenticated;
GRANT UPDATE (nome, telefone, funcao) ON public.equipe_convites TO authenticated;

-- Quem recebeu o link (ainda sem conta, por isso anon): confere a empresa e pré-preenche nome/WhatsApp.
CREATE OR REPLACE FUNCTION public.convite_equipe_info(p_token TEXT)
RETURNS TABLE(empresa_id UUID, empresa_nome TEXT, nome TEXT, telefone TEXT, usado BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT c.empresa_id, public.nome_empresa_convite(c.empresa_id), c.nome, c.telefone, c.profissional_id IS NOT NULL
      FROM equipe_convites c
     WHERE c.token = p_token AND char_length(p_token) >= 32
$$;

-- Recreador logado usa o link pessoal: entra na equipe e o cadastro é marcado como "entrou". Uso único.
CREATE OR REPLACE FUNCTION public.vincular_convite_equipe(p_token TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
    v_prof UUID := public.meu_profissional_id();
    v_c equipe_convites%ROWTYPE;
    v_nome TEXT;
BEGIN
    IF v_prof IS NULL THEN RAISE EXCEPTION 'SO_RECREADOR'; END IF;
    SELECT * INTO v_c FROM equipe_convites WHERE token = p_token AND char_length(p_token) >= 32 FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'LINK_EQUIPE_INVALIDO'; END IF;
    IF v_c.profissional_id IS NOT NULL AND v_c.profissional_id <> v_prof THEN RAISE EXCEPTION 'LINK_EQUIPE_USADO'; END IF;
    v_nome := public.entrar_na_equipe(v_c.empresa_id);
    UPDATE equipe_convites SET profissional_id = v_prof, entrou_em = COALESCE(entrou_em, NOW()) WHERE id = v_c.id;
    RETURN v_nome;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.convite_equipe_info(TEXT), public.vincular_convite_equipe(TEXT) FROM public;
GRANT EXECUTE ON FUNCTION public.convite_equipe_info(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vincular_convite_equipe(TEXT) TO authenticated;
