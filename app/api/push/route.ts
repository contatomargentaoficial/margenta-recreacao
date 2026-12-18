import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { sendNotification, setVapidDetails } from 'web-push';
import { formatDiaSemanaBR, formatTimeBR, formatCurrencyBR } from '@/lib/utils';

/**
 * Envia aviso no celular dos recreadores de um evento.
 * Quem chama é a empresa dona do evento (com o token de login dela).
 * Corpo: { eventoId, tipo: 'convite' | 'mudou' | 'cancelado' | 'avisos' }
 * 'avisos' entrega os avisos gravados pelo banco (desistência, recusa, vaga que abriu); pode ser
 * pedido pela empresa dona do evento ou por quem tem convite nele. O texto vem sempre do banco.
 *
 * Precisa destas variáveis na Vercel (nunca no navegador, exceto a pública):
 *   NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:...),
 *   SUPABASE_SERVICE_ROLE_KEY
 */
type Tipo = 'convite' | 'mudou' | 'cancelado' | 'avisos';

export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const servico = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const vapidPub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const vapidPriv = process.env.VAPID_PRIVATE_KEY;
  if (!url || !anon || !servico || !vapidPub || !vapidPriv) {
    // Sem configuração, o app segue funcionando; só não manda aviso
    return Response.json({ enviados: 0, motivo: 'push_nao_configurado' });
  }

  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return Response.json({ erro: 'sem_login' }, { status: 401 });

  let corpo: { eventoId?: string; tipo?: Tipo };
  try { corpo = await request.json(); } catch { return Response.json({ erro: 'corpo_invalido' }, { status: 400 }); }
  const { eventoId, tipo } = corpo;
  if (!eventoId || !tipo || !['convite', 'mudou', 'cancelado', 'avisos'].includes(tipo)) {
    return Response.json({ erro: 'corpo_invalido' }, { status: 400 });
  }

  // Quem está pedindo? (confere o login com o próprio Supabase)
  const admin = createClient(url, servico, { auth: { persistSession: false } });
  const { data: quem, error: erroLogin } = await admin.auth.getUser(token);
  if (erroLogin || !quem.user) return Response.json({ erro: 'sem_login' }, { status: 401 });

  if (tipo === 'avisos') return entregarAvisos(admin, quem.user.id, eventoId, vapidPub, vapidPriv);

  // Só a dona do evento dispara os avisos dele
  const { data: evento } = await admin
    .from('eventos')
    .select('id, titulo, data_evento, hora_inicio, valor_cache, proprietario_id, status')
    .eq('id', eventoId)
    .maybeSingle();
  if (!evento || !(await podeAvisar(admin, quem.user.id, evento.proprietario_id))) {
    return Response.json({ erro: 'evento_nao_encontrado' }, { status: 404 });
  }
  // O aviso precisa bater com o estado real do evento
  if ((tipo === 'cancelado') !== (evento.status === 'cancelado')) {
    return Response.json({ erro: 'estado_do_evento' }, { status: 409 });
  }

  const status = tipo === 'cancelado' ? ['pendente', 'confirmado'] : ['pendente'];
  let consulta = admin
    .from('convites_escala')
    .select('profissional:profissionais(user_id)')
    .eq('evento_id', eventoId)
    .in('status', status);
  if (tipo === 'mudou') consulta = consulta.not('aviso', 'is', null);
  const { data: convites } = await consulta;
  const userIds = (convites ?? [])
    .map(c => (c.profissional as unknown as { user_id: string | null } | null)?.user_id)
    .filter((id): id is string => !!id);
  if (userIds.length === 0) return Response.json({ enviados: 0 });

  const { data: inscricoes } = await admin
    .from('push_inscricoes')
    .select('id, endpoint, p256dh, auth')
    .in('user_id', userIds);

  const { data: perfil } = await admin.from('perfis').select('empresa_nome, nome').eq('id', quem.user.id).maybeSingle();
  // O nome que aparece no aviso é sempre o da empresa (também quando quem escalou foi um coordenador dela)
  const { data: dona } = await admin.from('perfis').select('empresa_nome, nome').eq('id', evento.proprietario_id).maybeSingle();
  const empresa = dona?.empresa_nome || dona?.nome || perfil?.empresa_nome || perfil?.nome || 'Uma empresa';
  const quando = `${formatDiaSemanaBR(evento.data_evento)}, ${formatTimeBR(evento.hora_inicio)}`;
  const mensagem = {
    convite: { title: `Vaga nova: ${evento.titulo}`, body: `${empresa} · ${quando}${Number(evento.valor_cache) > 0 ? ` · ${formatCurrencyBR(Number(evento.valor_cache))}` : ' · cachê a combinar'}. Toque para responder.` },
    mudou: { title: `Evento mudou: ${evento.titulo}`, body: `${empresa} alterou o evento (${quando}). Confira e confirme de novo.` },
    cancelado: { title: `Evento cancelado: ${evento.titulo}`, body: `${empresa} cancelou o evento de ${quando}.` },
  }[tipo];

  setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:contatomargentaoficial@gmail.com', vapidPub, vapidPriv);
  const payload = JSON.stringify({ ...mensagem, url: '/recreador', tag: `evento-${evento.id}` });

  let enviados = 0;
  const vencidas: string[] = [];
  await Promise.all((inscricoes ?? []).map(async i => {
    try {
      await sendNotification({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } }, payload, { TTL: 60 * 60 * 24 });
      enviados++;
    } catch (err) {
      const codigo = (err as { statusCode?: number }).statusCode;
      if (codigo === 404 || codigo === 410) vencidas.push(i.id); // aparelho desinstalou ou trocou
    }
  }));
  if (vencidas.length) await admin.from('push_inscricoes').delete().in('id', vencidas);

  return Response.json({ enviados });
}

type Admin = SupabaseClient;

/** Quem pode pedir aviso de um evento: a empresa dona ou um coordenador ativo dela. */
async function podeAvisar(admin: Admin, userId: string, empresaId: string): Promise<boolean> {
  if (empresaId === userId) return true;
  // coordenador = membro da equipe com a marca de coordenador
  const { data } = await admin.from('equipe_membros').select('profissional_id, profissional:profissionais!inner(user_id)')
    .eq('empresa_id', empresaId).eq('coordenador', true).eq('profissional.user_id', userId).limit(1);
  return (data ?? []).length > 0;
}

async function entregarAvisos(admin: Admin, userId: string, eventoId: string, vapidPub: string, vapidPriv: string) {
  const { data: ev } = await admin.from('eventos').select('proprietario_id').eq('id', eventoId).maybeSingle();
  if (!ev) return Response.json({ erro: 'evento_nao_encontrado' }, { status: 404 });
  let pode = await podeAvisar(admin, userId, ev.proprietario_id);
  if (!pode) {
    const { data: convite } = await admin
      .from('convites_escala')
      .select('id, profissional:profissionais!inner(user_id)')
      .eq('evento_id', eventoId)
      .eq('profissional.user_id', userId)
      .limit(1);
    pode = (convite ?? []).length > 0;
  }
  if (!pode) return Response.json({ erro: 'evento_nao_encontrado' }, { status: 404 });

  // Só o que o banco gravou e ainda não foi enviado (recente: evita reenviar coisa velha)
  const desde = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { data: avisos } = await admin
    .from('avisos')
    .select('id, user_id, tipo, texto')
    .eq('evento_id', eventoId)
    .is('push_em', null)
    .gt('criado_em', desde);
  if (!avisos?.length) return Response.json({ enviados: 0 });
  // Marca antes de enviar: dois pedidos ao mesmo tempo não mandam o mesmo aviso duas vezes
  const { data: marcados } = await admin
    .from('avisos')
    .update({ push_em: new Date().toISOString() })
    .in('id', avisos.map(a => a.id))
    .is('push_em', null)
    .select('id');
  const meus = new Set((marcados ?? []).map(m => m.id));
  const lista = avisos.filter(a => meus.has(a.id));
  if (!lista.length) return Response.json({ enviados: 0 });

  const { data: inscricoes } = await admin
    .from('push_inscricoes')
    .select('id, user_id, endpoint, p256dh, auth')
    .in('user_id', Array.from(new Set(lista.map(a => a.user_id))));

  setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:contatomargentaoficial@gmail.com', vapidPub, vapidPriv);
  const titulo = { desistencia: 'Desistência', recusado_pela_empresa: 'Evento: você não foi escalado', vaga_aberta: 'Abriu uma vaga!' } as const;
  let enviados = 0;
  const vencidas: string[] = [];
  await Promise.all(lista.flatMap(a => (inscricoes ?? []).filter(i => i.user_id === a.user_id).map(async i => {
    const payload = JSON.stringify({
      title: titulo[a.tipo as keyof typeof titulo] ?? 'Aviso', body: a.texto,
      url: a.tipo === 'desistencia' ? '/proprietario' : '/recreador', tag: `aviso-${a.id}`,
    });
    try {
      await sendNotification({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } }, payload, { TTL: 60 * 60 * 24 });
      enviados++;
    } catch (err) {
      const codigo = (err as { statusCode?: number }).statusCode;
      if (codigo === 404 || codigo === 410) vencidas.push(i.id);
    }
  })));
  if (vencidas.length) await admin.from('push_inscricoes').delete().in('id', vencidas);
  return Response.json({ enviados });
}
