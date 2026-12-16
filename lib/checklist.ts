import { formatDateBR } from './utils';
import { diasEntre, type Cliente, type Lembrete, type Negocio } from './crm';

export type Fase = 'antes' | 'vespera' | 'depois';
export interface ItemChecklist { id: string; negocio_id: string; fase: Fase; texto: string; feito: boolean; ordem: number }
export const CHECKLIST_COLUNAS = 'id, negocio_id, fase, texto, feito, ordem';

export const FASES: { fase: Fase; titulo: string; ajuda: string }[] = [
  { fase: 'antes', titulo: 'Antes da festa', ajuda: 'Tudo o que precisa estar combinado e separado.' },
  { fase: 'vespera', titulo: 'Na véspera', ajuda: 'Confirmações do dia anterior.' },
  { fase: 'depois', titulo: 'Depois da festa', ajuda: 'Fechar a conta e manter o cliente por perto.' },
];

/** Lista inicial (a empresa pode mudar, tirar e acrescentar itens). */
export const CHECKLIST_PADRAO: Record<Fase, string[]> = {
  antes: ['Confirmar data, horário e local com o cliente', 'Combinar o tema e as atividades', 'Confirmar a equipe de freelancers', 'Separar materiais, brinquedos e fantasias', 'Combinar o sinal e o pagamento do saldo'],
  vespera: ['Lembrar o cliente do horário e do endereço', 'Confirmar a presença de cada recreador', 'Conferir se os materiais estão no carro'],
  depois: ['Receber o saldo combinado', 'Pagar o cachê da equipe', 'Agradecer ao cliente e pedir uma avaliação'],
};

export const textoFeitos = (itens: Pick<ItemChecklist, 'feito'>[]) => `${itens.filter(i => i.feito).length}/${itens.length}`;

export function mensagemErroChecklist(msg: string | undefined, padrao: string): string {
  const m = msg ?? '';
  if (m.includes('CHECKLIST_LIMITE')) return 'Limite de 60 itens por festa atingido.';
  if (m.includes('CRM_PLANO_ATRASADO')) return 'Sua mensalidade está em atraso. O CRM fica só para leitura até o pagamento.';
  return padrao;
}

/** Lembrete para o cliente na véspera da festa. */
export function mensagemVespera(n: Pick<Negocio, 'titulo' | 'data_evento' | 'horario' | 'local'>, cliente: Pick<Cliente, 'nome'>, empresa: string): string {
  const l = [`Olá, ${cliente.nome.split(' ')[0]}! Aqui é da ${empresa}. Passando para lembrar da festa ${n.data_evento ? `(${formatDateBR(n.data_evento)})` : 'de amanhã'}:`, '', `🎈 ${n.titulo}`];
  if (n.horario) l.push(`⏰ ${n.horario.slice(0, 5)}`);
  if (n.local?.trim()) l.push(`📍 ${n.local.trim()}`);
  l.push('', 'Nossa equipe chega com antecedência para montar tudo. Qualquer coisa, é só me chamar por aqui. Vai ser demais!');
  return l.join('\n');
}

/** Agradecimento e pedido de avaliação depois da festa. */
export function mensagemPosFesta(n: Pick<Negocio, 'titulo'>, cliente: Pick<Cliente, 'nome'>, empresa: string): string {
  return [`Olá, ${cliente.nome.split(' ')[0]}! Aqui é da ${empresa}. Muito obrigado por escolher a gente para ${n.titulo}!`, '',
    'Esperamos que tenha sido uma festa linda. Pode nos contar como foi? Sua opinião ajuda muito, e se quiser indicar a nossa recreação para um amigo, vamos adorar.', '', 'Um abraço!'].join('\n');
}

/**
 * Lembretes do checklist (só de festa com lista):
 *  - véspera: festa amanhã (ou hoje) com itens pendentes;
 *  - antes: festa em até 7 dias com itens da fase "antes" pendentes;
 *  - depois: festa já realizada (até 15 dias) com itens da fase "depois" pendentes.
 */
export function lembretesChecklist(clientes: Pick<Cliente, 'id' | 'nome'>[], negocios: Negocio[], itens: ItemChecklist[], hoje: string): Lembrete[] {
  const nome = new Map(clientes.map(c => [c.id, c.nome]));
  const porNegocio = new Map<string, ItemChecklist[]>();
  for (const i of itens) porNegocio.set(i.negocio_id, [...(porNegocio.get(i.negocio_id) ?? []), i]);
  const out: Lembrete[] = [];
  for (const n of negocios) {
    const lista = porNegocio.get(n.id);
    if (!lista || !n.data_evento || !nome.has(n.cliente_id) || (n.status !== 'fechado' && n.status !== 'realizado')) continue;
    const dias = diasEntre(hoje, n.data_evento);
    const pend = (f: Fase[]) => lista.filter(i => !i.feito && f.includes(i.fase)).length;
    const cliente = nome.get(n.cliente_id);
    if (dias >= 0 && dias <= 1) {
      const p = pend(['antes', 'vespera']);
      out.push({ chave: `vespera-${n.id}`, tipo: 'festa', clienteId: n.cliente_id, negocioId: n.id, urgencia: dias - 800,
        texto: `${dias === 0 ? 'Hoje' : 'Amanhã'} tem ${n.titulo} de ${cliente}${n.horario ? ` às ${n.horario.slice(0, 5)}` : ''}. ${p ? `Faltam ${p} item(ns) no checklist.` : 'Checklist em dia.'} Lembre o cliente pelo WhatsApp.` });
    } else if (dias > 1 && dias <= 7 && pend(['antes']) > 0) {
      out.push({ chave: `checklist-${n.id}`, tipo: 'festa', clienteId: n.cliente_id, negocioId: n.id, urgencia: dias - 300,
        texto: `${n.titulo} de ${cliente} é em ${dias} dias e o checklist tem ${pend(['antes'])} item(ns) pendente(s).` });
    } else if (dias < 0 && dias >= -15 && pend(['depois']) > 0) {
      out.push({ chave: `posfesta-${n.id}`, tipo: 'festa', clienteId: n.cliente_id, negocioId: n.id, urgencia: dias - 100,
        texto: `Depois da festa ${n.titulo} de ${cliente}: ${pend(['depois'])} item(ns) pendente(s). Agradeça e peça uma avaliação.` });
    }
  }
  return out;
}
