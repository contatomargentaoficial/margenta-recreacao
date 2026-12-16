-- O servidor (service_role) precisa LER estas tabelas para criar a assinatura no cartão
-- (/api/asaas/assinar). Sem isto a rota respondia "apenas_empresas" mesmo para empresas.
-- Aplicada em produção em 15/12/2026 com a aprovação do Leandro. Idempotente.
GRANT SELECT ON public.perfis, public.empresa_dados, public.assinaturas TO service_role;
