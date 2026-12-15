-- ============================================================================
-- MARGENTA RECREAÇÃO - ESTRELAS SÓ PARA AS EMPRESAS
--
-- Antes: o recreador via a média e cada avaliação (empresa, estrelas, comentário).
-- Agora:
--  1. As estrelas e os comentários são vistos só pelas empresas (perfil_recreador).
--  2. O recreador só vê a PRÓPRIA MÉDIA (e quantas avaliações) depois de 10 eventos
--     confirmados (convite confirmado em evento não cancelado). Antes disso não vê nada.
--  3. Nunca vê as avaliações uma a uma (nem quem deu as estrelas).
-- Nenhum dado é apagado. Idempotente: pode rodar mais de uma vez no SQL Editor.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.minhas_avaliacoes()
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    WITH eu AS (
        SELECT pr.id,
               (SELECT COUNT(*)::int FROM convites_escala c JOIN eventos e ON e.id = c.evento_id
                 WHERE c.profissional_id = pr.id AND c.status = 'confirmado' AND e.status <> 'cancelado') AS eventos
          FROM profissionais pr WHERE pr.user_id = auth.uid()
    )
    SELECT jsonb_build_object(
        'liberado', eu.eventos >= 10,
        'eventos', eu.eventos,
        'minimo', 10,
        'total', CASE WHEN eu.eventos >= 10 THEN (SELECT COUNT(*) FROM avaliacoes_recreador a WHERE a.profissional_id = eu.id) END,
        'media', CASE WHEN eu.eventos >= 10 THEN (SELECT ROUND(AVG(a.nota)::numeric, 1) FROM avaliacoes_recreador a WHERE a.profissional_id = eu.id) END,
        'avaliacoes', '[]'::jsonb)
      FROM eu
$$;

REVOKE EXECUTE ON FUNCTION public.minhas_avaliacoes() FROM anon, public;
GRANT EXECUTE ON FUNCTION public.minhas_avaliacoes() TO authenticated;

NOTIFY pgrst, 'reload schema';
