import { supabase } from './supabase';

/** Usados se a lista do banco não carregar. */
export const TALENTOS_PADRAO = ['Recreação Geral', 'Pintura Facial', 'Escultura em Balões', 'Mágico'];

export async function buscarTalentos(): Promise<string[]> {
  const { data, error } = await supabase.from('talentos').select('nome').order('nome');
  if (error || !data?.length) return TALENTOS_PADRAO;
  return data.map((t) => t.nome as string);
}

/** Cria um talento novo (só empresas). Se já existir com outro "jeito de escrever", devolve o existente. */
export async function criarTalento(nome: string, existentes: string[]): Promise<string> {
  const limpo = nome.trim().replace(/\s+/g, ' ');
  if (limpo.length < 2) throw new Error('O nome do talento precisa ter pelo menos 2 letras.');
  const igual = existentes.find((t) => t.toLowerCase() === limpo.toLowerCase());
  if (igual) return igual;
  const { error } = await supabase.from('talentos').insert({ nome: limpo });
  // 23505 = já existe (criado por outra empresa ao mesmo tempo)
  if (error && error.code !== '23505') throw error;
  return limpo;
}
