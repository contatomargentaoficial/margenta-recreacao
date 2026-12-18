import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { traduzirErro } from '@/lib/api';
import { avisarRecreadores } from '@/lib/push';

/** Convida alguém da equipe restrita para a festa (fica "aguardando aceite"; o servidor escolhe a vaga e registra quem escalou). Devolve true se o convite saiu. */
export async function chamarEquipe(fonte: 'empresa' | 'coordenador', prof: { id: string; nome: string }, festaId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc(fonte === 'empresa' ? 'empresa_escalar' : 'coordenador_escalar', { p_evento: festaId, p_prof: prof.id, p_talento: null });
  if (error) { toast.error(traduzirErro(error)); return false; }
  toast.success(data === 'ja_na_escala' ? `${prof.nome} já está na escala.` : `${prof.nome} foi chamado e precisa aceitar no app.`);
  if (data === 'convidado') void avisarRecreadores(festaId, 'convite');
  return data === 'convidado';
}
