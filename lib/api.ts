import { supabase } from './supabase';

export interface EventoDB {
  id: string;
  titulo: string;
  cliente: string;
  data_evento: string;
  hora_inicio: string;
  hora_fim: string;
  localizacao: string;
  valor_cache: number;
  perfil_exigido: string;
  talentos_exigidos?: string[];
  evento_vagas?: { talento: string; vagas: number; ordem: number; cache?: number | null; a_combinar?: boolean }[];
  vagas_totais: number;
  vagas_confirmadas: number;
  status: string;
  observacoes?: string;
  criado_em?: string;
}

export interface ProfissionalDB {
  id?: string;
  nome: string;
  email: string;
  telefone: string;
  pix_chave?: string;
  especialidades: string[];
  avaliacao?: number;
  status?: string;
  disponivel_rede?: boolean;
}

export interface ConviteDB {
  id: string;
  evento_id: string;
  profissional_id: string;
  status: 'pendente' | 'confirmado' | 'recusado';
  enviado_em?: string;
  respondido_em?: string;
  evento?: EventoDB;
  profissional?: ProfissionalDB;
}

export interface VagaTalento { talento: string; vagas: number; cache?: number; a_combinar?: boolean }

/** Grava as vagas do evento, uma quantidade por talento (ex.: 1 mágico, 2 garçons). */
export async function definirVagasEvento(eventoId: string, vagas: VagaTalento[]): Promise<void> {
  const { error } = await supabase.rpc('definir_vagas_evento', { p_evento: eventoId, p_vagas: vagas });
  if (error) throw error;
}

/**
 * Convida quem tem algum dos talentos do evento (rede aberta ou equipe da empresa),
 * já com a vaga do talento anotada no convite. Quem já foi convidado não recebe outro.
 * Devolve quantos convites novos foram criados.
 */
export async function dispararConvitesParaEvento(eventoId: string, favoritosHoras?: number): Promise<number> {
  const { data, error } = await supabase.rpc('convidar_evento', { p_evento: eventoId, p_favoritos_horas: favoritosHoras ?? null });
  if (error) throw error;
  return (data as number) ?? 0;
}

/** Erros do banco traduzidos para a tela. */
const ERROS: Record<string, string> = {
  EQUIPE_FECHADA_OUTRA: 'Você faz parte de uma equipe fechada e não pode entrar em outra. Fale com a empresa da sua equipe.',
  JA_EM_OUTRA_EQUIPE: 'Esta equipe é fechada e só aceita quem não está em outras equipes. Saia das outras equipes primeiro.',
  MEMBROS_EM_OUTRAS_EQUIPES: 'Alguns recreadores da sua equipe também estão em equipes de outras empresas. Para fechar a equipe, eles precisam sair das outras primeiro.',
  VAGAS_ESGOTADAS: 'As vagas para o seu talento neste evento já foram preenchidas.',
  USE_VAGAS_POR_TALENTO: 'O app foi atualizado. Recarregue a página e tente de novo.',
  CHOQUE_HORARIO: 'Você já confirmou outro evento nesse horário.',
  EVENTO_PASSADO: 'Este evento já aconteceu.',
  EVENTO_CANCELADO: 'Este evento foi cancelado pela empresa.',
  CONVITE_NAO_ENCONTRADO: 'Convite não encontrado. Atualize a tela.',
  RESPOSTA_INVALIDA: 'Não dá para fazer isso com este convite agora. Atualize a tela.',
  VAGA_INVALIDA: 'Essa vaga não está disponível para você neste evento. Atualize a tela.',
  EVENTO_NAO_ENCONTRADO: 'Evento não encontrado.',
  PLANO_TROCA_DATA: 'Este evento já aconteceu. No teste grátis ou com pagamento em atraso, assine para criar outro evento.',
  VAGAS_INVALIDAS: 'O evento precisa de pelo menos 1 vaga.',
  DATA_PASSADA: 'A data do evento já passou.',
  VAGAS_MENOR_QUE_CONFIRMADOS: 'Já há confirmados em um talento a mais do que essas vagas. Tire alguém da escala antes de reduzir ou remover o talento.',
  RECREADOR_NAO_ENCONTRADO: 'Essa pessoa não está no seu histórico nem na sua equipe.',
  RECREADOR_INDISPONIVEL: 'Essa pessoa saiu da sua equipe e fechou o perfil para a rede: não dá para convidar.',
  SEM_TALENTO_DA_VAGA: 'Essa pessoa não tem nenhum dos talentos que este evento pede.',
  NOTA_GRANDE: 'A nota passou de 1000 caracteres. Encurte e tente de novo.',
  JANELA_INVALIDA: 'Escolha entre 1 e 168 horas.',
  NAO_PODE_AVALIAR: 'Você só pode avaliar quem trabalhou em um evento seu que já aconteceu.',
  NOTA_INVALIDA: 'Escolha de 1 a 5 estrelas.',
  COMENTARIO_GRANDE: 'O comentário passou de 500 caracteres.',
  LINK_EQUIPE_INVALIDO: 'Este convite não é válido. Peça um link novo à empresa.',
  LINK_EQUIPE_USADO: 'Este convite já foi usado por outra pessoa. Peça um link novo à empresa.',
  EQUIPE_CONVITES_LIMITE: 'Limite de 300 integrantes cadastrados.',
  SO_PROPRIETARIO: 'Só a empresa pode ver este acompanhamento.',
  SO_COORDENADOR: 'Seu acesso de coordenador não está ativo. Fale com a empresa.',
  COORDENADOR_RECREADOR_INDISPONIVEL: 'Este recreador não está disponível para convite.',
  TALENTO_NAO_COMBINA: 'O talento desta pessoa não combina com as vagas da festa.',
  COORDENADOR_SEM_CONTA: 'Esta pessoa ainda não criou a conta no app. Peça para ela entrar pelo link da equipe.',
  COORDENADORES_LIMITE: 'Limite de 100 coordenadores cadastrados.',
  EMPRESA_NAO_ENCONTRADA: 'Link de equipe inválido. Peça um link novo à empresa.',
};

export function traduzirErro(err: unknown, padrao = 'Algo deu errado. Verifique a internet e tente de novo.'): string {
  const msg = (err as { message?: string })?.message ?? '';
  if (/value too long|22001/i.test(msg)) return 'Algum texto ficou grande demais. Encurte e tente de novo.';
  const codigo = Object.keys(ERROS).find(k => msg.includes(k));
  return codigo ? ERROS[codigo] : padrao;
}

export type RespostaConvite = 'confirmado' | 'recusado' | 'desistiu';

/** Responde pelo banco: respeita vagas, choque de horário e evento passado/cancelado. */
export async function responderConvite(conviteId: string, resposta: RespostaConvite, talento?: string): Promise<void> {
  const { error } = await supabase.rpc('responder_convite', { p_convite: conviteId, p_resposta: resposta, p_talento: talento ?? null });
  if (error) throw error;
}
