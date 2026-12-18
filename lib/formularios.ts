import { diasEntre, type Cliente, type Filho, type Lembrete, type Negocio } from './crm';
import { formatDateBR, hojeISO } from './utils';
import { descricaoColeta, itensDoFormulario } from './formularioPerfil';

export type TipoForm = 'pos_sinal' | 'pos_festa' | 'monitor';
export const TIPOS_FORM: TipoForm[] = ['pos_sinal', 'pos_festa', 'monitor'];

export interface Formulario {
  id: string; negocio_id: string; tipo: TipoForm; token: string; link_ativo: boolean; expira_em: string;
  aberto_em: string | null; abertos: number; respondido_em: string | null;
  respostas: Record<string, unknown>[];
  /** campo -> valor que o cliente respondeu e que NÃO foi gravado porque a empresa já tinha outro valor. */
  conflitos: Record<string, string>;
}
export const FORM_COLUNAS = 'id, negocio_id, tipo, token, link_ativo, expira_em, aberto_em, abertos, respondido_em, respostas, conflitos';

export const FORM_INFO: Record<TipoForm, { titulo: string; quem: string; coleta: string; quando: string }> = {
  pos_sinal: {
    titulo: 'Dados da festa (depois do sinal)', quem: 'cliente',
    coleta: descricaoColeta(null),
    quando: 'Mande depois do sinal pago.',
  },
  pos_festa: {
    titulo: 'Pesquisa pós-festa (cliente)', quem: 'cliente',
    coleta: 'Nota de 1 a 5, o que mais gostou e o que melhorar. O cliente é avisado de que os dados servem para contato futuro.',
    quando: 'Abre no dia da festa. O funil lembra 1 dia depois.',
  },
  monitor: {
    titulo: 'Feedback do coordenador (equipe)', quem: 'equipe',
    coleta: 'Nome do coordenador, como foi a festa e o que melhorar. Até 10 respostas por festa, todas somadas ao feedback da equipe.',
    quando: 'Abre no dia da festa. Pode mandar no grupo da equipe.',
  },
};

/** Descrição do que o formulário coleta, conforme o tipo da festa. */
export const coletaForm = (tipo: TipoForm, segmento: string | null | undefined) => (tipo === 'pos_sinal' ? descricaoColeta(segmento) : FORM_INFO[tipo].coleta);

export const linkFormulario = (origem: string, token: string) => `${origem}/f/${token}`;

export type EstadoForm = 'sem_link' | 'aguardando' | 'respondido' | 'expirado' | 'desligado';
export function estadoForm(f: Formulario | undefined, agora = Date.now()): EstadoForm {
  if (!f) return 'sem_link';
  if (f.respondido_em) return 'respondido';
  if (!f.link_ativo) return 'desligado';
  if (Date.parse(f.expira_em) <= agora) return 'expirado';
  return 'aguardando';
}
export const ESTADO_TEXTO: Record<EstadoForm, string> = {
  sem_link: 'sem link', aguardando: 'aguardando', respondido: 'respondido', expirado: 'link expirado', desligado: 'link desligado',
};

/** Quantos formulários desta festa já foram respondidos e quantos conflitos esperam decisão. */
export function resumoForms(forms: Formulario[]) {
  return {
    respondidos: forms.filter(f => f.respondido_em).length,
    conflitos: forms.reduce((s, f) => s + Object.keys(f.conflitos ?? {}).length, 0),
  };
}

const primeiroNome = (c: Pick<Cliente, 'nome'>) => c.nome.trim().split(/\s+/)[0] ?? '';

/** Mensagem pronta para o WhatsApp. O sistema não envia nada: a empresa confere e manda. */
export function mensagemFormulario(tipo: TipoForm, n: Negocio, c: Cliente, empresa: string, link: string): string {
  const quando = n.data_evento ? ` do dia ${formatDateBR(n.data_evento)}` : '';
  if (tipo === 'pos_sinal') {
    return [`Olá, ${primeiroNome(c)}! Que alegria ter você com a ${empresa}! 🎈`, '',
      `Para deixarmos a festa${quando} do jeitinho que você sonhou, preencha este formulário rápido (${itensDoFormulario(n.segmento)}):`,
      link, '', 'Qualquer dúvida é só chamar!'].join('\n');
  }
  if (tipo === 'pos_festa') {
    return [`Olá, ${primeiroNome(c)}! Foi um prazer fazer parte da festa${quando}! 🎉`, '',
      'Pode nos contar como foi? Leva menos de 1 minuto e nos ajuda a melhorar sempre:', link, '', `Obrigado pela confiança! ${empresa}`].join('\n');
  }
  return [`Pessoal, obrigado pela festa${quando} (${n.titulo})! 🙌`, '',
    'Contem pra gente como foi (leva 1 minuto):', link].join('\n');
}

export function mensagemErroFormulario(msg: string | undefined): string {
  const m = msg ?? '';
  if (m.includes('FORMULARIO_CEDO')) return 'Este formulário abre no dia da festa.';
  if (m.includes('FORMULARIO_JA_RESPONDIDO')) return 'Este formulário já foi respondido. Obrigado!';
  if (m.includes('FORMULARIO_DADOS')) return 'Confira os campos (datas, horários, CPF e tamanhos) e tente de novo.';
  if (m.includes('FORMULARIO_INDISPONIVEL')) return 'Este link não está mais disponível. Fale com a empresa.';
  return 'Não foi possível enviar agora. Tente de novo em instantes.';
}

export const CAMPO_ROTULO: Record<string, string> = {
  local: 'Endereço da festa', tema: 'Tema', homenageado: 'Homenageado', homenageado_nasc: 'Nascimento do homenageado',
  horario: 'Horário de início', horario_fim: 'Horário de término', criancas: 'Quantidade de pessoas', idade: 'Faixa etária da festa',
  faixa_etaria: 'Faixa etária (cliente)', dor_desejo: 'Dor/desejo', cpf: 'CPF', nota_festa: 'Nota da festa',
  feedback_contratante: 'Feedback do contratante',
};

/** Nome do campo para a empresa decidir (filho:<id>:nascimento vira "Nascimento de Lia"). */
export function rotuloConflito(campo: string, filhos: Filho[]): string {
  if (campo.startsWith('filho:')) {
    const [, id, qual] = campo.split(':');
    const nome = filhos.find(f => f.id === id)?.nome ?? 'filho';
    return qual === 'gosta' ? `O que ${nome} gosta` : `Nascimento de ${nome}`;
  }
  return CAMPO_ROTULO[campo] ?? campo;
}

/** O que a empresa tem hoje no campo (para mostrar ao lado do que o cliente respondeu). */
export function valorAtual(campo: string, n: Negocio, c: Cliente | undefined, filhos: Filho[]): string {
  if (campo.startsWith('filho:')) {
    const [, id, qual] = campo.split(':');
    const f = filhos.find(x => x.id === id);
    return (qual === 'gosta' ? f?.gosta : f?.nascimento) ?? '';
  }
  if (campo === 'faixa_etaria' || campo === 'dor_desejo') return c?.[campo] ?? '';
  if (campo === 'cpf') return c?.cpf ? 'já cadastrado' : '';
  const v = (n as unknown as Record<string, unknown>)[campo];
  return v == null ? '' : String(v);
}

/** Valor para mostrar: datas em formato brasileiro, horário sem segundos, CPF mascarado. */
export function valorMostrar(campo: string, v: string): string {
  if (!v) return '—';
  if (campo === 'cpf') return `***.${v.slice(3, 6)}.${v.slice(6, 9)}-**`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return formatDateBR(v);
  if (/^\d{2}:\d{2}:\d{2}$/.test(v)) return v.slice(0, 5);
  return v;
}

/** Lembretes do funil sobre os formulários (sem enviar nada: a empresa decide). */
export function lembretesFormularios(clientes: Pick<Cliente, 'id' | 'nome'>[], negocios: Negocio[], forms: Formulario[], hoje = hojeISO()): Lembrete[] {
  const nome = new Map(clientes.map(c => [c.id, c.nome]));
  const por = new Map<string, Formulario>(forms.map(f => [`${f.negocio_id}:${f.tipo}`, f]));
  const out: Lembrete[] = [];
  for (const n of negocios) {
    if (!nome.has(n.cliente_id) || (n.status !== 'fechado' && n.status !== 'realizado')) continue;
    const quem = nome.get(n.cliente_id);
    const dias = n.data_evento ? diasEntre(n.data_evento, hoje) : 0; // dias desde a festa
    const sinal = por.get(`${n.id}:pos_sinal`), pos = por.get(`${n.id}:pos_festa`), mon = por.get(`${n.id}:monitor`);
    const pendente = (f: Formulario | undefined) => !f?.respondido_em;

    if (n.sinal_pago && dias <= 0 && pendente(sinal)) {
      out.push({
        chave: `form-sinal-${n.id}`, tipo: 'formulario', clienteId: n.cliente_id, negocioId: n.id, urgencia: n.data_evento ? -dias - 100 : 100,
        texto: sinal ? `${quem} ainda não preencheu o formulário de dados de ${n.titulo}. Que tal lembrar pelo WhatsApp?` : `O sinal de ${n.titulo} (${quem}) foi pago: mande o formulário para o cliente completar os dados da festa.`,
      });
    }
    if (n.data_evento && dias >= 1 && dias <= 30) {
      if (pendente(pos)) out.push({
        chave: `form-pos-${n.id}`, tipo: 'formulario', clienteId: n.cliente_id, negocioId: n.id, urgencia: -dias - 300,
        texto: `${n.titulo} foi há ${dias} ${dias === 1 ? 'dia' : 'dias'}: mande a pesquisa pós-festa para ${quem}.`,
      });
      if ((n.precisa_freelancer || n.evento_id) && pendente(mon)) out.push({
        chave: `form-monitor-${n.id}`, tipo: 'formulario', clienteId: n.cliente_id, negocioId: n.id, urgencia: -dias - 250,
        texto: `Peça o feedback da equipe sobre ${n.titulo} (${quem}): mande o formulário do coordenador.`,
      });
    }
  }
  for (const f of forms) {
    const n = negocios.find(x => x.id === f.negocio_id);
    if (!n || !nome.has(n.cliente_id)) continue;
    const qtd = Object.keys(f.conflitos ?? {}).length;
    if (qtd > 0) out.push({
      chave: `form-conflito-${f.id}-${qtd}`, tipo: 'formulario', clienteId: n.cliente_id, negocioId: n.id, urgencia: -1800,
      texto: `${nome.get(n.cliente_id)} respondeu o formulário de ${n.titulo}, mas ${qtd} ${qtd === 1 ? 'resposta difere' : 'respostas diferem'} do que você já tinha. Nada foi sobrescrito: confira e decida.`,
    });
    else if (f.respondido_em && Date.now() - Date.parse(f.respondido_em) < 7 * 86_400_000) out.push({
      chave: `form-resp-${f.id}`, tipo: 'formulario', clienteId: n.cliente_id, negocioId: n.id, urgencia: -1700,
      texto: `${nome.get(n.cliente_id)} respondeu o formulário de ${n.titulo}. As respostas já estão na ficha.`,
    });
  }
  return out;
}
