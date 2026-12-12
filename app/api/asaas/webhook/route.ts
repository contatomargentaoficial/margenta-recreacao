import { timingSafeEqual } from 'node:crypto';
import { supabaseAdmin } from '@/lib/server/supabaseAdmin';

/**
 * POST /api/asaas/webhook
 * Recebe eventos do Asaas e atualiza o status da assinatura da empresa.
 * Cadastrar no Asaas (Integrações > Webhooks) com o mesmo token de ASAAS_WEBHOOK_TOKEN,
 * marcando os eventos de cobrança (PAYMENT_*) e de assinatura (SUBSCRIPTION_*).
 */

function tokenValido(recebido: string | null): boolean {
  const esperado = process.env.ASAAS_WEBHOOK_TOKEN;
  if (!esperado || !recebido) return false;
  const a = Buffer.from(recebido);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

const hoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

export async function POST(request: Request) {
  if (!tokenValido(request.headers.get('asaas-access-token'))) {
    return Response.json({ erro: 'não autorizado' }, { status: 401 });
  }

  const evento = await request.json().catch(() => null);
  const tipo: string = evento?.event ?? '';
  const pagamento = evento?.payment;
  const assinatura = evento?.subscription;
  const subscriptionId: string | undefined = pagamento?.subscription ?? assinatura?.id;

  // Eventos que não são da assinatura (ex.: cobranças avulsas) são ignorados, mas confirmados com 200.
  if (!subscriptionId) return Response.json({ ok: true });

  const db = supabaseAdmin();
  const { data: atual } = await db.from('assinaturas').select('status, atrasada_desde')
    .eq('asaas_subscription_id', subscriptionId).maybeSingle();
  if (!atual) return Response.json({ ok: true });

  let mudanca: Record<string, unknown> | null = null;
  switch (tipo) {
    case 'PAYMENT_CONFIRMED':
    case 'PAYMENT_RECEIVED':
      mudanca = { status: 'ativa', atrasada_desde: null };
      break;
    case 'PAYMENT_OVERDUE':
      mudanca = { status: 'atrasada', atrasada_desde: atual.atrasada_desde ?? hoje(), link_pagamento: pagamento?.invoiceUrl };
      break;
    case 'PAYMENT_CREATED':
      // Nova fatura do mês: guarda o link e o vencimento, sem mudar o status.
      mudanca = { link_pagamento: pagamento?.invoiceUrl, proximo_vencimento: pagamento?.dueDate };
      break;
    case 'PAYMENT_REFUNDED':
    case 'PAYMENT_CHARGEBACK_REQUESTED':
      mudanca = { status: 'atrasada', atrasada_desde: atual.atrasada_desde ?? hoje() };
      break;
    case 'SUBSCRIPTION_DELETED':
    case 'SUBSCRIPTION_INACTIVATED':
      mudanca = { status: 'cancelada' };
      break;
  }

  if (mudanca) {
    const { error } = await db.from('assinaturas')
      .update({ ...mudanca, atualizado_em: new Date().toISOString() })
      .eq('asaas_subscription_id', subscriptionId);
    if (error) {
      console.error('[asaas webhook]', error);
      return Response.json({ erro: 'falha ao salvar' }, { status: 500 }); // Asaas tenta de novo
    }
  }
  return Response.json({ ok: true });
}
