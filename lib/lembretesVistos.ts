import type { Lembrete } from '@/lib/crm';

/** Depois de vistos, os lembretes somem da lista depois deste tempo (24 horas). */
export const PRAZO_LEMBRETE_VISTO_MS = 24 * 60 * 60 * 1000;

type Vistos = Record<string, number>;
const chaveArmazem = (empresaId: string) => `margenta-lembretes-vistos:${empresaId}`;

export function lerVistos(empresaId: string): Vistos {
  try {
    const bruto = JSON.parse(localStorage.getItem(chaveArmazem(empresaId)) ?? '{}');
    return bruto && typeof bruto === 'object' ? bruto as Vistos : {};
  } catch { return {}; }
}

/** Marca como vistos os lembretes que ainda não tinham sido; guarda só os que continuam existindo. */
export function marcarVistos(empresaId: string, atuais: Lembrete[], antigos: Vistos, agora: number): Vistos {
  const novo: Vistos = {};
  for (const l of atuais) novo[l.chave] = antigos[l.chave] ?? agora;
  try { localStorage.setItem(chaveArmazem(empresaId), JSON.stringify(novo)); } catch { /* sem armazenamento: segue sem lembrar */ }
  return novo;
}

/** Tira da lista os lembretes vistos há mais do que o prazo. */
export function lembretesVisiveis(lembretes: Lembrete[], vistos: Vistos, agora: number): Lembrete[] {
  return lembretes.filter(l => vistos[l.chave] === undefined || agora - vistos[l.chave] < PRAZO_LEMBRETE_VISTO_MS);
}
