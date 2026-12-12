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

// Eventos
export async function fetchEventos(): Promise<EventoDB[]> {
  const { data, error } = await supabase
    .from('eventos')
    .select('*', { count: 'exact' }) // Forçar sem cache
    .order('data_evento', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function criarEvento(evento: Omit<EventoDB, 'id' | 'vagas_confirmadas' | 'status'>): Promise<EventoDB | null> {
  const { data, error } = await supabase
    .from('eventos')
    .insert([{ ...evento, vagas_confirmadas: 0, status: 'aberto' }])
    .select()
    .single();
  if (error) throw error;

  // Disparar convites automaticamente para profissionais compatíveis
  if (data) {
    await dispararConvitesParaEvento(data.id, data.perfil_exigido);
  }

  return data;
}

// Profissionais
export async function registrarProfissional(dados: ProfissionalDB): Promise<ProfissionalDB | null> {
  const { data, error } = await supabase
    .from('profissionais')
    .insert([dados])
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function fetchProfissionais(): Promise<ProfissionalDB[]> {
  const { data, error } = await supabase
    .from('profissionais')
    .select('*');
  if (error) throw error;
  return data || [];
}

// Convites e Matchmaking
export async function dispararConvitesParaEvento(eventoId: string, perfilExigido: string): Promise<void> {
  const { data: profissionais, error: profError } = await supabase
    .from('profissionais')
    .select('id')
    .contains('especialidades', [perfilExigido])
    .eq('status', 'ativo');

  if (profError) throw profError;
  if (!profissionais || profissionais.length === 0) return;

  const convites = profissionais.map(p => ({
    evento_id: eventoId,
    profissional_id: p.id,
    status: 'pendente'
  }));

  const { error: conviteError } = await supabase
    .from('convites_escala')
    .insert(convites);

  if (conviteError) throw conviteError;
}

export async function fetchConvitesPorProfissional(profissionalId: string): Promise<ConviteDB[]> {
  const { data, error } = await supabase
    .from('convites_escala')
    .select('*, evento:eventos(*)')
    .eq('profissional_id', profissionalId);
  if (error) throw error;
  return data || [];
}

export async function responderConvite(conviteId: string, status: 'confirmado' | 'recusado'): Promise<void> {
  const { error } = await supabase
    .from('convites_escala')
    .update({ status, respondido_em: new Date().toISOString() })
    .eq('id', conviteId);
  if (error) throw error;
}
