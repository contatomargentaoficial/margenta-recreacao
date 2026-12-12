import { supabaseAdmin, usuarioDaRequisicao } from '@/lib/server/supabaseAdmin';
import { AsaasError, criarAssinatura, criarCliente, faturaEmAberto } from '@/lib/server/asaas';

/**
 * POST /api/assinatura  { cpfCnpj }
 * Cria (ou reaproveita) a assinatura do Asaas da empresa logada e devolve o link da fatura.
 * O status só vira 'ativa' quando o webhook do Asaas confirmar o pagamento.
 */
export async function POST(request: Request) {
  const user = await usuarioDaRequisicao(request);
  if (!user) return Response.json({ erro: 'Faça login novamente.' }, { status: 401 });

  const db = supabaseAdmin();
  const { data: perfil } = await db.from('perfis').select('tipo, nome, empresa_nome').eq('id', user.id).maybeSingle();
  if (perfil?.tipo !== 'proprietario') {
    return Response.json({ erro: 'Apenas empresas assinam o plano.' }, { status: 403 });
  }

  const { data: atual } = await db.from('assinaturas').select('*').eq('empresa_id', user.id).maybeSingle();
  if (atual?.status === 'ativa') {
    return Response.json({ erro: 'Sua assinatura já está ativa.' }, { status: 409 });
  }

  try {
    // Já assinou antes e só falta pagar: devolve a fatura em aberto.
    if (atual?.asaas_subscription_id && atual.status !== 'cancelada') {
      const fatura = await faturaEmAberto(atual.asaas_subscription_id);
      if (fatura) {
        await db.from('assinaturas').update({ link_pagamento: fatura.invoiceUrl, atualizado_em: new Date().toISOString() })
          .eq('empresa_id', user.id);
        return Response.json({ link: fatura.invoiceUrl });
      }
    }

    const body = await request.json().catch(() => ({}));
    const cpfCnpj = String(body?.cpfCnpj ?? '').replace(/\D/g, '');
    if (cpfCnpj.length !== 11 && cpfCnpj.length !== 14) {
      return Response.json({ erro: 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.' }, { status: 400 });
    }

    const customerId = atual?.asaas_customer_id
      ?? (await criarCliente({
        nome: perfil.empresa_nome || perfil.nome,
        email: user.email ?? '',
        cpfCnpj,
        empresaId: user.id,
      })).id;

    const assinatura = await criarAssinatura(customerId, user.id);
    const fatura = await faturaEmAberto(assinatura.id);

    const { error } = await db.from('assinaturas').upsert({
      empresa_id: user.id,
      status: 'pendente',
      asaas_customer_id: customerId,
      asaas_subscription_id: assinatura.id,
      link_pagamento: fatura?.invoiceUrl ?? null,
      proximo_vencimento: assinatura.nextDueDate,
      atualizado_em: new Date().toISOString(),
    });
    if (error) throw error;

    return Response.json({ link: fatura?.invoiceUrl ?? null });
  } catch (err) {
    console.error('[assinatura]', err);
    const msg = err instanceof AsaasError ? err.message : 'Não foi possível iniciar a assinatura. Tente novamente.';
    return Response.json({ erro: msg }, { status: 502 });
  }
}
