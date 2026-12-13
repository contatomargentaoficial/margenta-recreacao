-- CORREÇÃO: a empresa voltar a ler a própria assinatura.
-- Em produção a tabela estava sem SELECT para "authenticated" (a RLS assinatura_propria já
-- limita cada empresa à própria linha). Sem o grant, o painel caía em "Teste grátis".
GRANT SELECT ON public.assinaturas TO authenticated;
