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

// Convites e Matchmaking
/**
 * Convida todos os recreadores ativos que têm pelo menos um dos talentos pedidos.
 * As regras do banco (RLS) só deixam a empresa ver os recreadores abertos na rede
 * e os privados dela, então os privados de outras empresas nunca são convidados.
 * Quem já foi convidado para o evento não recebe outro convite.
 * Fichas sem login só são convidadas se forem da própria equipe (sem login, ninguém responde).
 * Devolve quantos convites novos foram criados.
 */
export async function dispararConvitesParaEvento(eventoId: string, talentos: string[], empresaId: string): Promise<number> {
  if (talentos.length === 0) return 0;
  const { data: profissionais, error: profError } = await supabase
    .from('profissionais')
    .select('id')
    .overlaps('especialidades', talentos)
    .eq('status', 'ativo')
    // Só quem tem login (consegue responder) ou é da própria equipe da empresa
    .or(`user_id.not.is.null,empresa_id.eq.${empresaId}`);

  if (profError) throw profError;
  if (!profissionais || profissionais.length === 0) return 0;

  const convites = profissionais.map(p => ({
    evento_id: eventoId,
    profissional_id: p.id,
    status: 'pendente',
  }));

  const { data, error: conviteError } = await supabase
    .from('convites_escala')
    .upsert(convites, { onConflict: 'evento_id,profissional_id', ignoreDuplicates: true })
    .select('id');

  if (conviteError) throw conviteError;
  return data?.length ?? 0;
}

/** Erros do banco traduzidos para a tela. */
const ERROS: Record<string, string> = {
  VAGAS_ESGOTADAS: 'As vagas deste evento já foram preenchidas.',
  CHOQUE_HORARIO: 'Você já confirmou outro evento nesse horário.',
  EVENTO_PASSADO: 'Este evento já aconteceu.',
  EVENTO_CANCELADO: 'Este evento foi cancelado pela empresa.',
  CONVITE_NAO_ENCONTRADO: 'Convite não encontrado. Atualize a tela.',
  RESPOSTA_INVALIDA: 'Não dá para fazer isso com este convite agora. Atualize a tela.',
  EVENTO_NAO_ENCONTRADO: 'Evento não encontrado.',
  PLANO_TROCA_DATA: 'Este evento já aconteceu. No teste grátis ou com pagamento em atraso, assine para criar outro evento.',
  VAGAS_INVALIDAS: 'O evento precisa de pelo menos 1 vaga.',
};

export function traduzirErro(err: unknown, padrao = 'Algo deu errado. Verifique a internet e tente de novo.'): string {
  const msg = (err as { message?: string })?.message ?? '';
  const codigo = Object.keys(ERROS).find(k => msg.includes(k));
  return codigo ? ERROS[codigo] : padrao;
}

export type RespostaConvite = 'confirmado' | 'recusado' | 'desistiu';

/** Responde pelo banco: respeita vagas, choque de horário e evento passado/cancelado. */
export async function responderConvite(conviteId: string, resposta: RespostaConvite): Promise<void> {
  const { error } = await supabase.rpc('responder_convite', { p_convite: conviteId, p_resposta: resposta });
  if (error) throw error;
}
