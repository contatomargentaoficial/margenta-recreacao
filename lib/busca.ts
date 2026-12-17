import { type Cliente, type Filho, type Negocio, type Origem, type StatusNegocio } from './crm';
import { calcularFicha } from './ficha';

/** Escolhas da busca de clientes. Campo vazio = não filtra. */
export interface Filtros {
  texto: string;
  origem: Origem | '';
  cidade: string;
  bairro: string;
  faixa_etaria: string;
  /** Ficha preenchida ou pendente. */
  ficha: '' | 'completa' | 'pendente';
  // Os filtros abaixo olham as festas/negócios do cliente: basta uma festa que cumpra todos juntos.
  status: StatusNegocio | '';
  segmento: string;
  servico: string;
  tema: string;
  pagamento: string;
  /** Datas da festa, AAAA-MM-DD. */
  data_de: string;
  data_ate: string;
  valor_min: string;
  valor_max: string;
  /** Nota mínima da festa (1 a 5). */
  nota_min: string;
}

export const FILTROS_VAZIOS: Filtros = {
  texto: '', origem: '', cidade: '', bairro: '', faixa_etaria: '', ficha: '', status: '', segmento: '', servico: '', tema: '',
  pagamento: '', data_de: '', data_ate: '', valor_min: '', valor_max: '', nota_min: '',
};

const norm = (s: string | null | undefined) => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const num = (s: string) => { const n = Number(s.replace(/\./g, '').replace(',', '.')); return s.trim() && Number.isFinite(n) ? n : null; };

/** Quantos filtros estão ligados (para o selo do botão "Filtros"). */
export function filtrosAtivos(f: Filtros): number {
  return (Object.keys(f) as (keyof Filtros)[]).filter(k => k !== 'texto' && f[k] !== '').length;
}

/** Aceita só chaves e valores de texto conhecidos (um filtro salvo antigo ou editado à mão não quebra a tela). */
export function lerFiltros(bruto: unknown): Filtros {
  const out = { ...FILTROS_VAZIOS };
  if (!bruto || typeof bruto !== 'object') return out;
  for (const k of Object.keys(out) as (keyof Filtros)[]) {
    const v = (bruto as Record<string, unknown>)[k];
    if (typeof v === 'string') (out as Record<string, string>)[k] = v.slice(0, 120);
  }
  return out;
}

const negocioCumpre = (n: Negocio, f: Filtros): boolean => {
  if (f.status && n.status !== f.status) return false;
  if (f.segmento && n.segmento !== f.segmento) return false;
  if (f.servico && !n.servicos.includes(f.servico)) return false;
  if (f.tema && !norm(n.tema).includes(norm(f.tema))) return false;
  if (f.pagamento && n.condicao_pagto !== f.pagamento) return false;
  if (f.data_de && (!n.data_evento || n.data_evento < f.data_de)) return false;
  if (f.data_ate && (!n.data_evento || n.data_evento > f.data_ate)) return false;
  const min = num(f.valor_min), max = num(f.valor_max);
  if (min != null && n.valor < min) return false;
  if (max != null && n.valor > max) return false;
  const nota = num(f.nota_min);
  if (nota != null && (n.nota_festa ?? 0) < nota) return false;
  return true;
};

const temFiltroDeFesta = (f: Filtros) =>
  !!(f.status || f.segmento || f.servico || f.tema.trim() || f.pagamento || f.data_de || f.data_ate || f.valor_min.trim() || f.valor_max.trim() || f.nota_min);

/** Clientes que passam por todos os filtros. */
export function filtrarClientes(clientes: Cliente[], negocios: Negocio[], filhos: Filho[], f: Filtros): Cliente[] {
  const q = norm(f.texto);
  const digitos = f.texto.replace(/\D/g, '');
  const porCliente = new Map<string, Negocio[]>();
  for (const n of negocios) porCliente.set(n.cliente_id, [...(porCliente.get(n.cliente_id) ?? []), n]);
  const festaFiltro = temFiltroDeFesta(f);
  return clientes.filter(c => {
    if (q && !(norm(c.nome).includes(q) || norm(c.email).includes(q) || (digitos.length >= 3 && (c.telefone ?? '').replace(/\D/g, '').includes(digitos)) || norm(c.telefone).includes(q))) return false;
    if (f.origem && c.origem !== f.origem) return false;
    if (f.cidade && norm(c.cidade) !== norm(f.cidade)) return false;
    if (f.bairro && !norm(c.bairro).includes(norm(f.bairro))) return false;
    if (f.faixa_etaria && c.faixa_etaria !== f.faixa_etaria) return false;
    const meus = porCliente.get(c.id) ?? [];
    if (festaFiltro && !meus.some(n => negocioCumpre(n, f))) return false;
    if (f.ficha) {
      const completa = calcularFicha(c, filhos.filter(k => k.cliente_id === c.id), negocios).completa;
      if ((f.ficha === 'completa') !== completa) return false;
    }
    return true;
  });
}

/** Valores já usados (cidades, bairros, temas...) para sugerir nas caixas de escolha. */
export function valoresUsados(clientes: Cliente[], negocios: Negocio[]) {
  const uniq = (xs: (string | null | undefined)[]) => [...new Set(xs.map(x => x?.trim()).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  return {
    cidades: uniq(clientes.map(c => c.cidade)),
    faixas: uniq(clientes.map(c => c.faixa_etaria)),
    pagamentos: uniq(negocios.map(n => n.condicao_pagto)),
  };
}
