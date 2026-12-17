-- Equipe: recreadores que NÃO confirmaram (ou precisam reconfirmar, ex.: a data da festa mudou) em festa que já
-- aconteceu ou é hoje. Não entram em "a pagar" (que só conta confirmados), mas a empresa precisa vê-los.
-- Só leitura; não altera nada. Idempotente.
CREATE OR REPLACE FUNCTION public.equipe_aguardando()
RETURNS TABLE (evento_id UUID, titulo TEXT, data_evento DATE, profissional_id UUID, nome TEXT, talento TEXT, aviso TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT e.id, e.titulo::text, e.data_evento, pr.id, pr.nome::text, c.talento::text, c.aviso::text
    FROM convites_escala c
    JOIN eventos e ON e.id = c.evento_id
    JOIN profissionais pr ON pr.id = c.profissional_id
   WHERE e.proprietario_id = auth.uid() AND c.status = 'pendente'
     AND e.status IS DISTINCT FROM 'cancelado'
     AND e.data_evento <= public.hoje_br() AND e.data_evento >= public.hoje_br() - 400
$$;
REVOKE EXECUTE ON FUNCTION public.equipe_aguardando() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.equipe_aguardando() TO authenticated;
