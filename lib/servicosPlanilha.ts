import { lerCSV } from './crm';
import { montarCSV } from './exportar';
import { UNIDADES, numeroBR, type Servico } from './orcamento';

/** Quantas linhas uma planilha pode ter por importação. */
export const MAX_LINHAS_SERVICOS = 500;

export type AcaoServico = 'novo' | 'atualizar' | 'igual';
export interface ServicoImportado { linha: number; nome: string; preco: number; unidade: string; acao: AcaoServico; id?: string }
export interface ErroPlanilha { linha: number; motivo: string }
export interface PreviaServicos { itens: ServicoImportado[]; erros: ErroPlanilha[]; erroGeral: string | null }

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export const chaveServico = semAcento;

/** Cabeçalho da planilha de serviços (o mesmo na exportação e no que a importação espera). */
export const CABECALHO_SERVICOS = ['Serviço', 'Preço (R$)', 'Cobrança'];

/** "festa", "Por Festa", "pessoas" etc. viram uma das unidades do sistema; null se não reconhecer. */
export function unidadeDaPlanilha(texto: string): string | null {
  const t = semAcento(texto).replace(/^por /, '').replace(/^a /, '');
  if (!t) return null;
  const mapa: [string, string][] = [
    ['festa', 'por festa'], ['evento', 'por festa'], ['hora', 'por hora'], ['h', 'por hora'], ['crianca', 'por criança'],
    ['pessoa', 'por pessoa'], ['convidado', 'por pessoa'], ['recreador', 'por recreador'], ['dia', 'por dia'], ['diaria', 'por dia'],
  ];
  const achou = mapa.find(([k]) => t === k || t === `${k}s` || (k.length > 1 && t.startsWith(k)));
  if (achou) return achou[1];
  return UNIDADES.find(u => semAcento(u) === semAcento(texto)) ?? null;
}

function precoDaCelula(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 && v <= 1_000_000 ? Math.round(v * 100) / 100 : null;
  const t = String(v).replace(/r\$/gi, '').replace(/\s/g, '');
  if (!t) return 0;
  if (!/^\d[\d.,]*$/.test(t)) return null;
  const n = numeroBR(t);
  return Number.isFinite(n) && n >= 0 && n <= 1_000_000 ? Math.round(n * 100) / 100 : null;
}

const texto = (v: unknown) => (v === null || v === undefined ? '' : String(v)).trim();

/**
 * Valida as linhas da planilha (1ª linha = cabeçalho) contra a lista atual.
 * Nunca apaga nada: serviço que já existe (mesmo nome) só tem preço/cobrança atualizados; o que não está na planilha fica como está.
 */
export function servicosDaPlanilha(linhas: unknown[][], existentes: Pick<Servico, 'id' | 'nome' | 'preco' | 'unidade'>[]): PreviaServicos {
  const vazio = (erroGeral: string): PreviaServicos => ({ itens: [], erros: [], erroGeral });
  if (linhas.length < 2) return vazio('A planilha precisa de um cabeçalho e ao menos uma linha.');
  const cab = linhas[0].map(c => semAcento(texto(c)));
  const col = (...nomes: string[]) => cab.findIndex(h => nomes.some(n => h === n || h.startsWith(n)));
  const iNome = col('servico', 'nome');
  const iPreco = col('preco', 'valor');
  const iUn = col('cobranca', 'tipo', 'unidade', 'cobrado');
  if (iNome < 0) return vazio('Não achei a coluna "Serviço" (ou "Nome") no cabeçalho.');
  if (iPreco < 0) return vazio('Não achei a coluna "Preço" no cabeçalho.');
  const dados = linhas.slice(1);
  if (dados.length > MAX_LINHAS_SERVICOS) return vazio(`A planilha tem linhas demais (máximo ${MAX_LINHAS_SERVICOS} por vez).`);

  const porNome = new Map(existentes.map(s => [chaveServico(s.nome), s]));
  const vistos = new Set<string>();
  const itens: ServicoImportado[] = [];
  const erros: ErroPlanilha[] = [];
  dados.forEach((l, i) => {
    const linha = i + 2; // número da linha na planilha (cabeçalho = 1)
    if (l.every(c => !texto(c))) return;
    const nome = texto(l[iNome]).replace(/\s+/g, ' ');
    if (!nome) { erros.push({ linha, motivo: 'sem nome do serviço' }); return; }
    if (nome.length > 80) { erros.push({ linha, motivo: `nome com mais de 80 letras ("${nome.slice(0, 20)}…")` }); return; }
    const chave = chaveServico(nome);
    if (vistos.has(chave)) { erros.push({ linha, motivo: `"${nome}" aparece mais de uma vez na planilha` }); return; }
    const preco = precoDaCelula(l[iPreco]);
    if (preco === null) { erros.push({ linha, motivo: `preço inválido em "${nome}" (use números, como 1.200,50)` }); return; }
    const bruta = iUn >= 0 ? texto(l[iUn]) : '';
    const unidade = bruta ? unidadeDaPlanilha(bruta) : 'por festa';
    if (!unidade) { erros.push({ linha, motivo: `cobrança "${bruta}" não reconhecida em "${nome}" (use: ${UNIDADES.join(', ')})` }); return; }
    vistos.add(chave);
    const atual = porNome.get(chave);
    const acao: AcaoServico = !atual ? 'novo' : atual.preco === preco && atual.unidade === unidade ? 'igual' : 'atualizar';
    itens.push({ linha, nome, preco, unidade, acao, id: atual?.id });
  });
  if (!itens.length && !erros.length) return vazio('Nenhum serviço encontrado na planilha.');
  return { itens, erros, erroGeral: null };
}

const linhasExport = (lista: Pick<Servico, 'nome' | 'preco' | 'unidade'>[]) => lista.map(s => [s.nome, Number(s.preco), s.unidade] as const);

/** CSV para o Excel brasileiro (a mesma planilha que a importação lê). */
export function csvServicos(lista: Pick<Servico, 'nome' | 'preco' | 'unidade'>[]): string {
  return montarCSV(CABECALHO_SERVICOS, linhasExport(lista).map(l => [...l]));
}

/** Arquivo .xlsx com a lista atual. */
export async function xlsxServicos(lista: Pick<Servico, 'nome' | 'preco' | 'unidade'>[]): Promise<Blob> {
  const { default: escrever } = await import('write-excel-file/universal-single-thread');
  const cab = CABECALHO_SERVICOS.map(value => ({ value, fontWeight: 'bold' as const }));
  const dados = [cab, ...linhasExport(lista).map(([nome, preco, un]) => [{ value: nome }, { value: preco, type: Number, format: '#,##0.00' }, { value: un }])];
  return escrever(dados as never, { columns: [{ width: 40 }, { width: 14 }, { width: 18 }] } as never).toBlob();
}

/** Lê .xlsx ou .csv e devolve as linhas (1ª = cabeçalho). */
export async function lerPlanilha(arq: File): Promise<unknown[][]> {
  if (/\.xlsx$/i.test(arq.name)) {
    const { readSheet } = await import('read-excel-file/universal-single-thread');
    return (await readSheet(arq)) as unknown[][];
  }
  return lerCSV(await arq.text());
}

export function baixarBlob(nome: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
