import { formatCurrencyBR, formatDateBR, hojeISO } from './utils';
import { pedirVendaPlano } from '@/lib/planos';
import { supabase } from './supabase';

export type Origem = 'indicacao' | 'instagram' | 'facebook' | 'whatsapp' | 'google' | 'vitrine' | 'cliente_antigo' | 'outro' | 'link_empresa' | 'qr_code';
/** Funil: contato -> orçamento -> negociando -> fechado -> realizado (ou perdido). */
export type StatusNegocio = 'contato' | 'orcamento' | 'negociando' | 'fechado' | 'realizado' | 'perdido';

export interface Cliente {
  id: string;
  nome: string;
  telefone: string | null;
  observacoes: string | null;
  origem: Origem;
  email: string | null;
  cep: string | null;
  rua: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  faixa_etaria: string | null;
  dor_desejo: string | null;
  /** Marcado quando o cliente não tem filhos (ou não se aplica): a ficha não cobra os filhos. */
  sem_filhos: boolean;
  /** CPF só existe com consentimento (cpf_consentimento_em preenchido). */
  cpf: string | null;
  cpf_consentimento_em: string | null;
}

export const CLIENTE_COLUNAS = 'id, nome, telefone, observacoes, origem, email, cep, rua, numero, complemento, bairro, cidade, uf, faixa_etaria, dor_desejo, sem_filhos, cpf, cpf_consentimento_em';

export interface Filho { id: string; cliente_id: string; nome: string; nascimento: string | null; gosta: string | null }
export const FILHO_COLUNAS = 'id, cliente_id, nome, nascimento, gosta';

export interface Negocio {
  id: string;
  cliente_id: string;
  titulo: string;
  descricao: string | null;
  data_evento: string | null;
  valor: number;
  sinal_valor: number;
  sinal_pago: boolean;
  status: StatusNegocio;
  evento_id: string | null;
  horario: string | null;
  local: string | null;
  criancas: number | null;
  idade: string | null;
  saldo_pago: boolean;
  proximo_passo: string | null;
  proximo_passo_em: string | null;
  motivo_perda: string | null;
  etapa_desde: string;
  horario_fim: string | null;
  precisa_freelancer: boolean;
  freelancers: VagaFreelancer[];
  segmento: string | null;
  servicos: string[];
  condicao_pagto: string | null;
  tema: string | null;
  homenageado: string | null;
  homenageado_nasc: string | null;
  /** Pedido recebido pela página pública que a empresa ainda não abriu. */
  pedido_novo: boolean;
  /** Soma das parcelas do saldo já pagas (mantida pelo banco). */
  parcelas_pagas: number;
  /** Pós-festa: nota de 1 a 5 e o que a equipe e o contratante disseram. */
  nota_festa: number | null;
  feedback_equipe: string | null;
  feedback_contratante: string | null;
  /** A festa teve nota fiscal (o imposto % da empresa entra no custo). */
  nf_emitida: boolean;
}

/** Freelancers que a festa precisa: quantos de cada talento e quanto paga cada um. */
export interface VagaFreelancer { talento: string; vagas: number; cache: number }

export const NEGOCIO_COLUNAS = 'id, cliente_id, titulo, descricao, data_evento, valor, sinal_valor, sinal_pago, status, evento_id, horario, local, criancas, idade, saldo_pago, proximo_passo, proximo_passo_em, motivo_perda, etapa_desde, horario_fim, precisa_freelancer, freelancers, segmento, servicos, condicao_pagto, tema, homenageado, homenageado_nasc, pedido_novo, parcelas_pagas, nota_festa, feedback_equipe, feedback_contratante, nf_emitida';

export const SEGMENTOS = ['Aniversário', 'Casamento', 'Chá de Bebê', 'Churrasco', 'Confraternização', 'Evento Corporativo', 'Buffet Infantil', 'Dia das Crianças', 'Festa Junina', 'Halloween', 'Páscoa', 'Colônia de Férias', 'Escola', 'Voluntariado', 'Outro'];
export const SERVICOS = ['Recreação Infantil', 'Recreação Adultos', 'Escultura de Balões', 'Pintura Artística', 'Colônia de Férias', 'Oficina', 'Recreação Online', 'Interação Temática', 'Espaço Criativo', 'Inflável', 'Dinâmicas', 'PlayBox', 'Balada', 'Saída Pedagógica', 'Apresentação', 'Vídeo'];
export const CONDICOES = ['À vista', '50% / 50%', '10% / 90%', '3x', '4x', '10x', '15/30', '30/60', '60/90', '15/30/60/90'];
/** Só em festa de aniversário perguntamos a data de nascimento do aniversariante. */
export const ehAniversario = (segmento: string | null | undefined) => semAcento(segmento ?? '') === 'aniversario';
/** Rótulo curto da festa: segmento e tema. */
export const rotuloFicha = (n: Pick<Negocio, 'segmento' | 'tema'>) => [n.segmento, n.tema].filter(Boolean).join(' · ');

/** Evento da escala (recreadores) da empresa, só o que o CRM precisa. */
export interface EventoEscala {
  id: string;
  titulo: string;
  data_evento: string;
  vagas_totais: number;
  vagas_confirmadas: number;
  status: string;
  evento_vagas?: VagaFreelancer[];
}

export const ORIGENS: Record<Origem, string> = {
  indicacao: 'Indicação', instagram: 'Instagram', facebook: 'Facebook', whatsapp: 'WhatsApp', google: 'Google',
  vitrine: 'Vitrine Margenta', cliente_antigo: 'Cliente antigo', outro: 'Outro',
  link_empresa: 'Link da empresa', qr_code: 'QR code',
};
/** Origens que o sistema marca sozinho: não aparecem na lista para escolher à mão. */
export const ORIGENS_AUTOMATICAS: Origem[] = ['vitrine', 'link_empresa', 'qr_code'];
/** A festa depende de freelancers (marcado no CRM, ou veio de um evento do painel). */
export const precisaFreelancer = (n: Negocio) => n.precisa_freelancer || !!n.evento_id;

/** Dá para abrir a escala? (festa fechada, com freelancers, data futura, horários e local). */
export function podeAbrirEscala(n: Negocio, hoje = hojeISO()): boolean {
  return n.status === 'fechado' && n.precisa_freelancer && !n.evento_id && !!n.data_evento && n.data_evento >= hoje
    && !!n.horario && !!n.horario_fim && !!n.local?.trim() && n.freelancers.length > 0;
}

export const STATUS: Record<StatusNegocio, string> = {
  contato: 'Novo contato', orcamento: 'Orçamento enviado', negociando: 'Negociando',
  fechado: 'Festa fechada', realizado: 'Festa realizada', perdido: 'Perdido',
};
/** Colunas do funil, na ordem (perdido fica à parte). */
export const ETAPAS: StatusNegocio[] = ['contato', 'orcamento', 'negociando', 'fechado', 'realizado'];
/** Festa com data confirmada: entra na agenda como "fechada". */
export const confirmado = (n: Pick<Negocio, 'status'>) => n.status === 'fechado' || n.status === 'realizado';
/** Ainda em conversa com o cliente (orçamento ou negociação). */
export const emAberto = (n: Pick<Negocio, 'status'>) => n.status === 'orcamento' || n.status === 'negociando';

/** Quanto falta receber: só de festa fechada ou realizada. */
export function aReceber(n: Negocio): number {
  if (!confirmado(n) || n.saldo_pago) return 0;
  return Math.max(n.valor - (n.sinal_pago ? n.sinal_valor : 0) - (n.parcelas_pagas ?? 0), 0);
}

/** Dias parado na etapa atual. */
export function diasNaEtapa(n: Negocio, agora = Date.now()): number {
  const t = Date.parse(n.etapa_desde);
  return Number.isNaN(t) ? 0 : Math.floor((agora - t) / 86_400_000);
}

export interface Lembrete {
  chave: string;
  tipo: 'pedido' | 'orcamento' | 'parcela' | 'festa' | 'sinal' | 'recontratar' | 'followup' | 'saldo' | 'parado' | 'escala' | 'cache' | 'formulario';
  clienteId: string;
  /** Festa (negócio) a que o lembrete se refere; o sininho leva até o cartão dela. */
  negocioId?: string;
  texto: string;
  /** Dias até a data que motivou o lembrete (negativo = já passou). Serve para ordenar. */
  urgencia: number;
}

export function diasEntre(deISO: string, ateISO: string) {
  const t = (s: string) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((t(ateISO) - t(deISO)) / 86_400_000);
}

/** Mesmo dia do ano seguinte (29/02 vira 28/02). */
export function mesmoDiaAnoSeguinte(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  const dia = m === 2 && d === 29 ? 28 : d;
  return `${y + 1}-${String(m).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/**
 * Lembretes calculados no próprio app (sem push):
 *  - cobrar sinal: evento fechado com sinal combinado e ainda não pago;
 *  - follow-up: próximo passo combinado para hoje (ou atrasado), ou negócio parado 3+ dias sem retorno;
 *  - receber saldo: festa realizada (ou fechada com data passada) com valor ainda a receber;
 *  - recontratar: evento realizado cujo aniversário (1 ano depois) cai nos próximos 30 dias
 *    e o cliente não tem outro evento marcado daqui para frente.
 */
export function calcularLembretes(clientes: Cliente[], negocios: Negocio[], hoje = hojeISO()): Lembrete[] {
  const nome = new Map(clientes.map(c => [c.id, c.nome]));
  const out: Lembrete[] = [];
  for (const n of negocios) {
    if (n.pedido_novo && n.status === 'contato' && nome.has(n.cliente_id)) {
      out.push({
        chave: `pedido-${n.id}`, tipo: 'pedido', clienteId: n.cliente_id, negocioId: n.id, urgencia: -2000,
        texto: `Novo pedido de orçamento de ${nome.get(n.cliente_id)}${n.data_evento ? ` para ${formatDateBR(n.data_evento)}` : ''}. Responda logo: quem responde primeiro costuma fechar.`,
      });
    }
  }
  for (const n of negocios) {
    if (n.status === 'fechado' && n.sinal_valor > 0 && !n.sinal_pago && nome.has(n.cliente_id)) {
      const dias = n.data_evento ? diasEntre(hoje, n.data_evento) : 999;
      out.push({
        chave: `sinal-${n.id}`, tipo: 'sinal', clienteId: n.cliente_id, negocioId: n.id, urgencia: dias,
        texto: `Cobrar o sinal de ${formatCurrencyBR(n.sinal_valor)} de ${nome.get(n.cliente_id)} (${n.titulo}${n.data_evento ? `, ${formatDateBR(n.data_evento)}` : ''}).`,
      });
    }
  }
  for (const n of negocios) {
    if (!nome.has(n.cliente_id) || n.status === 'perdido' || (n.status === 'realizado' && n.saldo_pago)) continue;
    // próximo passo marcado para hoje ou já vencido
    if (n.proximo_passo_em && n.proximo_passo_em <= hoje && n.status !== 'realizado') {
      out.push({
        chave: `followup-${n.id}`, tipo: 'followup', clienteId: n.cliente_id, negocioId: n.id, urgencia: diasEntre(hoje, n.proximo_passo_em) - 1000,
        texto: `${n.proximo_passo?.trim() || 'Falar de novo'} com ${nome.get(n.cliente_id)} (${n.titulo}). Combinado para ${formatDateBR(n.proximo_passo_em)}.`,
      });
    } else if (emAberto(n) || n.status === 'contato') {
      // sem próximo passo marcado e parado há 3 dias ou mais
      const dias = diasNaEtapa(n);
      if (!n.proximo_passo_em && dias >= 3) {
        out.push({
          chave: `parado-${n.id}`, tipo: 'parado', clienteId: n.cliente_id, negocioId: n.id, urgencia: 500 - dias,
          texto: `${n.titulo} de ${nome.get(n.cliente_id)} está há ${dias} dias em "${STATUS[n.status]}" sem retorno. Que tal chamar?`,
        });
      }
    }
    // festa fechada que precisa de freelancers e ainda não tem escala aberta
    if (n.status === 'fechado' && n.precisa_freelancer && !n.evento_id && n.data_evento && n.data_evento >= hoje) {
      out.push({
        chave: `escala-${n.id}`, tipo: 'escala', clienteId: n.cliente_id, negocioId: n.id, urgencia: diasEntre(hoje, n.data_evento) - 200,
        texto: `Abrir a escala de freelancers de ${n.titulo} (${nome.get(n.cliente_id)}, ${formatDateBR(n.data_evento)}). Ainda não foi para o painel de eventos.`,
      });
    }
    // festa já aconteceu e o saldo ainda não entrou
    if (n.status === 'realizado' || (n.status === 'fechado' && n.data_evento && n.data_evento < hoje)) {
      const falta = aReceber(n);
      if (falta > 0) {
        out.push({
          chave: `saldo-${n.id}`, tipo: 'saldo', clienteId: n.cliente_id, negocioId: n.id, urgencia: -500,
          texto: `Receber ${formatCurrencyBR(falta)} de ${nome.get(n.cliente_id)} (${n.titulo}${n.data_evento ? `, ${formatDateBR(n.data_evento)}` : ''}).`,
        });
      }
    }
  }
  const comEventoFuturo = new Set(negocios.filter(n => confirmado(n) && n.data_evento && n.data_evento >= hoje).map(n => n.cliente_id));
  for (const n of negocios) {
    if (!confirmado(n) || !n.data_evento || n.data_evento >= hoje || comEventoFuturo.has(n.cliente_id) || !nome.has(n.cliente_id)) continue;
    const aniv = mesmoDiaAnoSeguinte(n.data_evento);
    const dias = diasEntre(hoje, aniv);
    if (dias >= 0 && dias <= 30) {
      out.push({
        chave: `recontratar-${n.id}`, tipo: 'recontratar', clienteId: n.cliente_id, negocioId: n.id, urgencia: dias,
        texto: `${nome.get(n.cliente_id)} comemorou com você em ${formatDateBR(n.data_evento)} (${n.titulo}). O aniversário é em ${formatDateBR(aniv)}: hora de oferecer de novo.`,
      });
    }
  }
  return out.sort((a, b) => a.urgencia - b.urgencia);
}

/** Texto de orçamento pronto para colar no WhatsApp. O sistema não envia nada ao cliente. */
export function textoOrcamento(n: Negocio, cliente: Cliente, empresa: string) {
  const linhas = [`Olá, ${cliente.nome.split(' ')[0]}! Segue o orçamento da ${empresa}:`, '', `🎈 ${n.titulo}`];
  if (n.data_evento) linhas.push(`📅 ${formatDateBR(n.data_evento)}${n.horario ? ` às ${n.horario.slice(0, 5)}` : ''}`);
  if (n.local?.trim()) linhas.push(`📍 ${n.local.trim()}`);
  if (n.descricao?.trim()) linhas.push(n.descricao.trim());
  linhas.push('', `💰 Valor: ${formatCurrencyBR(n.valor)}`);
  if (n.sinal_valor > 0) linhas.push(`Sinal de ${formatCurrencyBR(n.sinal_valor)} para reservar a data.`);
  linhas.push('', 'Qualquer dúvida é só chamar!');
  return linhas.join('\n');
}

/** Lê CSV (separador , ; ou tab; aspas duplas) em linhas de células. */
export function lerCSV(texto: string): string[][] {
  const t = texto.replace(/^﻿/, '');
  const primeira = t.split(/\r?\n/, 1)[0] ?? '';
  const sep = [';', '\t', ','].map(s => [s, primeira.split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const linhas: string[][] = [];
  let cel = '', lin: string[] = [], aspas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c === '"' && t[i + 1] === '"') { cel += '"'; i++; }
      else if (c === '"') aspas = false;
      else cel += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) { lin.push(cel); cel = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      lin.push(cel); cel = '';
      if (lin.some(x => x.trim())) linhas.push(lin);
      lin = [];
    } else cel += c;
  }
  lin.push(cel);
  if (lin.some(x => x.trim())) linhas.push(lin);
  return linhas;
}

function semAcento(s: string) { return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim(); }

export interface ClienteImportado { nome: string; telefone: string | null; observacoes: string | null; origem: Origem }

/** Transforma o CSV em clientes. A 1ª linha é o cabeçalho (nome, telefone, observações, origem). */
export function clientesDoCSV(texto: string, telefonesExistentes: Set<string> = new Set()) {
  const linhas = lerCSV(texto);
  if (linhas.length < 2) return { clientes: [] as ClienteImportado[], ignorados: 0, erro: 'A planilha precisa de um cabeçalho e ao menos uma linha.' };
  const cab = linhas[0].map(semAcento);
  const col = (...nomes: string[]) => cab.findIndex(h => nomes.some(n => h === n || h.startsWith(n)));
  const iNome = col('nome', 'cliente'), iTel = col('telefone', 'celular', 'whatsapp', 'fone'), iObs = col('observ', 'obs'), iOri = col('origem');
  if (iNome < 0) return { clientes: [], ignorados: 0, erro: 'Não achei a coluna "nome" no cabeçalho.' };
  const vistos = new Set(telefonesExistentes);
  const clientes: ClienteImportado[] = [];
  let ignorados = 0;
  for (const l of linhas.slice(1)) {
    const nome = (l[iNome] ?? '').trim().slice(0, 120);
    const telefone = iTel >= 0 ? (l[iTel] ?? '').trim().slice(0, 30) || null : null;
    const dig = (telefone ?? '').replace(/\D/g, '');
    if (!nome || (dig && vistos.has(dig))) { ignorados++; continue; }
    if (dig) vistos.add(dig);
    const o = semAcento(iOri >= 0 ? l[iOri] ?? '' : '');
    clientes.push({
      nome, telefone,
      observacoes: iObs >= 0 ? (l[iObs] ?? '').trim().slice(0, 2000) || null : null,
      origem: o.startsWith('indic') ? 'indicacao' : o.startsWith('insta') ? 'instagram' : o.startsWith('face') ? 'facebook' : o.startsWith('whats') ? 'whatsapp' : o.startsWith('goo') ? 'google' : 'outro',
    });
  }
  return { clientes, ignorados, erro: null as string | null };
}

/** Traduz erros do banco do CRM para uma frase; senão usa o padrão. */
export function mensagemErroCrm(err: { message?: string } | null | undefined, padrao: string): string {
  const msg = err?.message ?? '';
  if (msg.includes('CRM_PLANO_ATRASADO')) return 'Sua mensalidade está em atraso. O CRM fica só para leitura até o pagamento.';
  if (msg.includes('CRM_LIMITE')) return 'Limite de 5.000 clientes atingido.';
  if (msg.includes('PLANO_LIMITE_TESTE')) return 'O teste grátis permite 1 evento no painel. Assine o plano para abrir mais escalas.';
  if (msg.includes('PLANO_ATRASADO')) return 'Sua mensalidade está em atraso. Regularize o pagamento para abrir novas escalas.';
  if (msg.includes('PLANO_TROCA_DATA')) return 'Este evento já aconteceu. Assine o plano para mudar a data.';
  if (msg.includes('EVENTO_CANCELADO')) return 'O evento foi cancelado no painel e não pode ser alterado.';
  if (msg.includes('CRM_ESCALA_DADOS_FALTANDO')) return 'Para abrir a escala informe data, horário de início e de término e o local.';
  if (msg.includes('CRM_ESCALA_DATA_PASSADA')) return 'A data da festa já passou. Mude a data para abrir a escala.';
  if (msg.includes('CRM_ESCALA_JA_ABERTA')) return 'A escala desta festa já está aberta no painel.';
  if (msg.includes('CRM_FREELANCERS_INVALIDOS')) return 'Confira os freelancers: talento, quantidade (1 ou mais) e cachê de cada um.';
  if (msg.includes('CACHE_FESTA_NAO_ACONTECEU')) return 'O cachê só pode ser marcado como pago a partir do dia da festa.';
  if (msg.includes('CACHE_SEM_CONFIRMACAO')) return 'Esse recreador não está mais confirmado nesta festa.';
  if (msg.includes('CACHE_JA_PAGO')) return 'Esse cachê já foi pago. Desfaça o pagamento para mudar o valor.';
  if (msg.includes('CACHE_AJUSTE_INVALIDO')) return 'O desconto não pode deixar o cachê negativo.';
  if (msg.includes('CACHE_SEM_VALOR')) return 'Defina o valor combinado com o recreador antes de marcar como pago.';
  if (msg.includes('CACHE_NAO_A_COMBINAR')) return 'Essa vaga tem cachê fixo. Para mudar o valor, edite a vaga no painel de eventos.';
  if (msg.includes('CACHE_VALOR_INVALIDO')) return 'Informe um valor maior que zero.';
  if (msg.includes('CACHE_NAO_ENCONTRADO')) return 'Não encontrei esse cachê.';
  if (msg.includes('CRM_ESCALA_NAO_APLICA')) return 'A escala só abre para festa fechada que precisa de freelancers.';
  return padrao;
}

export interface ResumoPainel {
  festasMes: number; valorMes: number; aReceber: number;
  emAberto: number; valorEmAberto: number; conversao: number | null;
  porOrigem: { origem: Origem; festas: number; valor: number }[];
}

/** Números do painel: mês atual, a receber, orçamentos em aberto, conversão e de onde vêm as festas. */
export function resumoPainel(clientes: Cliente[], negocios: Negocio[], hoje = hojeISO()): ResumoPainel {
  const mes = hoje.slice(0, 7);
  const origemDe = new Map(clientes.map(c => [c.id, c.origem]));
  const festas = negocios.filter(confirmado);
  const doMes = festas.filter(n => n.data_evento?.startsWith(mes));
  const abertos = negocios.filter(emAberto);
  const decididos = festas.length + negocios.filter(n => n.status === 'perdido').length + abertos.length;
  const por = new Map<Origem, { festas: number; valor: number }>();
  for (const n of festas) {
    const o = origemDe.get(n.cliente_id) ?? 'outro';
    const atual = por.get(o) ?? { festas: 0, valor: 0 };
    por.set(o, { festas: atual.festas + 1, valor: atual.valor + n.valor });
  }
  return {
    festasMes: doMes.length, valorMes: doMes.reduce((t, n) => t + n.valor, 0),
    aReceber: negocios.reduce((t, n) => t + aReceber(n), 0),
    emAberto: abertos.length, valorEmAberto: abertos.reduce((t, n) => t + n.valor, 0),
    conversao: decididos > 0 ? Math.round((festas.length / decididos) * 100) : null,
    porOrigem: [...por.entries()].map(([origem, v]) => ({ origem, ...v })).sort((a, b) => b.valor - a.valor),
  };
}

/**
 * Abre a escala da festa no painel de eventos: cria o evento, as vagas por talento e convida
 * quem tem o talento (mesmas regras do painel). Devolve quantos recreadores foram convidados.
 */
export async function abrirEscala(negocioId: string): Promise<{ eventoId: string; convidados: number }> {
  const { data, error } = await supabase.rpc('crm_abrir_escala', { p_negocio: negocioId });
  if (error) {
    // Plano grátis que já usou o evento: além da mensagem, abre o popup de venda da mensalidade
    if (String(error.message).includes('PLANO_LIMITE_TESTE')) pedirVendaPlano();
    throw error;
  }
  const r = data as { evento_id: string; convidados: number };
  return { eventoId: r.evento_id, convidados: r.convidados ?? 0 };
}

/** Escala só com a equipe da casa (festa que não precisa de freelancer): cria o evento com a vaga "Equipe da casa", cachê a combinar. */
export async function escalarEquipe(negocioId: string, qtd: number): Promise<{ eventoId: string }> {
  const { data, error } = await supabase.rpc('crm_escalar_equipe', { p_negocio: negocioId, p_qtd: qtd });
  if (error) {
    if (String(error.message).includes('PLANO_LIMITE_TESTE')) pedirVendaPlano();
    throw error;
  }
  return { eventoId: (data as { evento_id: string }).evento_id };
}

/** Dá para escalar só a equipe da casa? (fechada, sem freelancer, sem escala, data futura, horários e local). */
export function podeEscalarEquipe(n: Negocio, hoje = hojeISO()): boolean {
  return n.status === 'fechado' && !n.precisa_freelancer && !n.evento_id && !!n.data_evento && n.data_evento >= hoje
    && !!n.horario && !!n.horario_fim && !!n.local?.trim();
}

// ---------- Importação do histórico de festas (planilha de carteira) ----------

export interface FestaImportada {
  cliente: string; titulo: string; data_evento: string; segmento: string | null; servicos: string[];
  condicao_pagto: string | null; tema: string | null; homenageado: string | null; local: string | null;
  criancas: number | null; horario: string | null; horario_fim: string | null; valor: number; recebido: number;
}

const numeroBR = (s: string) => {
  const t = s.replace(/[^\d.,-]/g, '');
  if (!t) return 0;
  const n = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t);
  return Number.isFinite(n) ? n : 0;
};
/** Aceita 25/12/2026, 25/12/26 ou 2026-12-25. */
export function dataBRparaISO(s: string): string | null {
  const t = s.trim();
  let a: string, m: string, d: string;
  const br = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/);
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) [, a, m, d] = iso; else if (br) { [, d, m, a] = br; if (a.length === 2) a = `20${a}`; } else return null;
  const dt = new Date(Date.UTC(+a, +m - 1, +d));
  if (dt.getUTCFullYear() !== +a || dt.getUTCMonth() !== +m - 1 || dt.getUTCDate() !== +d) return null;
  return `${a}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
}
const horaDe = (s: string) => { const m = s.trim().match(/^(\d{1,2})[:h](\d{2})?/i); return m && +m[1] < 24 ? `${m[1].padStart(2, '0')}:${(m[2] ?? '00')}` : null; };
const casar = (valor: string, lista: string[]) => { const v = semAcento(valor); return lista.find(x => semAcento(x) === v) ?? valor.trim(); };

/**
 * Lê o CSV da aba "Carteira Cliente". Cada linha com cliente e data vira uma festa.
 * Por privacidade (LGPD), não lê telefone, endereço da família, nascimento nem o 2º filho.
 */
export function festasDoCSV(texto: string) {
  const linhas = lerCSV(texto);
  const vazio = { festas: [] as FestaImportada[], ignorados: 0 };
  const iCab = linhas.findIndex(l => l.some(c => semAcento(c).startsWith('nome cliente') || semAcento(c) === 'cliente'));
  if (iCab < 0) return { ...vazio, erro: 'Não achei a coluna "Nome Cliente" no cabeçalho.' };
  const cab = linhas[iCab].map(semAcento);
  const col = (...ns: string[]) => cab.findIndex(h => ns.some(n => h === n || h.startsWith(n)));
  const iCli = col('nome cliente', 'cliente'), iData = col('data evento', 'data'), iSeg = col('segmento'), iTema = col('tema');
  const iServ = [1, 2, 3].map(n => col(`servico ${n}`)).filter(i => i >= 0);
  const iCond = col('condicao'), iVal = col('valor orcamento', 'valor'), iRec = col('valor total recebido', 'recebido');
  const iLocal = col('endereco', 'local'), iKids = col('kids', 'criancas'), iIni = col('h inicio', 'inicio'), iFim = col('h fim', 'fim');
  const iHom = col('filho 1', 'homenageado');
  if (iData < 0) return { ...vazio, erro: 'Não achei a coluna da data do evento.' };
  const festas: FestaImportada[] = [];
  let ignorados = 0;
  for (const l of linhas.slice(iCab + 1)) {
    const cliente = (l[iCli] ?? '').trim().slice(0, 120);
    const data = dataBRparaISO(l[iData] ?? '');
    if (!cliente || !data) { ignorados++; continue; }
    const segLido = iSeg >= 0 ? (l[iSeg] ?? '').trim() : '';
    const seg = segLido ? casar(segLido, SEGMENTOS).slice(0, 40) : '';
    const hom = iHom >= 0 ? (l[iHom] ?? '').trim().slice(0, 80) : '';
    const valor = Math.max(numeroBR(iVal >= 0 ? l[iVal] ?? '' : ''), 0);
    festas.push({
      cliente, data_evento: data,
      segmento: seg || null,
      servicos: [...new Set(iServ.map(i => (l[i] ?? '').trim()).filter(Boolean).map(x => casar(x, SERVICOS).slice(0, 40)))],
      condicao_pagto: iCond >= 0 ? (l[iCond] ?? '').trim().slice(0, 40) || null : null,
      tema: iTema >= 0 ? (l[iTema] ?? '').trim().slice(0, 80) || null : null,
      homenageado: hom || null,
      local: iLocal >= 0 ? (l[iLocal] ?? '').trim().slice(0, 200) || null : null,
      criancas: iKids >= 0 && /^\d+$/.test((l[iKids] ?? '').trim()) ? Math.min(+l[iKids].trim(), 1000) : null,
      horario: iIni >= 0 ? horaDe(l[iIni] ?? '') : null, horario_fim: iFim >= 0 ? horaDe(l[iFim] ?? '') : null,
      valor, recebido: Math.max(numeroBR(iRec >= 0 ? l[iRec] ?? '' : ''), 0),
      titulo: `${seg || 'Festa'} de ${hom || cliente}`.slice(0, 120),
    });
  }
  return { festas, ignorados, erro: null as string | null };
}

/** Linha da planilha -> negócio do CRM (festa já fechada, ou realizada se a data passou). */
export function negocioDaFesta(f: FestaImportada, hoje = hojeISO()) {
  const pago = f.valor > 0 && f.recebido >= f.valor;
  const parcial = f.recebido > 0 && !pago;
  return {
    titulo: f.titulo, data_evento: f.data_evento, status: f.data_evento < hoje ? 'realizado' : 'fechado',
    valor: Math.max(f.valor, parcial ? f.recebido : 0), sinal_valor: parcial ? f.recebido : 0, sinal_pago: parcial, saldo_pago: pago,
    segmento: f.segmento, servicos: f.servicos, condicao_pagto: f.condicao_pagto, tema: f.tema, homenageado: f.homenageado,
    local: f.local, criancas: f.criancas, horario: f.horario, horario_fim: f.horario_fim,
  };
}

/** Endereço amigável da página de pedidos: letras minúsculas, números e hífens (3 a 50 caracteres). */
export function slugDaEmpresa(nome: string): string {
  const base = semAcento(nome).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/g, '');
  return base.length >= 3 ? base : `recreacao-${base || 'festa'}`.replace(/-+$/g, '');
}

/** Link da página de pedidos. O QR code leva `?c=qr` para a origem sair como "QR code". */
export const linkPedido = (origem: string, slug: string, canal: 'link' | 'qr' = 'link') =>
  `${origem}/o/${slug}${canal === 'qr' ? '?c=qr' : ''}`;

/** Primeira resposta ao cliente que pediu orçamento, pronta para o WhatsApp. */
export function mensagemResposta(n: Pick<Negocio, 'titulo' | 'data_evento'>, cliente: Cliente, empresa: string) {
  const data = n.data_evento ? ` para o dia ${formatDateBR(n.data_evento)}` : '';
  return `Olá, ${cliente.nome.split(' ')[0]}! Aqui é da ${empresa}. Recebi seu pedido de orçamento${data} e vou te passar os valores. Pode me contar mais detalhes da festa?`;
}
