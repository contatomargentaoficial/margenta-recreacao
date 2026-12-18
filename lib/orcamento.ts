import { formatCurrencyBR, formatDateBR } from './utils';
import type { Cliente, Lembrete, Negocio } from './crm';

export interface Servico { id: string; nome: string; preco: number; unidade: string }
export interface ItemOrcamento { nome: string; unidade: string; preco: number; qtd: number }
export interface Orcamento {
  itens: ItemOrcamento[]; desconto: number; total: number; validade: string | null; observacoes: string | null; enviado_em: string | null;
}

/** O que o funil precisa saber do orçamento (sem os itens): abriu? respondeu? */
export interface ResumoOrcamento {
  negocio_id: string; token: string; link_ativo: boolean; abertos: number; aberto_em: string | null;
  resposta: 'aceito' | 'ajuste' | null; resposta_recado: string | null; respondido_em: string | null;
}
export const RESUMO_COLUNAS = 'negocio_id, token, link_ativo, abertos, aberto_em, resposta, resposta_recado, respondido_em';

/** Endereço que o cliente abre (sem login). */
export const linkOrcamento = (origem: string, token: string) => `${origem}/orcamento/${token}`;

/** Lembretes do funil: o cliente aceitou ou pediu ajuste e a empresa ainda não agiu. */
export function lembretesOrcamento(clientes: Pick<Cliente, 'id' | 'nome'>[], negocios: Negocio[], resumos: ResumoOrcamento[]): Lembrete[] {
  const nome = new Map(clientes.map(c => [c.id, c.nome]));
  const neg = new Map(negocios.map(n => [n.id, n]));
  const out: Lembrete[] = [];
  for (const r of resumos) {
    const n = neg.get(r.negocio_id);
    if (!n || !r.resposta || !nome.has(n.cliente_id) || n.status === 'fechado' || n.status === 'realizado' || n.status === 'perdido') continue;
    // Aceitou e há sinal combinado ainda não pago: já é hora de cobrar, sem esperar a festa ser Fechada.
    // Usa a mesma chave do lembrete "cobrar sinal" das festas fechadas, para o "lido" valer nos dois momentos.
    if (r.resposta === 'aceito' && n.sinal_valor > 0 && !n.sinal_pago) {
      out.push({ chave: `sinal-${n.id}`, tipo: 'sinal', clienteId: n.cliente_id, negocioId: n.id, urgencia: -1900,
        texto: `${nome.get(n.cliente_id)} aceitou o orçamento de ${n.titulo}. Cobrar o sinal de ${formatCurrencyBR(n.sinal_valor)} para reservar a data e fechar a festa.` });
      continue;
    }
    out.push(r.resposta === 'aceito'
      ? { chave: `orc-aceito-${n.id}`, tipo: 'orcamento', clienteId: n.cliente_id, negocioId: n.id, urgencia: -1900,
          texto: `${nome.get(n.cliente_id)} aceitou o orçamento de ${n.titulo}. Combine o sinal e feche a festa.` }
      : { chave: `orc-ajuste-${n.id}`, tipo: 'orcamento', clienteId: n.cliente_id, negocioId: n.id, urgencia: -1900,
          texto: `${nome.get(n.cliente_id)} pediu ajuste no orçamento de ${n.titulo}${r.resposta_recado ? `: "${r.resposta_recado}"` : ''}.` });
  }
  return out;
}

/** Texto do aviso no celular da empresa quando o cliente responde o orçamento. */
export function textoAvisoResposta(resposta: 'aceito' | 'ajuste', cliente: string, titulo: string): { title: string; body: string } {
  return resposta === 'aceito'
    ? { title: `${cliente} aceitou o orçamento`, body: `${titulo}. Cobre o sinal para reservar a data.` }
    : { title: `${cliente} pediu ajuste no orçamento`, body: `${titulo}. Toque para ver o recado.` };
}

/** Mostrado ao cliente que aceitou quando a empresa ainda não cadastrou o Pix. */
export const TEXTO_SEM_PIX = 'A empresa vai enviar os dados de pagamento do sinal.';

/** A empresa vai mandar o link sem Pix cadastrado: o cliente aceita e não vê como pagar. */
export const AVISO_SEM_PIX = 'Você ainda não cadastrou seu Pix. Sem ele, o cliente aceita o orçamento mas não vê como pagar o sinal (ele só verá que você vai enviar os dados). Cadastre em "Cadastro da empresa".';

export function mensagemErroResposta(msg: string | undefined): string {
  const m = msg ?? '';
  if (m.includes('ORCAMENTO_VENCIDO')) return 'Este orçamento venceu. Peça um novo à empresa pelo WhatsApp.';
  if (m.includes('ORCAMENTO_JA_ACEITO')) return 'Você já aceitou este orçamento.';
  if (m.includes('ORCAMENTO_INDISPONIVEL')) return 'Este link não está mais disponível. Fale com a empresa.';
  return 'Não foi possível enviar agora. Tente de novo em instantes.';
}

export const UNIDADES = ['por festa', 'por hora', 'por criança', 'por pessoa', 'por recreador', 'por dia'];

/** Número digitado em português ("1.200,50" ou "1200.5") para número. */
export function numeroBR(s: string): number {
  const t = s.trim();
  if (!t) return 0;
  const limpo = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  const n = Number(limpo);
  return Number.isFinite(n) ? n : 0;
}

const centavos = (n: number) => Math.round(n * 100) / 100;
export const subtotalItens = (itens: Pick<ItemOrcamento, 'preco' | 'qtd'>[]) => centavos(itens.reduce((t, i) => t + centavos(i.preco * i.qtd), 0));
export const totalOrcamento = (itens: Pick<ItemOrcamento, 'preco' | 'qtd'>[], desconto: number) => centavos(subtotalItens(itens) - desconto);
export const qtdTexto = (q: number) => String(q).replace('.', ',');

/** Validade padrão: 7 dias a partir de hoje (ISO). */
export function validadePadrao(hoje: string, dias = 7): string {
  const [y, m, d] = hoje.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + dias));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

export function mensagemErroOrcamento(msg: string | undefined, padrao: string): string {
  const m = msg ?? '';
  if (m.includes('ORCAMENTO_ITENS')) return 'Confira os itens: nome, quantidade maior que zero e preço sem valor negativo.';
  if (m.includes('ORCAMENTO_DESCONTO')) return 'O desconto não pode ser maior que a soma dos itens.';
  if (m.includes('ORCAMENTO_SINAL')) return 'O sinal não pode ser maior que o total.';
  if (m.includes('ORCAMENTO_NEGOCIO')) return 'Não encontrei esta festa. Atualize a tela e tente de novo.';
  if (m.includes('CRM_PLANO_ATRASADO')) return 'Sua mensalidade está em atraso. O CRM fica só para leitura até o pagamento.';
  return padrao;
}

interface Dados {
  negocio: Pick<Negocio, 'titulo' | 'data_evento' | 'horario' | 'local' | 'condicao_pagto'>;
  itens: ItemOrcamento[]; desconto: number; sinal: number; validade: string | null; observacoes: string;
  /** Link da página do orçamento (o cliente abre, aceita ou pede ajuste). */
  link?: string;
}

/** Texto do orçamento com itens, pronto para o WhatsApp. */
export function textoOrcamentoItens(cliente: Pick<Cliente, 'nome'>, empresa: string, d: Dados): string {
  const total = totalOrcamento(d.itens, d.desconto);
  const l = [`Olá, ${cliente.nome.split(' ')[0]}! Segue o orçamento da ${empresa}:`, '', `🎈 ${d.negocio.titulo}`];
  if (d.negocio.data_evento) l.push(`📅 ${formatDateBR(d.negocio.data_evento)}${d.negocio.horario ? ` às ${d.negocio.horario.slice(0, 5)}` : ''}`);
  if (d.negocio.local?.trim()) l.push(`📍 ${d.negocio.local.trim()}`);
  l.push('');
  for (const i of d.itens) l.push(`• ${i.nome}: ${qtdTexto(i.qtd)} × ${formatCurrencyBR(i.preco)} (${i.unidade}) = ${formatCurrencyBR(centavos(i.preco * i.qtd))}`);
  if (d.desconto > 0) l.push(`Desconto: -${formatCurrencyBR(d.desconto)}`);
  l.push('', `💰 Total: ${formatCurrencyBR(total)}`);
  if (d.sinal > 0) l.push(`Sinal de ${formatCurrencyBR(d.sinal)} para reservar a data.`);
  if (d.negocio.condicao_pagto) l.push(`Pagamento: ${d.negocio.condicao_pagto}.`);
  if (d.validade) l.push(`Orçamento válido até ${formatDateBR(d.validade)}.`);
  if (d.observacoes.trim()) l.push('', d.observacoes.trim());
  if (d.link) l.push('', `Veja o orçamento e responda por aqui: ${d.link}`);
  l.push('', 'Qualquer dúvida é só chamar!');
  return l.join('\n');
}
