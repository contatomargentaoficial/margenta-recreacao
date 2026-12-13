-- ============================================================================
-- MARGENTA RECREAÇÃO - PERFIL PÚBLICO DO RECREADOR (apresentação + avaliações)
--
--  1. Apresentação curta (até 300 caracteres), escrita pelo recreador.
--  2. Avaliação da empresa (nota 1 a 5 + comentário). Só avalia quem teve o recreador
--     CONFIRMADO em um evento que já aconteceu; uma avaliação por empresa (editável).
--     Média e comentários são vistos por todas as empresas e pelo próprio recreador.
--  3. Perfil pelo banco (perfil_recreador): devolve só nome, talentos, apresentação e
--     avaliações. Telefone, PIX e e-mail NUNCA saem por aqui.
--  A nota interna/favorito (empresa_recreador_notas) continua separada e privada.
-- Idempotente: pode rodar mais de uma vez no SQL Editor do Supabase.
-- ============================================================================

ALTER TABLE profissionais ADD COLUMN IF NOT EXISTS apresentacao TEXT;
ALTER TABLE profissionais DROP CONSTRAINT IF EXISTS profissionais_apresentacao_len;
ALTER TABLE profissionais ADD CONSTRAINT profissionais_apresentacao_len
    CHECK (apresentacao IS NULL OR length(apresentacao) <= 300);

-- ---------- AVALIAÇÕES (só por função: ninguém lê nem escreve direto) ----------
CREATE TABLE IF NOT EXISTS avaliacoes_recreador (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id      UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    profissional_id UUID NOT NULL REFERENCES profissionais(id) ON DELETE CASCADE,
    nota            SMALLINT NOT NULL CHECK (nota BETWEEN 1 AND 5),
    comentario      TEXT CHECK (comentario IS NULL OR length(comentario) <= 500),
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (empresa_id, profissional_id)
);
CREATE INDEX IF NOT EXISTS idx_avaliacoes_profissional ON avaliacoes_recreador(profissional_id);
ALTER TABLE avaliacoes_recreador ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON avaliacoes_recreador FROM anon, authenticated;

-- Trabalhou e o evento já passou?
CREATE OR REPLACE FUNCTION public.pode_avaliar(p_empresa UUID, p_prof UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM convites_escala c JOIN eventos e ON e.id = c.evento_id
                    WHERE e.proprietario_id = p_empresa AND c.profissional_id = p_prof
                      AND c.status = 'confirmado' AND e.status <> 'cancelado'
                      AND e.data_evento < public.hoje_br())
$$;

-- A empresa enxerga o perfil de quem está aberto na rede, é da equipe dela ou já foi
-- convidado por ela (não dá para "caçar" quem fechou o perfil).
CREATE OR REPLACE FUNCTION public.posso_ver_perfil(p_prof UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT public.sou_proprietario() AND EXISTS (
        SELECT 1 FROM profissionais pr
         WHERE pr.id = p_prof AND pr.user_id IS NOT NULL
           AND (pr.disponivel_rede IS TRUE
                OR public.na_minha_equipe(pr.id)
                OR EXISTS (SELECT 1 FROM convites_escala c JOIN eventos e ON e.id = c.evento_id
                            WHERE c.profissional_id = pr.id AND e.proprietario_id = auth.uid()))
    )
$$;

-- ---------- PERFIL PARA A EMPRESA ----------
CREATE OR REPLACE FUNCTION public.perfil_recreador(p_prof UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v JSONB;
BEGIN
    IF NOT public.posso_ver_perfil(p_prof) THEN RAISE EXCEPTION 'RECREADOR_NAO_ENCONTRADO'; END IF;
    SELECT jsonb_build_object(
        'id', pr.id,
        'nome', pr.nome,
        'especialidades', COALESCE(to_jsonb(pr.especialidades), '[]'::jsonb),
        'apresentacao', pr.apresentacao,
        'total', (SELECT COUNT(*) FROM avaliacoes_recreador a WHERE a.profissional_id = pr.id),
        'media', (SELECT ROUND(AVG(a.nota)::numeric, 1) FROM avaliacoes_recreador a WHERE a.profissional_id = pr.id),
        'pode_avaliar', public.pode_avaliar(auth.uid(), pr.id),
        'minha_avaliacao', (SELECT jsonb_build_object('nota', a.nota, 'comentario', a.comentario)
                              FROM avaliacoes_recreador a WHERE a.profissional_id = pr.id AND a.empresa_id = auth.uid()),
        'avaliacoes', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                       'empresa', COALESCE(p.empresa_nome, p.nome), 'nota', a.nota,
                       'comentario', a.comentario, 'data', a.atualizado_em,
                       'minha', a.empresa_id = auth.uid())
                     ORDER BY a.atualizado_em DESC)
              FROM avaliacoes_recreador a LEFT JOIN perfis p ON p.id = a.empresa_id
             WHERE a.profissional_id = pr.id), '[]'::jsonb)
    ) INTO v FROM profissionais pr WHERE pr.id = p_prof;
    RETURN v;
END;
$$;

CREATE OR REPLACE FUNCTION public.avaliar_recreador(p_prof UUID, p_nota INTEGER, p_comentario TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_com TEXT := NULLIF(trim(COALESCE(p_comentario, '')), '');
BEGIN
    IF NOT public.sou_proprietario() THEN RAISE EXCEPTION 'Apenas empresas'; END IF;
    IF p_nota IS NULL OR p_nota NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION 'NOTA_INVALIDA'; END IF;
    IF length(COALESCE(v_com, '')) > 500 THEN RAISE EXCEPTION 'COMENTARIO_GRANDE'; END IF;
    IF NOT public.pode_avaliar(auth.uid(), p_prof) THEN RAISE EXCEPTION 'NAO_PODE_AVALIAR'; END IF;
    INSERT INTO avaliacoes_recreador (empresa_id, profissional_id, nota, comentario)
    VALUES (auth.uid(), p_prof, p_nota, v_com)
    ON CONFLICT (empresa_id, profissional_id)
    DO UPDATE SET nota = p_nota, comentario = v_com, atualizado_em = NOW();
END;
$$;

CREATE OR REPLACE FUNCTION public.remover_avaliacao(p_prof UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.sou_proprietario() THEN RAISE EXCEPTION 'Apenas empresas'; END IF;
    DELETE FROM avaliacoes_recreador WHERE empresa_id = auth.uid() AND profissional_id = p_prof;
END;
$$;

-- ---------- AVALIAÇÕES PARA O PRÓPRIO RECREADOR ----------
CREATE OR REPLACE FUNCTION public.minhas_avaliacoes()
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT jsonb_build_object(
        'total', COUNT(a.id),
        'media', ROUND(AVG(a.nota)::numeric, 1),
        'avaliacoes', COALESCE(jsonb_agg(jsonb_build_object(
            'empresa', COALESCE(p.empresa_nome, p.nome), 'nota', a.nota,
            'comentario', a.comentario, 'data', a.atualizado_em) ORDER BY a.atualizado_em DESC)
            FILTER (WHERE a.id IS NOT NULL), '[]'::jsonb))
      FROM profissionais pr
      LEFT JOIN avaliacoes_recreador a ON a.profissional_id = pr.id
      LEFT JOIN perfis p ON p.id = a.empresa_id
     WHERE pr.user_id = auth.uid()
$$;

-- ---------- ESCALA DO EVENTO: devolve o id do recreador (para o link do nome) ----------
DROP FUNCTION IF EXISTS public.escala_do_evento(UUID);
CREATE FUNCTION public.escala_do_evento(p_evento UUID)
RETURNS TABLE (convite_id UUID, status TEXT, respondido_em TIMESTAMPTZ, aviso TEXT,
               nome TEXT, especialidades TEXT[], telefone TEXT, da_minha_equipe BOOLEAN, pix_chave TEXT,
               talento TEXT, profissional_id UUID)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.evento_e_meu(p_evento) THEN RAISE EXCEPTION 'EVENTO_NAO_ENCONTRADO'; END IF;
    RETURN QUERY
    SELECT c.id, c.status::text, c.respondido_em, c.aviso,
           pr.nome::text, pr.especialidades,
           CASE WHEN c.status = 'confirmado' OR public.na_minha_equipe(pr.id) THEN pr.telefone::text END,
           public.na_minha_equipe(pr.id),
           CASE WHEN c.status = 'confirmado' THEN pr.pix_chave::text END,
           c.talento, pr.id
      FROM convites_escala c
      JOIN profissionais pr ON pr.id = c.profissional_id
     WHERE c.evento_id = p_evento
     ORDER BY CASE c.status WHEN 'confirmado' THEN 0 WHEN 'pendente' THEN 1 ELSE 2 END, pr.nome;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.pode_avaliar(UUID, UUID), public.posso_ver_perfil(UUID),
  public.perfil_recreador(UUID), public.avaliar_recreador(UUID, INTEGER, TEXT), public.remover_avaliacao(UUID),
  public.minhas_avaliacoes(), public.escala_do_evento(UUID) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.perfil_recreador(UUID), public.avaliar_recreador(UUID, INTEGER, TEXT),
  public.remover_avaliacao(UUID), public.minhas_avaliacoes(), public.escala_do_evento(UUID) TO authenticated;
-- pode_avaliar e posso_ver_perfil são auxiliares: não ficam expostas à API
REVOKE EXECUTE ON FUNCTION public.pode_avaliar(UUID, UUID), public.posso_ver_perfil(UUID) FROM authenticated;
