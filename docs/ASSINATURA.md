# Assinatura da empresa (plano único R$ 150/mês)

## Regras
- Empresa nova começa em **teste**: pode criar 1 evento (apagar não devolve o crédito).
- Pagou e o admin liberou → **ativa** até `proximo_vencimento`: eventos ilimitados.
- Passou do vencimento → vira **atrasada** sozinha: novos eventos bloqueados.
- Vitrine (futura): `empresa_visivel_na_vitrine()` mostra quem está em dia ou atrasado há no máximo 5 dias.
- Tudo é aplicado no banco (gatilho `limite_plano_eventos`), não só na tela.

## Fase 1: PIX direto (agora)
1. A empresa clica em "Assinar plano" e vê QR code + PIX copia e cola de R$ 150 na chave da Margenta.
   O código leva um identificador `MARG` + 12 caracteres do id da empresa, que aparece no extrato.
2. Ela paga e toca em "Já paguei" (função `informar_pagamento`).
3. O admin abre **/admin**, confere o extrato e clica em "Liberar 1 mês" (soma 1 mês ao vencimento) ou "Bloquear".

### Variáveis (Vercel > Settings > Environment Variables)
| Nome | Exemplo |
| --- | --- |
| `NEXT_PUBLIC_PIX_CHAVE` | a chave PIX que recebe |
| `NEXT_PUBLIC_PIX_NOME` | nome do recebedor como está no banco |
| `NEXT_PUBLIC_PIX_CIDADE` | cidade do recebedor |

### Tornar alguém admin (uma vez, no SQL Editor)
```sql
INSERT INTO admins (user_id) SELECT id FROM auth.users WHERE email = 'email-do-admin@exemplo.com';
```

## Fase 2: Mercado Pago (quando houver CNPJ)
A tabela já tem `provedor` e `provedor_assinatura_id`. Falta: uma rota de servidor que cria a assinatura
no Mercado Pago e uma rota de webhook que chama a mesma lógica de `admin_liberar` / `admin_bloquear`
(com a service role). As regras de teste, bloqueio e vitrine não mudam.

## Arquivos
- `supabase/migrations/20261212_assinaturas.sql`
- `components/PlanoBanner.tsx` (faixa de status e janela do PIX)
- `lib/pix.ts` (gera o PIX copia e cola)
- `app/admin/page.tsx` (painel de conferência)

## Cartão (Asaas, R$ 155/mês) — adicionado em 15/12/2026
- O cartão é pago na página do Asaas (link da cobrança). Nosso servidor nunca vê o número do cartão.
- Taxa do cartão paga pela empresa: por isso R$ 155 no cartão e R$ 150 no PIX (PIX continua direto na chave, sem Asaas).
- Fluxo: "Pagar com cartão" → `/api/asaas/assinar` cria cliente (CPF ou CNPJ do cadastro) e assinatura mensal → empresa digita o cartão → Asaas avisa `/api/asaas/webhook` → `asaas_confirmar_pagamento` libera 1 mês (idempotente por id de pagamento). Sem pagamento, o vencimento bloqueia sozinho.
- Migração: `20270103_asaas_cartao.sql` (NÃO aplicar sem aprovação).
- Variáveis na Vercel: `ASAAS_API_KEY`, `ASAAS_BASE_URL` (sandbox `https://api-sandbox.asaas.com/v3`; produção `https://api.asaas.com/v3`), `ASAAS_WEBHOOK_TOKEN` (inventar um texto longo e colar o mesmo no webhook do Asaas), `SUPABASE_SERVICE_ROLE_KEY` (já existe).
- Webhook no Asaas: URL `https://<site>/api/asaas/webhook`, eventos de cobrança, token igual ao `ASAAS_WEBHOOK_TOKEN`.
- Cancelar o cartão: botão "Cancelar assinatura" na faixa do plano (`/api/asaas/cancelar`). Apaga a assinatura no Asaas (sem novas cobranças), marca `cancelada_em` e mantém o acesso até `proximo_vencimento`; depois o status vira `cancelada`. "Assinar novamente" cria uma assinatura nova. Migração: `20270105_cancelar_assinatura_cartao.sql` (NÃO aplicar antes de aprovar; aplicar ANTES do deploy).
