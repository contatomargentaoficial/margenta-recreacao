import { ORIGENS, STATUS, aReceber, type Cliente, type Negocio } from './crm';
import { situacao, totalLinha, type LinhaCache } from './equipe';
import { MESES_LONGOS, type DivisaoSocios, type FolhaRecreador, type LinhaMes } from './financeiro';
import { hojeISO } from './utils';

type Celula = string | number | boolean | null | undefined;

/** Texto que o Excel poderia tratar como fórmula (=, +, -, @) ganha um apóstrofo na frente. */
const seguro = (s: string) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);

function celula(v: Celula): string {
  if (v === null || v === undefined) return '';
  // Número com vírgula decimal, como o Excel em português espera.
  const t = typeof v === 'number' ? String(v).replace('.', ',') : typeof v === 'boolean' ? (v ? 'Sim' : 'Não') : seguro(v);
  return /[";\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

/** CSV para o Excel brasileiro: separador ponto e vírgula, UTF-8 com BOM, quebra de linha do Windows. */
export function montarCSV(cabecalho: string[], linhas: Celula[][]): string {
  return '﻿' + [cabecalho, ...linhas].map(l => l.map(celula).join(';')).join('\r\n') + '\r\n';
}

const dataBR = (iso: string | null | undefined) => (iso ? iso.split('-').reverse().join('/') : '');
const hora = (h: string | null | undefined) => (h ? h.slice(0, 5) : '');

export function csvClientes(clientes: Cliente[]): string {
  return montarCSV(['Nome', 'Telefone', 'Origem', 'Observações'],
    clientes.map(c => [c.nome, c.telefone, ORIGENS[c.origem] ?? c.origem, c.observacoes]));
}

/**
 * Festas (todas as etapas do funil). Não leva a data de nascimento do homenageado:
 * é dado de criança e não é preciso para contabilidade nem para backup útil.
 */
export function csvFestas(clientes: Cliente[], negocios: Negocio[]): string {
  const nome = new Map(clientes.map(c => [c.id, c.nome]));
  const ordenados = [...negocios].sort((a, b) => (b.data_evento ?? '').localeCompare(a.data_evento ?? ''));
  return montarCSV(
    ['Data', 'Cliente', 'Festa', 'Situação', 'Segmento', 'Tema', 'Homenageado', 'Serviços', 'Horário início', 'Horário fim', 'Local', 'Crianças',
      'Valor da festa', 'Sinal combinado', 'Sinal pago', 'Saldo pago', 'A receber', 'Condição de pagamento', 'Motivo da perda', 'Observações'],
    ordenados.map(n => [
      dataBR(n.data_evento), nome.get(n.cliente_id) ?? '', n.titulo, STATUS[n.status], n.segmento, n.tema, n.homenageado, n.servicos.join(', '),
      hora(n.horario), hora(n.horario_fim), n.local, n.criancas, n.valor, n.sinal_valor, n.sinal_pago, n.saldo_pago, aReceber(n),
      n.condicao_pagto, n.motivo_perda, n.descricao,
    ]),
  );
}

const ROTULO_SIT = { pago: 'Pago', a_pagar: 'A pagar', previsto: 'Previsto' } as const;

/** Cachês da equipe: uma linha por recreador por festa, para a folha e a contabilidade. */
export function csvEquipe(linhas: LinhaCache[], hoje = hojeISO()): string {
  const ordenadas = [...linhas].sort((a, b) => b.data_evento.localeCompare(a.data_evento) || a.nome.localeCompare(b.nome));
  return montarCSV(
    ['Data da festa', 'Festa', 'Recreador', 'Função', 'Chave PIX', 'Cachê', 'Ajuste', 'Total', 'Situação', 'Pago em', 'Ainda na escala', 'Observação'],
    ordenadas.map(l => [
      dataBR(l.data_evento), l.titulo, l.nome, l.talento, l.pix_chave, l.cache, l.ajuste, totalLinha(l), ROTULO_SIT[situacao(l, hoje)],
      l.pago_em ? new Date(l.pago_em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '', l.ativo, l.observacao,
    ]),
  );
}

export function baixarArquivo(nome: string, conteudo: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const ROTULO_FOLHA = { pago: 'Pago', pendente: 'Pendente', parcial: 'Parcialmente pago' } as const;

/** Folha de um mês: uma linha por recreador. Cachê "a combinar" sem valor fica de fora do total e vai na coluna "A definir". */
export function csvFolha(grupos: FolhaRecreador[]): string {
  return montarCSV(['Recreador', 'Chave PIX', 'Festas no mês', 'Total do mês', 'Cachês a definir', 'Situação'],
    grupos.map(g => [g.nome, g.pix_chave, g.festas, g.total, g.qtdADefinir, ROTULO_FOLHA[g.situacaoPagto]]));
}

/** Resumo mensal do ano (jan a dez e total). Vazio onde não há valor informado. */
export function csvResumo(meses: LinhaMes[], total: LinhaMes): string {
  const cab = ['Linha', ...meses.map(m => MESES_LONGOS[m.mes]), 'Total do ano'];
  const todas = [...meses, total];
  const linha = (nome: string, f: (l: LinhaMes) => number | null) => [nome, ...todas.map(f)];
  return montarCSV(cab, [
    linha('Festas', l => l.festas), linha('Receita', l => l.receita), linha('Despesa de festa', l => l.despesaFesta),
    linha('Folha (cachê da equipe)', l => l.folha), linha('Comissão', l => l.comissao), linha('Despesas gerais', l => l.gerais),
    linha('Nota fiscal (imposto)', l => l.nf), linha('Caixa / margem', l => l.caixa), linha('Depreciação', l => l.depreciacao), linha('Pró-labore', l => l.proLabore),
    linha('Saldo', l => l.saldo), ['Avisos', ...todas.map(l => l.avisos.join(' | '))],
  ]);
}

/** Pró-labore e comissão do ano por sócio. */
export function csvSocios(d: DivisaoSocios): string {
  return montarCSV(['Sócio', '% do pró-labore', '% da comissão', 'Pró-labore', 'Comissão', 'Total'],
    d.partes.map(p => [p.socio.nome, p.socio.pro_labore_percent, p.socio.comissao_percent, p.proLabore, p.comissao, p.total]));
}
