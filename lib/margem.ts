import type { Negocio } from './crm';

/**
 * Histórico e margem por cliente (etapa 4). SÓ O DONO vê custos e lucro.
 * Regra de ouro: nunca inventar valor. Sem custo informado não há margem: mostra "custo não informado".
 */

export const CATEGORIAS_DESPESA = {
  comissao: 'Comissão', equipe_extra: 'Equipe extra', material: 'Material', transporte: 'Transporte',
  alimentacao: 'Alimentação', aluguel: 'Aluguel de espaço/equipamento', outros: 'Outros',
} as const;
export type CategoriaDespesa = keyof typeof CATEGORIAS_DESPESA;

export interface DespesaFesta { id: string; negocio_id: string; descricao: string; valor: number; data: string | null; categoria: CategoriaDespesa }
export const DESPESA_COLUNAS = 'id, negocio_id, descricao, valor, data, categoria';

/** Cachê da equipe de uma festa (vem de equipe_custo_eventos; null = nenhum recreador confirmado). */
export interface CustoEquipe { evento_id: string; total: number; qtd: number; qtd_a_definir: number }
export const normalizarCustoEquipe = (d: unknown): CustoEquipe[] =>
  ((d as CustoEquipe[] | null) ?? []).map(x => ({ ...x, total: Number(x.total), qtd: Number(x.qtd), qtd_a_definir: Number(x.qtd_a_definir) }));

const centavos = (n: number) => Math.round(n * 100) / 100;

/** Quanto o cliente já pagou: tudo se quitou; senão o sinal pago mais as parcelas pagas (nunca acima do valor). */
export function recebido(n: Negocio): number {
  if (n.saldo_pago) return n.valor;
  return centavos(Math.min(n.valor, (n.sinal_pago ? n.sinal_valor : 0) + (n.parcelas_pagas ?? 0)));
}

export type SituacaoCusto = 'ok' | 'incompleto' | 'nao_informado';

export interface MargemFesta {
  negocio: Negocio;
  receita: number;
  recebido: number;
  aReceber: number;
  equipe: { total: number; qtd: number; aDefinir: number };
  despesas: DespesaFesta[];
  despesasTotal: number;
  /** Imposto da nota: null se a festa não tem nota, ou se a nota existe mas o percentual não foi configurado. */
  imposto: number | null;
  impostoSemPercentual: boolean;
  /** Depreciação da festa (% sobre o valor); null se o percentual não foi informado. */
  depreciacao: number | null;
  custo: number;
  situacao: SituacaoCusto;
  /** Só existem quando o custo está completo (situacao === 'ok'). */
  resultado: number | null;
  margem: number | null;
  /** Motivos de o custo estar incompleto, em português. */
  avisos: string[];
}

export function margemDaFesta(n: Negocio, despesas: DespesaFesta[], equipe: CustoEquipe | undefined, impostoPercent: number | null, depreciacaoPercent: number | null = null): MargemFesta {
  const minhas = despesas.filter(d => d.negocio_id === n.id);
  const despesasTotal = centavos(minhas.reduce((s, d) => s + d.valor, 0));
  const eq = { total: equipe?.total ?? 0, qtd: equipe?.qtd ?? 0, aDefinir: equipe?.qtd_a_definir ?? 0 };
  const impostoSemPercentual = n.nf_emitida && impostoPercent === null;
  const imposto = n.nf_emitida && impostoPercent !== null ? centavos(n.valor * impostoPercent / 100) : null;
  const depreciacao = depreciacaoPercent !== null ? centavos(n.valor * depreciacaoPercent / 100) : null;
  const custo = centavos(eq.total + despesasTotal + (imposto ?? 0) + (depreciacao ?? 0));
  const avisos: string[] = [];
  if (eq.aDefinir > 0) avisos.push(`${eq.aDefinir} cachê${eq.aDefinir > 1 ? 's' : ''} a combinar sem valor definido`);
  if (impostoSemPercentual) avisos.push('nota fiscal marcada, mas o imposto (%) não foi informado');
  if (depreciacaoPercent === null) avisos.push('depreciação (%) não informada');
  const temCusto = eq.qtd > 0 || minhas.length > 0;
  const situacao: SituacaoCusto = !temCusto ? 'nao_informado' : avisos.length > 0 ? 'incompleto' : 'ok';
  const resultado = situacao === 'ok' ? centavos(n.valor - custo) : null;
  const margem = resultado !== null && n.valor > 0 ? Math.round((resultado / n.valor) * 1000) / 10 : null;
  const rec = recebido(n);
  return { negocio: n, receita: n.valor, recebido: rec, aReceber: centavos(Math.max(n.valor - rec, 0)), equipe: eq, despesas: minhas, despesasTotal, imposto, impostoSemPercentual, depreciacao, custo, situacao, resultado, margem, avisos };
}

export interface TotalCliente {
  festas: number;
  receita: number;
  recebido: number;
  ticketMedio: number | null;
  /** Festas realizadas com custo completo: só estas entram em custo, lucro e margem. */
  comCusto: number;
  receitaComCusto: number;
  custo: number;
  lucro: number | null;
  margem: number | null;
  futuras: number;
  receitaFutura: number;
}

/** Totais do cliente nas festas REALIZADAS (as futuras aparecem à parte, são previsão). */
export function totalDoCliente(festas: MargemFesta[]): TotalCliente {
  const feitas = festas.filter(f => f.negocio.status === 'realizado');
  const futuras = festas.filter(f => f.negocio.status === 'fechado');
  const ok = feitas.filter(f => f.situacao === 'ok');
  const receita = centavos(feitas.reduce((s, f) => s + f.receita, 0));
  const receitaComCusto = centavos(ok.reduce((s, f) => s + f.receita, 0));
  const custo = centavos(ok.reduce((s, f) => s + f.custo, 0));
  const lucro = ok.length > 0 ? centavos(receitaComCusto - custo) : null;
  return {
    festas: feitas.length, receita, recebido: centavos(feitas.reduce((s, f) => s + f.recebido, 0)),
    ticketMedio: feitas.length > 0 ? centavos(receita / feitas.length) : null,
    comCusto: ok.length, receitaComCusto, custo, lucro,
    margem: lucro !== null && receitaComCusto > 0 ? Math.round((lucro / receitaComCusto) * 1000) / 10 : null,
    futuras: futuras.length, receitaFutura: centavos(futuras.reduce((s, f) => s + f.receita, 0)),
  };
}

export interface ItemCusto { rotulo: string; valor: number }
export interface DetalheCustoFesta { negocio: Negocio; itens: ItemCusto[]; total: number; entra: boolean }

/** Detalhe do que compõe o custo do cliente, por festa realizada. `entra` = a festa soma no total (custo completo). */
export function detalheCusto(festas: MargemFesta[]): { festas: DetalheCustoFesta[]; total: number } {
  const lista = festas.filter(f => f.negocio.status === 'realizado' && f.situacao !== 'nao_informado').map(f => {
    const itens: ItemCusto[] = [];
    if (f.equipe.qtd > 0) itens.push({ rotulo: `Equipe (cachê da escala, ${f.equipe.qtd} ${f.equipe.qtd === 1 ? 'pessoa' : 'pessoas'})`, valor: f.equipe.total });
    for (const d of f.despesas) itens.push({ rotulo: `${d.descricao} (${CATEGORIAS_DESPESA[d.categoria]})`, valor: d.valor });
    if (f.imposto !== null) itens.push({ rotulo: 'Imposto da nota', valor: f.imposto });
    if (f.depreciacao !== null) itens.push({ rotulo: 'Depreciação', valor: f.depreciacao });
    return { negocio: f.negocio, itens, total: f.custo, entra: f.situacao === 'ok' };
  });
  return { festas: lista, total: centavos(lista.filter(f => f.entra).reduce((s, f) => s + f.total, 0)) };
}

export const formatarMargem = (m: number | null) => (m === null ? '—' : `${m.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);

/** Festas do cliente que entram no histórico (realizadas e futuras fechadas), da mais recente para a mais antiga. */
export const festasDoCliente = (negocios: Negocio[], clienteId: string) =>
  negocios.filter(n => n.cliente_id === clienteId && (n.status === 'realizado' || n.status === 'fechado'))
    .sort((a, b) => (b.data_evento ?? b.etapa_desde).localeCompare(a.data_evento ?? a.etapa_desde));
