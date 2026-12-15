import { createClient } from '@supabase/supabase-js';
import { timingSafeEqual } from 'node:crypto';

/**
 * Avisos do Asaas. No painel do Asaas: Integrações > Webhooks, URL
 * https://<site>/api/asaas/webhook, token de autenticação = ASAAS_WEBHOOK_TOKEN, eventos de cobrança.
 * Cartão aprovado (PAYMENT_CONFIRMED) libera 1 mês. Atraso não precisa de ação: o vencimento
 * já bloqueia sozinho (vencer_assinaturas).
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function tokenValido(recebido: string | null, esperado: string) {
  if (!recebido) return false;
  const a = Buffer.from(recebido), b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const servico = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const esperado = process.env.ASAAS_WEBHOOK_TOKEN;
  if (!url || !servico || !esperado) return Response.json({ erro: 'nao_configurado' }, { status: 503 });
  if (!tokenValido(request.headers.get('asaas-access-token'), esperado)) return Response.json({ erro: 'nao_autorizado' }, { status: 401 });

  let corpo: { event?: string; payment?: { id?: string; subscription?: string; externalReference?: string; value?: number; billingType?: string } };
  try { corpo = await request.json(); } catch { return Response.json({ erro: 'corpo_invalido' }, { status: 400 }); }

  const p = corpo.payment;
  if (corpo.event !== 'PAYMENT_CONFIRMED' && corpo.event !== 'PAYMENT_RECEIVED') return Response.json({ ok: true, ignorado: true });
  if (!p?.id || !p.subscription || !p.externalReference || !UUID.test(p.externalReference) || p.billingType !== 'CREDIT_CARD') {
    return Response.json({ ok: true, ignorado: true });
  }

  const db = createClient(url, servico, { auth: { persistSession: false } });
  const { data, error } = await db.rpc('asaas_confirmar_pagamento', {
    p_empresa: p.externalReference, p_assinatura: p.subscription, p_pagamento: p.id, p_valor: p.value ?? null,
  });
  if (error) {
    console.error('asaas/webhook', error);
    // 5xx faz o Asaas reenviar depois; assinatura desconhecida não adianta reenviar
    return Response.json({ erro: 'falha' }, { status: error.message.includes('ASSINATURA_DESCONHECIDA') ? 200 : 500 });
  }
  return Response.json({ ok: true, liberado: data === true });
}
