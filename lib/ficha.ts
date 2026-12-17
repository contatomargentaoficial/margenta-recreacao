import { diasEntre } from './crm';
import type { Cliente, Filho, Negocio } from './crm';
import type { ResumoOrcamento } from './orcamento';
import { hojeISO } from './utils';

export const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];
export const FAIXAS_ETARIAS = ['0 a 2 anos', '3 a 5 anos', '6 a 8 anos', '9 a 12 anos', '13 a 17 anos', 'Adultos', 'Todas as idades'];

export const soDigitos = (s: string) => s.replace(/\D/g, '');

export function formatarCep(s: string | null | undefined) {
  const d = soDigitos(s ?? '').slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

export function formatarCpf(s: string | null | undefined) {
  const d = soDigitos(s ?? '').slice(0, 11);
  return d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
}

/** Confere os dígitos verificadores do CPF (sem consultar nenhum serviço). */
export function cpfValido(s: string): boolean {
  const d = soDigitos(s);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dig = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += +d[i] * (n + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dig(9) === +d[9] && dig(10) === +d[10];
}

/** Idade em anos completos (ou meses, para menores de 2 anos) numa data de referência. */
export function idadeTexto(nascimentoISO: string | null, hoje = hojeISO()): string | null {
  if (!nascimentoISO) return null;
  const [ny, nm, nd] = nascimentoISO.split('-').map(Number);
  const [hy, hm, hd] = hoje.split('-').map(Number);
  if (!ny || !hy || nascimentoISO > hoje) return null;
  const meses = (hy - ny) * 12 + (hm - nm) - (hd < nd ? 1 : 0);
  if (meses < 24) return `${meses} ${meses === 1 ? 'mês' : 'meses'}`;
  const anos = Math.floor(meses / 12);
  return `${anos} anos`;
}

/** Anos que o filho faz no próximo aniversário e quando é (para lembrar de reativar o cliente). */
export function proximoAniversario(nascimentoISO: string | null, hoje = hojeISO()): { data: string; anos: number; dias: number } | null {
  if (!nascimentoISO) return null;
  const [ny, nm, nd] = nascimentoISO.split('-').map(Number);
  const hy = +hoje.slice(0, 4);
  if (!ny || nascimentoISO > hoje) return null;
  const dia = nm === 2 && nd === 29 ? 28 : nd;
  const doAno = (y: number) => `${y}-${String(nm).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
  let data = doAno(hy);
  let anos = hy - ny;
  if (data < hoje) { data = doAno(hy + 1); anos += 1; }
  return { data, anos, dias: diasEntre(hoje, data) };
}

export type FaseFicha = 'inicial' | 'sinal' | 'posfesta';
export const FASES: Record<FaseFicha, string> = { inicial: 'Cadastro inicial', sinal: 'Depois do sinal', posfesta: 'Pós-festa' };

export interface ItemFicha { fase: FaseFicha; rotulo: string; ok: boolean }
export interface ProgressoFicha {
  percentual: number;
  /** Itens já cobrados (das fases em andamento). */
  itens: ItemFicha[];
  pendentes: ItemFicha[];
  /** Fases que ainda não se aplicam (ex.: pós-festa antes da festa acontecer). */
  fasesFuturas: FaseFicha[];
  completa: boolean;
}

const tem = (s: string | null | undefined) => !!s?.trim();

/**
 * Quanto da ficha está preenchida. O preenchimento é em fases:
 *  - cadastro inicial (sempre): nome e telefone;
 *  - depois do sinal (quando há festa fechada ou realizada): e-mail, endereço completo, filhos, faixa etária, dor/desejo;
 *  - pós-festa (quando há festa realizada): nota e feedbacks de cada festa realizada.
 * CPF não conta: é opcional e só com consentimento.
 */
export function calcularFicha(c: Cliente, filhos: Filho[], negocios: Negocio[]): ProgressoFicha {
  const meus = negocios.filter(n => n.cliente_id === c.id);
  const comSinal = meus.some(n => n.status === 'fechado' || n.status === 'realizado');
  const realizadas = meus.filter(n => n.status === 'realizado');
  const todas = (fn: (n: Negocio) => boolean) => realizadas.every(fn);

  const inicial: ItemFicha[] = [
    { fase: 'inicial', rotulo: 'Nome', ok: tem(c.nome) },
    { fase: 'inicial', rotulo: 'Celular', ok: tem(c.telefone) },
  ];
  const sinal: ItemFicha[] = [
    { fase: 'sinal', rotulo: 'E-mail', ok: tem(c.email) },
    { fase: 'sinal', rotulo: 'CEP', ok: (c.cep ?? '').length === 8 },
    { fase: 'sinal', rotulo: 'Rua', ok: tem(c.rua) },
    { fase: 'sinal', rotulo: 'Número', ok: tem(c.numero) },
    { fase: 'sinal', rotulo: 'Bairro', ok: tem(c.bairro) },
    { fase: 'sinal', rotulo: 'Cidade', ok: tem(c.cidade) },
    { fase: 'sinal', rotulo: 'UF', ok: tem(c.uf) },
    { fase: 'sinal', rotulo: 'Filhos (ou marcar "sem filhos")', ok: c.sem_filhos || filhos.length > 0 },
    { fase: 'sinal', rotulo: 'Faixa etária', ok: tem(c.faixa_etaria) },
    { fase: 'sinal', rotulo: 'Principal dor/desejo', ok: tem(c.dor_desejo) },
  ];
  const pos: ItemFicha[] = [
    { fase: 'posfesta', rotulo: 'Nota da festa', ok: todas(n => n.nota_festa != null) },
    { fase: 'posfesta', rotulo: 'Feedback da equipe', ok: todas(n => tem(n.feedback_equipe)) },
    { fase: 'posfesta', rotulo: 'Feedback do contratante', ok: todas(n => tem(n.feedback_contratante)) },
  ];

  const itens = [...inicial, ...(comSinal ? sinal : []), ...(realizadas.length > 0 ? pos : [])];
  const fasesFuturas: FaseFicha[] = [...(comSinal ? [] : ['sinal' as const]), ...(realizadas.length > 0 ? [] : ['posfesta' as const])];
  const feitos = itens.filter(i => i.ok).length;
  const pendentes = itens.filter(i => !i.ok);
  return { percentual: Math.round((feitos / itens.length) * 100), itens, pendentes, fasesFuturas, completa: pendentes.length === 0 };
}

export interface EntradaHistorico {
  negocio: Negocio;
  /** Respostas do cliente ao orçamento pelo link (aceite, pedido de ajuste e o recado). */
  orcamento?: ResumoOrcamento;
}

/**
 * Histórico no fim da ficha. Quem já fez festa vê as festas (realizadas e as próximas) com detalhes;
 * quem nunca fez vê o histórico de negociação (orçamentos, aceite/ajuste, perda e o motivo).
 * Negociações que não viraram festa de um cliente com festas ficam em "outras".
 */
export function montarHistorico(negocios: Negocio[], resumos: ResumoOrcamento[], clienteId: string) {
  const resumo = new Map(resumos.map(r => [r.negocio_id, r]));
  const meus = negocios.filter(n => n.cliente_id === clienteId)
    .map<EntradaHistorico>(n => ({ negocio: n, orcamento: resumo.get(n.id) }));
  const porData = (a: EntradaHistorico, b: EntradaHistorico) => (b.negocio.data_evento ?? b.negocio.etapa_desde).localeCompare(a.negocio.data_evento ?? a.negocio.etapa_desde);
  const festas = meus.filter(e => e.negocio.status === 'realizado' || e.negocio.status === 'fechado').sort(porData);
  const outras = meus.filter(e => !(e.negocio.status === 'realizado' || e.negocio.status === 'fechado'))
    .sort((a, b) => b.negocio.etapa_desde.localeCompare(a.negocio.etapa_desde));
  const jaFezFesta = festas.some(e => e.negocio.status === 'realizado');
  return { modo: (jaFezFesta ? 'festas' : 'negociacao') as 'festas' | 'negociacao', festas, outras, todas: [...outras, ...festas].sort(porData) };
}
