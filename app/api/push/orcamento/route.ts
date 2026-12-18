import { createClient } from '@supabase/supabase-js';
import { sendNotification, setVapidDetails } from 'web-push';
import { textoAvisoResposta } from '@/lib/orcamento';

/**
 * Avisa no celular da empresa que o cliente respondeu o orçamento (aceitou ou pediu ajuste).
 * Quem chama é a página pública do orçamento, logo depois da resposta, sem login: o código do link
 * (64 caracteres) é a prova. O banco entrega o aviso uma única vez por resposta
 * (orcamento_aviso_pendente), então repetir a chamada não manda de novo.
 * Corpo: { token }. Sem VAPID/service role configurados, não faz nada (o sino do app continua avisando).
 */
export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const servico = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const vapidPub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const vapidPriv = process.env.VAPID_PRIVATE_KEY;
  if (!url || !servico || !vapidPub || !vapidPriv) return Response.json({ enviados: 0, motivo: 'push_nao_configurado' });

  let token: unknown;
  try { token = (await request.json())?.token; } catch { return Response.json({ erro: 'corpo_invalido' }, { status: 400 }); }
  if (typeof token !== 'string' || token.length !== 64) return Response.json({ erro: 'corpo_invalido' }, { status: 400 });

  const admin = createClient(url, servico, { auth: { persistSession: false } });
  const { data } = await admin.rpc('orcamento_aviso_pendente', { p_token: token });
  const aviso = data as { empresa_id: string; resposta: 'aceito' | 'ajuste'; titulo: string; cliente: string; negocio_id: string } | null;
  if (!aviso) return Response.json({ enviados: 0 });

  const { data: inscricoes } = await admin.from('push_inscricoes').select('id, endpoint, p256dh, auth').eq('user_id', aviso.empresa_id);
  setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:contatomargentaoficial@gmail.com', vapidPub, vapidPriv);
  const payload = JSON.stringify({
    ...textoAvisoResposta(aviso.resposta, aviso.cliente, aviso.titulo),
    url: `/proprietario/crm?aba=funil&negocio=${aviso.negocio_id}`, tag: `orcamento-${aviso.negocio_id}`,
  });
  let enviados = 0;
  const vencidas: string[] = [];
  await Promise.all((inscricoes ?? []).map(async i => {
    try {
      await sendNotification({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } }, payload, { TTL: 60 * 60 * 24 });
      enviados++;
    } catch (err) {
      const codigo = (err as { statusCode?: number }).statusCode;
      if (codigo === 404 || codigo === 410) vencidas.push(i.id);
    }
  }));
  if (vencidas.length) await admin.from('push_inscricoes').delete().in('id', vencidas);
  return Response.json({ enviados });
}
