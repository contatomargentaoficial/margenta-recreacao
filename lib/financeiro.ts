import { maisMeses } from './parcelas';
import { recebido, type DespesaFesta } from './margem';
import { porRecreador, totalLinha, type GrupoRecreador, type LinhaCache } from './equipe';
import type { Negocio } from './crm';

/**
 * Financeiro geral da empresa (etapa 5). SÓ O DONO vê.
 * Regime: tudo é contado no mês da DATA DA FESTA (receita, equipe, despesas da festa, nota fiscal),
 * e as despesas gerais no mês da data de cada uma. Nunca inventa valor: o que falta aparece como "não informado".
 */

export const CATEGORIAS_GERAIS = {
  fixa: 'Despesa fixa', marketing: 'Marketing', imposto: 'Imposto', equipamento: 'Equipamento', assinatura: 'Assinatura',
  itens_recreacao: 'Itens de recreação', bonus: 'Bônus', outros: 'Outros',
} as const;
export type CategoriaGeral = keyof typeof CATEGORIAS_GERAIS;

export interface DespesaGeral {
  id: string; descricao: string; valor: number; data: string; categoria: CategoriaGeral; recorrente: boolean; repetir_ate: string | null;
}
export const DESPESA_GERAL_COLUNAS = 'id, descricao, valor, data, categoria, recorrente, repetir_ate';
export const normalizarGerais = (d: unknown): DespesaGeral[] => ((d as DespesaGeral[] | null) ?? []).map(x => ({ ...x, valor: Number(x.valor) }));

export const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
export const MESES_LONGOS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

const centavos = (n: number) => Math.round(n * 100) / 100;

/** Datas em que a despesa cai dentro do ano. Despesa mensal repete no mesmo dia (dia 31 vira o último dia do mês). */
export function ocorrenciasNoAno(d: DespesaGeral, ano: number): { mes: number; data: string }[] {
  if (!d.recorrente) return d.data.startsWith(`${ano}-`) ? [{ mes: Number(d.data.slice(5, 7)) - 1, data: d.data }] : [];
  const [y0, m0] = d.data.split('-').map(Number);
  const saida: { mes: number; data: string }[] = [];
  for (let m = 0; m < 12; m++) {
    const k = (ano - y0) * 12 + (m - (m0 - 1));
    if (k < 0) continue;
    const data = maisMeses(d.data, k);
    if (d.repetir_ate && data > d.repetir_ate) continue;
    saida.push({ mes: m, data });
  }
  return saida;
}

export interface ConfigFinanceiro {
  /** % da nota fiscal sobre o valor da festa; null = não informado. */
  imposto: number | null;
  /** % do valor de cada festa descontado como depreciação; null = não informado. */
  depreciacao: number | null;
  /** % do resultado de cada festa que vira pró-labore dos sócios; null = não informado. */
  proLaborePercent: number | null;
}

/** Sócio: quanto do pró-labore e da comissão é dele (percentuais configuráveis; nomes só no banco, nunca no código). */
export interface Socio { id: string; nome: string; pro_labore_percent: number; comissao_percent: number }
export const SOCIO_COLUNAS = 'id, nome, pro_labore_percent, comissao_percent';
export const normalizarSocios = (d: unknown): Socio[] =>
  ((d as Socio[] | null) ?? []).map(x => ({ ...x, pro_labore_percent: Number(x.pro_labore_percent), comissao_percent: Number(x.comissao_percent) }));

export interface LinhaMes {
  /** 0 a 11; -1 na linha de total. */
  mes: number;
  festas: number;
  receita: number;
  despesaFesta: number;
  folha: number;
  comissao: number;
  gerais: number;
  /** Nota fiscal (imposto) das festas com nota; null se não há festa com nota. */
  nf: number | null;
  /** Receita menos todos os custos acima (parcial quando há aviso). */
  caixa: number;
  /** Depreciação das festas do mês (% sobre o valor de cada festa); null = % não informado. */
  depreciacao: number | null;
  /** Pró-labore dos sócios (% do resultado das festas do mês); null = % não informado. */
  proLabore: number | null;
  /** Saldo: caixa menos depreciação e pró-labore (o que foi informado). */
  saldo: number;
  /** Motivos de o mês estar incompleto, em português. */
  avisos: string[];
}

export interface EntradaResumo {
  ano: number; negocios: Negocio[]; despesasFesta: DespesaFesta[]; gerais: DespesaGeral[]; caches: LinhaCache[];
  config: ConfigFinanceiro; incluirFuturas: boolean; hoje: string;
}

/** O que a escala (equipe_a_pagar) guarda: festas de até 400 dias atrás. Antes disso a folha não é conhecida. */
export function inicioDaFolha(hoje: string): string {
  const [y, m, d] = hoje.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d - 400));
  return t.toISOString().slice(0, 10);
}

const mesDe = (iso: string | null) => (iso ? Number(iso.slice(5, 7)) - 1 : -1);

export function resumoAnual(e: EntradaResumo): { meses: LinhaMes[]; total: LinhaMes } {
  const inicioFolha = inicioDaFolha(e.hoje);
  const feitas = e.negocios.filter(n => (n.status === 'realizado' || (e.incluirFuturas && n.status === 'fechado')) && n.data_evento?.startsWith(`${e.ano}-`));
  const idsFesta = new Map(feitas.map(n => [n.id, n]));
  const meses: LinhaMes[] = [];
  for (let m = 0; m < 12; m++) {
    const doMes = feitas.filter(n => mesDe(n.data_evento) === m);
    const avisos: string[] = [];
    const receita = centavos(doMes.reduce((s, n) => s + n.valor, 0));
    const dFestas = e.despesasFesta.filter(d => idsFesta.get(d.negocio_id) && mesDe(idsFesta.get(d.negocio_id)!.data_evento) === m);
    const comissao = centavos(dFestas.filter(d => d.categoria === 'comissao').reduce((s, d) => s + d.valor, 0));
    const despesaFesta = centavos(dFestas.filter(d => d.categoria !== 'comissao').reduce((s, d) => s + d.valor, 0));
    const fimDoMes = `${e.ano}-${String(m + 1).padStart(2, '0')}-31`;
    const folhaConhecida = fimDoMes >= inicioFolha;
    const linhasFolha = e.caches.filter(l => l.data_evento.startsWith(`${e.ano}-`) && mesDe(l.data_evento) === m && (e.incluirFuturas || l.data_evento <= e.hoje));
    const folha = centavos(linhasFolha.reduce((s, l) => s + (totalLinha(l) ?? 0), 0));
    const aDefinir = linhasFolha.filter(l => totalLinha(l) === null).length;
    if (aDefinir > 0) avisos.push(`${aDefinir} cachê${aDefinir > 1 ? 's' : ''} a combinar sem valor definido`);
    if (!folhaConhecida && doMes.length > 0) avisos.push('folha de festas com mais de 13 meses não está disponível');
    const gerais = centavos(e.gerais.flatMap(d => ocorrenciasNoAno(d, e.ano).filter(o => o.mes === m).map(() => d.valor)).reduce((s, v) => s + v, 0));
    const comNf = doMes.filter(n => n.nf_emitida);
    let nf: number | null = null;
    if (comNf.length > 0) {
      if (e.config.imposto === null) avisos.push('há festa com nota fiscal, mas o imposto (%) não foi informado');
      else nf = centavos(comNf.reduce((s, n) => s + n.valor * e.config.imposto! / 100, 0));
    }
    const caixa = centavos(receita - despesaFesta - folha - comissao - gerais - (nf ?? 0));
    if (e.config.depreciacao === null) avisos.push('depreciação (%) não informada');
    const depreciacao = e.config.depreciacao === null ? null : centavos(doMes.reduce((s, n) => s + n.valor * e.config.depreciacao! / 100, 0));
    // Pró-labore: parte do resultado de cada festa (receita - equipe - despesas da festa sem comissão - nota); festa no prejuízo não gera pró-labore.
    let proLabore: number | null = null;
    if (doMes.length > 0 || e.config.proLaborePercent === null) {
      if (e.config.proLaborePercent === null) avisos.push('pró-labore: porcentagem não informada');
      else {
        const base = doMes.reduce((s, n) => {
          const equipe = e.caches.filter(l => n.evento_id && l.evento_id === n.evento_id && (e.incluirFuturas || l.data_evento <= e.hoje)).reduce((t, l) => t + (totalLinha(l) ?? 0), 0);
          const desp = e.despesasFesta.filter(d => d.negocio_id === n.id && d.categoria !== 'comissao').reduce((t, d) => t + d.valor, 0);
          const imp = n.nf_emitida && e.config.imposto !== null ? n.valor * e.config.imposto / 100 : 0;
          return s + Math.max(0, n.valor - equipe - desp - imp);
        }, 0);
        proLabore = centavos(base * e.config.proLaborePercent / 100);
      }
    } else proLabore = 0;
    meses.push({ mes: m, festas: doMes.length, receita, despesaFesta, folha, comissao, gerais, nf, caixa, depreciacao, proLabore, saldo: centavos(caixa - (depreciacao ?? 0) - (proLabore ?? 0)), avisos });
  }
  const soma = (f: (l: LinhaMes) => number) => centavos(meses.reduce((s, l) => s + f(l), 0));
  const nfs = meses.filter(l => l.nf !== null);
  const total: LinhaMes = {
    mes: -1, festas: soma(l => l.festas), receita: soma(l => l.receita), despesaFesta: soma(l => l.despesaFesta), folha: soma(l => l.folha),
    comissao: soma(l => l.comissao), gerais: soma(l => l.gerais), nf: nfs.length ? centavos(nfs.reduce((s, l) => s + l.nf!, 0)) : null,
    caixa: soma(l => l.caixa), depreciacao: e.config.depreciacao === null ? null : soma(l => l.depreciacao ?? 0),
    proLabore: e.config.proLaborePercent === null ? null : soma(l => l.proLabore ?? 0), saldo: soma(l => l.saldo),
    avisos: [...new Set(meses.flatMap(l => l.avisos))],
  };
  return { meses, total };
}

/** Parte da receita (0 a 100, uma casa), ou null se não há receita. */
export const percentualDaReceita = (valor: number, receita: number): number | null => (receita > 0 ? Math.round((valor / receita) * 1000) / 10 : null);

/** Receitas do mês: vêm dos pagamentos das festas (não há cadastro próprio). */
export interface LinhaReceita { negocio: Negocio; recebido: number; aReceber: number }
export function receitasDoMes(negocios: Negocio[], ano: number, mes: number, incluirFuturas: boolean): LinhaReceita[] {
  return negocios
    .filter(n => (n.status === 'realizado' || (incluirFuturas && n.status === 'fechado')) && n.data_evento?.startsWith(`${ano}-`) && mesDe(n.data_evento) === mes)
    .sort((a, b) => (a.data_evento ?? '').localeCompare(b.data_evento ?? ''))
    .map(n => { const r = recebido(n); return { negocio: n, recebido: r, aReceber: centavos(Math.max(n.valor - r, 0)) }; });
}

/** Folha do mês por recreador: total, nº de festas e situação do pagamento. */
export type SituacaoFolha = 'pago' | 'pendente' | 'parcial';
export interface FolhaRecreador extends GrupoRecreador { festas: number; situacaoPagto: SituacaoFolha }
export function folhaDoMes(caches: LinhaCache[], ano: number, mes: number): FolhaRecreador[] {
  const doMes = caches.filter(l => l.data_evento.startsWith(`${ano}-`) && mesDe(l.data_evento) === mes);
  return porRecreador(doMes).map(g => {
    const pagos = g.linhas.filter(l => l.pago_em).length;
    return { ...g, festas: g.linhas.length, situacaoPagto: pagos === g.linhas.length ? 'pago' : pagos === 0 ? 'pendente' : 'parcial' };
  });
}

export interface PartePro { socio: Socio; proLabore: number; comissao: number; total: number }
export interface DivisaoSocios { partes: PartePro[]; somaPro: number; somaComissao: number; avisos: string[] }

/** Divide o pró-labore e a comissão do período entre os sócios pelos percentuais cadastrados. */
export function dividirEntreSocios(socios: Socio[], proLabore: number, comissao: number): DivisaoSocios {
  const partes = socios.map(s => {
    const pro = centavos(proLabore * s.pro_labore_percent / 100);
    const com = centavos(comissao * s.comissao_percent / 100);
    return { socio: s, proLabore: pro, comissao: com, total: centavos(pro + com) };
  });
  const somaPro = centavos(socios.reduce((a, s) => a + s.pro_labore_percent, 0));
  const somaComissao = centavos(socios.reduce((a, s) => a + s.comissao_percent, 0));
  const avisos: string[] = [];
  if (socios.length === 0) avisos.push('nenhum sócio cadastrado');
  else {
    if (somaPro !== 100) avisos.push(`os percentuais do pró-labore somam ${somaPro}%, não 100%`);
    if (comissao > 0 && somaComissao !== 100) avisos.push(`os percentuais da comissão somam ${somaComissao}%, não 100%`);
  }
  return { partes, somaPro, somaComissao, avisos };
}
