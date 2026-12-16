-- O servidor (service_role) precisa LER estas tabelas para criar a assinatura no cartão
-- (/api/asaas/assinar). Sem isto a rota respondia "apenas_empresas" mesmo para empresas.
-- Já aplicada em produção em 15/12/2026. Idempotente.
GRANT SELECT ON public.perfis, public.empresa_dados, public.assinaturas TO service_role;
