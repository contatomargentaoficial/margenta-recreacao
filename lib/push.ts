'use client';

import { supabase } from './supabase';

const CHAVE_PUBLICA = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

export type EstadoAvisos = 'indisponivel' | 'precisa_instalar' | 'negado' | 'desligado' | 'ligado';

function chaveParaBytes(base64: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4);
  const bruto = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(new ArrayBuffer(bruto.length));
  for (let i = 0; i < bruto.length; i++) bytes[i] = bruto.charCodeAt(i);
  return bytes;
}

const ehIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const instaladoNaTela = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

/** Situação dos avisos neste aparelho. */
export async function estadoAvisos(): Promise<EstadoAvisos> {
  if (!CHAVE_PUBLICA || typeof window === 'undefined') return 'indisponivel';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return ehIOS() && !instaladoNaTela() ? 'precisa_instalar' : 'indisponivel';
  }
  if (Notification.permission === 'denied') return 'negado';
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'ligado' : 'desligado';
}

/** Pede permissão (precisa ser num toque da pessoa) e guarda este aparelho para receber avisos. */
export async function ativarAvisos(): Promise<EstadoAvisos> {
  if (!CHAVE_PUBLICA) return 'indisponivel';
  const permissao = await Notification.requestPermission();
  if (permissao !== 'granted') return permissao === 'denied' ? 'negado' : 'desligado';
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('/sw.js'));
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription())
    ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveParaBytes(CHAVE_PUBLICA) }));
  const json = sub.toJSON();
  const { error } = await supabase.rpc('registrar_push', {
    p_endpoint: sub.endpoint, p_p256dh: json.keys?.p256dh ?? '', p_auth: json.keys?.auth ?? '',
  });
  if (error) throw error;
  return 'ligado';
}

/** Ao sair da conta: este aparelho deixa de receber avisos dela. */
export async function desligarAvisosDesteAparelho(): Promise<void> {
  try {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return;
    await supabase.from('push_inscricoes').delete().eq('endpoint', sub.endpoint);
    await sub.unsubscribe();
  } catch {
    // sair da conta não pode falhar por causa disso
  }
}

/** A empresa pede o envio dos avisos de um evento (sem travar a tela se falhar). */
export async function avisarRecreadores(eventoId: string, tipo: 'convite' | 'mudou' | 'cancelado' | 'avisos'): Promise<void> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return;
    await fetch('/api/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ eventoId, tipo }),
    });
  } catch {
    // aviso é extra: a escala funciona sem ele
  }
}

/** O cliente respondeu o orçamento: pede o aviso no celular da empresa (sem login; o código do link é a prova). */
export async function avisarRespostaOrcamento(token: string): Promise<void> {
  try {
    await fetch('/api/push/orcamento', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
  } catch {
    // aviso é extra: a resposta já foi gravada e o sino do CRM mostra
  }
}
