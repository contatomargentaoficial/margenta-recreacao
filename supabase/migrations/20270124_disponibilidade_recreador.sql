-- ========================================================
-- MARGENTA RECREAÇÃO - DISPONIBILIDADE DO RECREADOR (equipe própria, fatia 1)
-- O recreador marca, no app, os dias em que está disponível ou indisponível. Dia sem marca = "não informado".
-- A marca é só um aviso para a empresa: NÃO impede convite nem confirmação.
--
-- PRIVACIDADE: o recreador lê e escreve só as próprias marcas (RLS). A empresa só vê as marcas de quem já é visível
-- para ela (equipe dela ou convidado em festa dela, respeitando "Equipe fechada") e só por disponibilidade_do_dia().
-- Pré-requisitos: 20261212_rls.sql (meu_profissional_id), 20270122_equipe_fechada.sql (visivel_para). Idempotente.
-- ========================================================

CREATE TABLE IF NOT EXISTS public.disponibilidade_recreador (
    profissional_id UUID NOT NULL REFERENCES public.profissionais(id) ON DELETE CASCADE,
    dia             DATE NOT NULL CHECK (dia >= DATE '2000-01-01' AND dia <= DATE '2100-12-31'),
    status          TEXT NOT NULL CHECK (status IN ('disponivel', 'indisponivel')),
    atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (profissional_id, dia)
);

-- Limite de 800 dias marcados por recreador (contra abuso).
CREATE OR REPLACE FUNCTION public.trg_disponibilidade_limite()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF (SELECT COUNT(*) FROM disponibilidade_recreador WHERE profissional_id = NEW.profissional_id) >= 800 THEN
        RAISE EXCEPTION 'DISPONIBILIDADE_LIMITE' USING HINT = 'Limite de 800 dias marcados.';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS disponibilidade_limite ON public.disponibilidade_recreador;
CREATE TRIGGER disponibilidade_limite BEFORE INSERT ON public.disponibilidade_recreador
    FOR EACH ROW EXECUTE FUNCTION public.trg_disponibilidade_limite();
REVOKE EXECUTE ON FUNCTION public.trg_disponibilidade_limite() FROM public, anon, authenticated;

ALTER TABLE public.disponibilidade_recreador ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS disponibilidade_recreador_dono ON public.disponibilidade_recreador;
CREATE POLICY disponibilidade_recreador_dono ON public.disponibilidade_recreador FOR ALL TO authenticated
    USING (profissional_id = public.meu_profissional_id())
    WITH CHECK (profissional_id = public.meu_profissional_id());
REVOKE ALL ON public.disponibilidade_recreador FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.disponibilidade_recreador TO authenticated;

-- Empresa: quem marcou disponibilidade em um dia. Só gente já visível para ela (equipe ou convidada em festa dela).
CREATE OR REPLACE FUNCTION public.disponibilidade_do_dia(p_dia DATE)
RETURNS TABLE(profissional_id UUID, status TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT d.profissional_id, d.status
      FROM disponibilidade_recreador d
     WHERE d.dia = p_dia
       AND EXISTS (SELECT 1 FROM perfis p WHERE p.id = auth.uid() AND p.tipo = 'proprietario')
       AND public.visivel_para(auth.uid(), d.profissional_id)
       AND (EXISTS (SELECT 1 FROM equipe_membros m WHERE m.empresa_id = auth.uid() AND m.profissional_id = d.profissional_id)
            OR EXISTS (SELECT 1 FROM convites_escala c JOIN eventos e ON e.id = c.evento_id
                        WHERE e.proprietario_id = auth.uid() AND c.profissional_id = d.profissional_id))
$$;
REVOKE EXECUTE ON FUNCTION public.disponibilidade_do_dia(DATE) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.disponibilidade_do_dia(DATE) TO authenticated;
