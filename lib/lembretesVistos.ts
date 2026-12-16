import type { Lembrete } from '@/lib/crm';

/** Depois de lido, o lembrete some da lista depois deste tempo (24 horas). */
export const PRAZO_LEMBRETE_LIDO_MS = 24 * 60 * 60 * 1000;

/** chave do lembrete → quando foi lido (ms). Vem da tabela crm_notificacoes_lidas. */
export type Lidas = Record<string, number>;

/** Tira da lista os lembretes lidos há mais do que o prazo. */
export function lembretesVisiveis(lembretes: Lembrete[], lidas: Lidas, agora: number): Lembrete[] {
  return lembretes.filter(l => lidas[l.chave] === undefined || agora - lidas[l.chave] < PRAZO_LEMBRETE_LIDO_MS);
}

/** Aonde o clique no lembrete leva: a festa no funil, ou a aba Equipe no caso de cachê. */
export function destinoDoLembrete(l: Lembrete): { aba: 'funil' | 'equipe'; negocioId?: string } {
  return l.tipo === 'cache' ? { aba: 'equipe' } : { aba: 'funil', negocioId: l.negocioId };
}
