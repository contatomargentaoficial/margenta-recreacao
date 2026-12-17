import { formatCurrencyBR, formatDateBR, hojeISO } from './utils';
import type { Lembrete } from './crm';

/** Uma linha de cachê: um recreador confirmado em uma festa (vem de equipe_a_pagar). */
export interface LinhaCache {
  evento_id: string; titulo: string; data_evento: string; profissional_id: string; nome: string; pix_chave: string | null;
  talento: string | null;
  /** Cachê da vaga; null = "a combinar" e ainda sem valor definido pela empresa. */
  cache: number | null; ajuste: number; observacao: string | null; pago_em: string | null;
  /** false = já foi pago, mas depois saiu da escala (ou a festa foi cancelada); fica só no histórico. */
  ativo: boolean;
  /** A vaga foi aberta com cachê "a combinar" (o valor é definido por recreador). */
  a_combinar?: boolean;
}

/** Recreador convidado/pendente em festa que já aconteceu: não confirmou (ou precisa reconfirmar), então não entra em "a pagar". */
export interface LinhaAguardando { evento_id: string; titulo: string; data_evento: string; profissional_id: string; nome: string; talento: string | null; aviso: string | null }

/** Cachê "a combinar" que a empresa ainda não definiu: não entra nas somas e não pode ser marcado como pago. */
export const semValor = (l: LinhaCache) => l.cache === null;
/** Quanto pagar (cachê + ajuste), ou null enquanto o valor não foi definido. */
export const totalLinha = (l: LinhaCache): number | null => (l.cache === null ? null : l.cache + l.ajuste);
/** pago; a pagar (a festa já aconteceu ou é hoje: o pagamento é no fim da festa); ou previsto (festa ainda por vir). */
export type SituacaoCache = 'pago' | 'a_pagar' | 'previsto';
export const situacao = (l: LinhaCache, hoje = hojeISO()): SituacaoCache =>
  l.pago_em ? 'pago' : l.data_evento <= hoje ? 'a_pagar' : 'previsto';

export const normalizarLinhas = (d: unknown): LinhaCache[] =>
  ((d as LinhaCache[] | null) ?? []).map(l => ({ ...l, cache: l.cache === null || l.cache === undefined ? null : Number(l.cache), ajuste: Number(l.ajuste) }));

/** Mês (AAAA-MM) em que o pagamento foi marcado, no horário de Brasília. */
export const mesDoPagamento = (pagoEm: string) => new Date(pagoEm).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 7);

export interface ResumoEquipe { aPagar: number; qtdAPagar: number; previsto: number; pagoMes: number; qtdADefinir: number }
export function resumoEquipe(linhas: LinhaCache[], hoje = hojeISO()): ResumoEquipe {
  const mes = hoje.slice(0, 7);
  const r = { aPagar: 0, qtdAPagar: 0, previsto: 0, pagoMes: 0, qtdADefinir: 0 };
  for (const l of linhas) {
    const s = situacao(l, hoje);
    if (s === 'pago') { if (l.pago_em && mesDoPagamento(l.pago_em) === mes) r.pagoMes += totalLinha(l) ?? 0; continue; }
    if (!l.ativo) continue;
    const t = totalLinha(l);
    if (t === null) { r.qtdADefinir++; continue; }   // a combinar: nunca soma como zero
    if (s === 'a_pagar') { r.aPagar += t; r.qtdAPagar++; } else r.previsto += t;
  }
  return r;
}

export interface GrupoRecreador { profissional_id: string; nome: string; pix_chave: string | null; linhas: LinhaCache[]; total: number; qtdADefinir: number }
/** Agrupa por recreador, do maior total para o menor. */
export function porRecreador(linhas: LinhaCache[]): GrupoRecreador[] {
  const m = new Map<string, GrupoRecreador>();
  for (const l of linhas) {
    const g = m.get(l.profissional_id) ?? { profissional_id: l.profissional_id, nome: l.nome, pix_chave: l.pix_chave, linhas: [], total: 0, qtdADefinir: 0 };
    g.linhas.push(l);
    const t = totalLinha(l);
    if (t === null) g.qtdADefinir++; else g.total += t;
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
    const aDefinir = g.qtdADefinir > 0 ? `${g.qtdADefinir} festa${g.qtdADefinir > 1 ? 's' : ''} com cachê a definir` : '';
    const comValor = g.linhas.length - g.qtdADefinir;
    const texto = comValor === 0
      ? `Definir o cachê a combinar de ${g.nome} (${aDefinir}, ${quando}).`
      : `Pagar o cachê de ${g.nome}: ${formatCurrencyBR(g.total)} (${comValor} festa${comValor > 1 ? 's' : ''}, ${quando})${aDefinir ? `. Falta definir o valor de ${aDefinir.replace(' com cachê a definir', '')}` : ''}.`;
    return {
      chave: `cache-${g.profissional_id}`, tipo: 'cache' as const, clienteId: '',
      texto,
      urgencia: -dias,
    };
  });
}
