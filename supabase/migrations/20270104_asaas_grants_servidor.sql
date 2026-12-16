-- O servidor (service_role) precisa LER estas tabelas para criar a assinatura no cartão
-- (/api/asaas/assinar). Sem isto a rota respondia "apenas_empresas" mesmo para empresas.
-- Idempotente (aplicar em produção só com a aprovação do Leandro).
GRANT SELECT ON public.perfis, public.empresa_dados, public.assinaturas TO service_role;
