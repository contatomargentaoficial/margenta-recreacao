import { createClient } from '@supabase/supabase-js';
import { asaas, asaasConfigurado } from '@/lib/asaas';

/**
 * Cancela a assinatura no cartão da empresa logada (sem precisar falar com o suporte).
 * Encerra a assinatura no Asaas (nenhuma cobrança nova) e marca no banco. O acesso continua
 * até o fim do período já pago (proximo_vencimento). Nada é devolvido nem cobrado aqui.
 */
function falha(erro: string, status: number) {
  console.error('asaas/cancelar', erro);
  return Response.json({ erro }, { status });
}

export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const servico = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !servico || !asaasConfigurado()) return falha('cartao_nao_configurado', 503);

  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return falha('sem_login', 401);
  const db = createClient(url, servico, { auth: { persistSession: false } });
  const { data: quem, error: erroLogin } = await db.auth.getUser(token);
  if (erroLogin || !quem.user) return falha('sem_login', 401);
  const uid = quem.user.id;

  const { data: a, error: erroLeitura } = await db.from('assinaturas')
    .select('provedor, provedor_assinatura_id, cancelada_em, proximo_vencimento, status')
    .eq('empresa_id', uid).maybeSingle();
  if (erroLeitura) return falha('falha_banco', 500);
  if (!a || a.provedor !== 'asaas' || !a.provedor_assinatura_id) return falha('sem_assinatura_cartao', 409);

  try {
    if (!a.cancelada_em) {
      try {
        await asaas(`/subscriptions/${a.provedor_assinatura_id}`, { metodo: 'DELETE' });
      } catch (e) {
        // Já removida no Asaas (ex.: cancelada pelo painel deles): só falta registrar aqui.
        if (!(e instanceof Error && e.message.startsWith('ASAAS_ERRO 404'))) throw e;
      }
      const { error } = await db.rpc('asaas_marcar_cancelada', { p_empresa: uid });
      if (error) return falha('falha_banco', 500);
    }
    return Response.json({ ok: true, acesso_ate: a.proximo_vencimento });
  } catch (e) {
    console.error('asaas/cancelar', e);
    return falha('falha_asaas', 502);
  }
}
