import { formatCurrencyBR, formatDateBR, hojeISO } from './utils';
import type { Lembrete } from './crm';

/** Uma linha de cachê: um recreador confirmado em uma festa (vem de equipe_a_pagar). */
export interface LinhaCache {
  evento_id: string; titulo: string; data_evento: string; profissional_id: string; nome: string; pix_chave: string | null;
  talento: string | null; cache: number; ajuste: number; observacao: string | null; pago_em: string | null;
  /** false = já foi pago, mas depois saiu da escala (ou a festa foi cancelada); fica só no histórico. */
  ativo: boolean;
}

export const totalLinha = (l: LinhaCache) => l.cache + l.ajuste;
/** pago; a pagar (a festa já aconteceu ou é hoje: o pagamento é no fim da festa); ou previsto (festa ainda por vir). */
export type SituacaoCache = 'pago' | 'a_pagar' | 'previsto';
export const situacao = (l: LinhaCache, hoje = hojeISO()): SituacaoCache =>
  l.pago_em ? 'pago' : l.data_evento <= hoje ? 'a_pagar' : 'previsto';

export const normalizarLinhas = (d: unknown): LinhaCache[] =>
  ((d as LinhaCache[] | null) ?? []).map(l => ({ ...l, cache: Number(l.cache), ajuste: Number(l.ajuste) }));

/** Mês (AAAA-MM) em que o pagamento foi marcado, no horário de Brasília. */
export const mesDoPagamento = (pagoEm: string) => new Date(pagoEm).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 7);

export interface ResumoEquipe { aPagar: number; qtdAPagar: number; previsto: number; pagoMes: number }
export function resumoEquipe(linhas: LinhaCache[], hoje = hojeISO()): ResumoEquipe {
  const mes = hoje.slice(0, 7);
  const r = { aPagar: 0, qtdAPagar: 0, previsto: 0, pagoMes: 0 };
  for (const l of linhas) {
    const s = situacao(l, hoje);
    if (s === 'pago') { if (l.pago_em && mesDoPagamento(l.pago_em) === mes) r.pagoMes += totalLinha(l); continue; }
    if (!l.ativo) continue;
    if (s === 'a_pagar') { r.aPagar += totalLinha(l); r.qtdAPagar++; } else r.previsto += totalLinha(l);
  }
  return r;
}

export interface GrupoRecreador { profissional_id: string; nome: string; pix_chave: string | null; linhas: LinhaCache[]; total: number }
/** Agrupa por recreador, do maior total para o menor. */
export function porRecreador(linhas: LinhaCache[]): GrupoRecreador[] {
  const m = new Map<string, GrupoRecreador>();
  for (const l of linhas) {
    const g = m.get(l.profissional_id) ?? { profissional_id: l.profissional_id, nome: l.nome, pix_chave: l.pix_chave, linhas: [], total: 0 };
    g.linhas.push(l); g.total += totalLinha(l);
    m.set(l.profissional_id, g);
  }
  return [...m.values()].map(g => ({ ...g, linhas: g.linhas.sort((a, b) => a.data_evento.localeCompare(b.data_evento)) }))
    .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome));
}

/** Lembretes de cachê: a partir do dia da festa, um por recreador com cachê ainda não pago. */
export function lembretesCache(linhas: LinhaCache[], hoje = hojeISO()): Lembrete[] {
  const devidas = linhas.filter(l => l.ativo && situacao(l, hoje) === 'a_pagar');
  return porRecreador(devidas).map(g => {
    const maisAntiga = g.linhas[0].data_evento;
    const dias = Math.round((Date.parse(hoje) - Date.parse(maisAntiga)) / 86_400_000);
    const quando = dias <= 0 ? 'festa de hoje' : dias === 1 ? 'desde ontem' : `desde ${formatDateBR(maisAntiga)}`;
    return {
      chave: `cache-${g.profissional_id}`, tipo: 'cache' as const, clienteId: '',
      texto: `Pagar o cachê de ${g.nome}: ${formatCurrencyBR(g.total)} (${g.linhas.length} festa${g.linhas.length > 1 ? 's' : ''}, ${quando}).`,
      urgencia: -dias,
    };
  });
}
