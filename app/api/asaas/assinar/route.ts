import { createClient } from '@supabase/supabase-js';
import { asaas, asaasConfigurado, ASAAS_VALOR_CARTAO } from '@/lib/asaas';

/**
 * Começa (ou retoma) a assinatura por cartão da empresa logada.
 * Devolve o link do Asaas onde a empresa digita o cartão. O cartão nunca passa por aqui.
 * Variáveis na Vercel: ASAAS_API_KEY, ASAAS_BASE_URL (sandbox: https://api-sandbox.asaas.com/v3),
 * ASAAS_WEBHOOK_TOKEN, SUPABASE_SERVICE_ROLE_KEY.
 */
type Cobranca = { id: string; status: string; invoiceUrl?: string };

export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const servico = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !servico || !asaasConfigurado()) return Response.json({ erro: 'cartao_nao_configurado' }, { status: 503 });

  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return Response.json({ erro: 'sem_login' }, { status: 401 });
  const db = createClient(url, servico, { auth: { persistSession: false } });
  const { data: quem, error: erroLogin } = await db.auth.getUser(token);
  if (erroLogin || !quem.user) return Response.json({ erro: 'sem_login' }, { status: 401 });
  const uid = quem.user.id;

  const { data: perfil } = await db.from('perfis').select('tipo, nome, empresa_nome').eq('id', uid).maybeSingle();
  if (!perfil || perfil.tipo !== 'proprietario') return Response.json({ erro: 'apenas_empresas' }, { status: 403 });
  const { data: dados } = await db.from('empresa_dados').select('doc_tipo, documento, cep, numero').eq('empresa_id', uid).maybeSingle();
  if (!dados) return Response.json({ erro: 'cadastro_incompleto' }, { status: 409 });

  try {
    const { data: atual } = await db.from('assinaturas').select('provedor, provedor_assinatura_id').eq('empresa_id', uid).maybeSingle();
    let assinaturaId = atual?.provedor === 'asaas' ? atual.provedor_assinatura_id : null;

    if (!assinaturaId) {
      // Cliente no Asaas (reaproveita se já existe), identificado pelo id da empresa
      const achados = await asaas<{ data: { id: string }[] }>(`/customers?externalReference=${uid}`);
      let clienteId = achados.data?.[0]?.id;
      if (!clienteId) {
        const c = await asaas<{ id: string }>('/customers', { corpo: {
          name: perfil.empresa_nome || perfil.nome, cpfCnpj: dados.documento, email: quem.user.email,
          postalCode: dados.cep, addressNumber: dados.numero, externalReference: uid, notificationDisabled: false,
        } });
        clienteId = c.id;
      }
      const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
      const s = await asaas<{ id: string }>('/subscriptions', { corpo: {
        customer: clienteId, billingType: 'CREDIT_CARD', value: ASAAS_VALOR_CARTAO, nextDueDate: hoje,
        cycle: 'MONTHLY', description: 'Plano Margenta Recreação (mensal)', externalReference: uid,
      } });
      assinaturaId = s.id;
      await db.rpc('asaas_registrar_assinatura', { p_empresa: uid, p_assinatura: assinaturaId });
    }

    const cobrancas = await asaas<{ data: Cobranca[] }>(`/subscriptions/${assinaturaId}/payments`);
    const pendente = cobrancas.data?.find(p => p.status === 'PENDING' || p.status === 'OVERDUE');
    if (!pendente?.invoiceUrl) return Response.json({ erro: 'sem_cobranca_pendente' }, { status: 409 });
    return Response.json({ url: pendente.invoiceUrl });
  } catch (e) {
    console.error('asaas/assinar', e);
    return Response.json({ erro: 'falha_asaas' }, { status: 502 });
  }
}
