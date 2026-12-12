# Assinatura da empresa (plano único R$ 150/mês)

## Regras
- Empresa nova começa em **teste**: pode criar 1 evento (apagar não devolve o crédito).
- Assinou e pagou (PIX, boleto ou cartão no Asaas) → **ativa**: eventos ilimitados.
- Fatura vencida → **atrasada**: novos eventos bloqueados. `atrasada_desde` guarda o dia (a vitrine vai esconder a empresa após 5 dias).
- A regra é aplicada no banco (gatilho `limite_plano_eventos`), não só na tela.

## Peças
- `supabase/migrations/20261212_assinaturas.sql`: tabela `assinaturas`, RLS (empresa só lê a própria) e gatilhos.
- `app/api/assinatura/route.ts`: cria cliente + assinatura no Asaas e devolve o link da fatura.
- `app/api/asaas/webhook/route.ts`: recebe os eventos do Asaas e muda o status.
- `components/PlanoBanner.tsx`: faixa de status e janela "Assinar plano" no painel da empresa.

## Variáveis de ambiente (Vercel, só servidor)
| Nome | Valor |
| --- | --- |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase > Project Settings > API > service_role |
| `ASAAS_API_KEY` | chave da conta **sandbox** do Asaas |
| `ASAAS_BASE_URL` | `https://api-sandbox.asaas.com/v3` (produção: `https://api.asaas.com/v3`) |
| `ASAAS_WEBHOOK_TOKEN` | texto secreto com 32+ caracteres, igual ao cadastrado no webhook |

## Ativar
1. Rodar a migração no SQL Editor do Supabase.
2. Criar conta sandbox em https://sandbox.asaas.com, gerar a chave de API.
3. No Asaas sandbox: Integrações > Webhooks > URL `https://recreacao.margenta.com.br/api/asaas/webhook`, token = `ASAAS_WEBHOOK_TOKEN`, eventos de cobrança e de assinatura.
4. Cadastrar as variáveis na Vercel e publicar.

## Ir para produção (quando houver CNPJ e conta PJ)
Trocar `ASAAS_API_KEY` pela chave de produção, `ASAAS_BASE_URL` pela URL de produção e cadastrar o webhook de novo na conta de produção. Nenhuma mudança de código.
