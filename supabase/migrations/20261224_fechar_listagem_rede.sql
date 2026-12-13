-- ============================================================================
-- MARGENTA RECREAÇÃO - FECHAR A LISTAGEM DA REDE ABERTA
--
-- Antes: qualquer empresa logada conseguia listar, direto pela API, todos os recreadores
-- com "Aparecer para a rede" marcado (nome, talentos, avaliação, status).
-- Agora: a empresa só lê direto na tabela quem é da EQUIPE dela ou já foi CONVIDADO por ela.
--
-- O que continua funcionando (todas as funções abaixo são SECURITY DEFINER e não dependem
-- desta política): convidar por talento (convidar_evento / abrir_rede_evento), convidar um
-- recreador (convidar_recreador), perfil_recreador, escala_do_evento, histórico e favoritos.
-- Quem está na rede aberta continua recebendo convites por talento; só deixa de ser listável.
-- Idempotente: pode rodar mais de uma vez no SQL Editor do Supabase.
-- ============================================================================

-- "Já convidei esta pessoa em algum evento meu?"
CREATE OR REPLACE FUNCTION public.convidei_recreador(p_prof UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM convites_escala c JOIN eventos e ON e.id = c.evento_id
                    WHERE c.profissional_id = p_prof AND e.proprietario_id = auth.uid())
$$;
REVOKE EXECUTE ON FUNCTION public.convidei_recreador(UUID) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.convidei_recreador(UUID) TO authenticated;

DROP POLICY IF EXISTS prof_visiveis_empresa ON profissionais;
CREATE POLICY prof_visiveis_empresa ON profissionais FOR SELECT TO authenticated
  USING (public.sou_proprietario()
         AND (public.na_minha_equipe(id) OR public.convidei_recreador(id)));
