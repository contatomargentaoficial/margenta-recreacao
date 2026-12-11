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
  id: string;
  nome: string;
  email: string;
  telefone: string;
  pix_chave?: string;
  especialidades: string[];
  avaliacao: number;
  status: string;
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
  try {
    const { data, error } = await supabase
      .from('eventos')
      .select('*')
      .order('data_evento', { ascending: true });

    if (error || !data || data.length === 0) {
      console.warn('Usando fallback local ou banco vazio:', error);
      return [];
    }
    return data;
  } catch (err) {
    console.error('Erro ao buscar eventos:', err);
    return [];
  }
}

export async function criarEvento(evento: Omit<EventoDB, 'id' | 'vagas_confirmadas' | 'status'>): Promise<EventoDB | null> {
  try {
    const { data, error } = await supabase
      .from('eventos')
      .insert([{
        ...evento,
        vagas_confirmadas: 0,
        status: 'aberto'
      }])
      .select()
      .single();

    if (error) {
      console.error('Erro Supabase ao criar evento:', error);
      return null;
    }
    return data;
  } catch (err) {
    console.error('Erro ao criar evento:', err);
    return null;
  }
}

// Convites / Escalacao
export async function fetchConvitesPorProfissional(profissionalId: string): Promise<ConviteDB[]> {
  try {
    const { data, error } = await supabase
      .from('convites_escala')
      .select('*, evento:eventos(*)')
      .eq('profissional_id', profissionalId);

    if (error || !data) return [];
    return data;
  } catch (err) {
    console.error('Erro ao buscar convites:', err);
    return [];
  }
}

export async function responderConvite(conviteId: string, status: 'confirmado' | 'recusado'): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('convites_escala')
      .update({
        status,
        respondido_em: new Date().toISOString()
      })
      .eq('id', conviteId);

    if (error) return false;
    return true;
  } catch (err) {
    console.error('Erro ao responder convite:', err);
    return false;
  }
}
