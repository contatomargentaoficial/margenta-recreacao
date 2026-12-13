import { supabase } from '@/lib/supabase';
import { BUCKET_DOC, BUCKET_FOTO } from '@/lib/arquivos';

/** Versão dos Termos/Política que o usuário aceita no cadastro. Subir ao mudar o texto. */
export const VERSAO_TERMOS = '2026-12-rascunho';

export async function baixarMeusDados(): Promise<void> {
  const { data, error } = await supabase.rpc('meus_dados');
  if (error) throw error;
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'meus-dados-margenta.json';
  a.click();
  URL.revokeObjectURL(url);
}

/** Apaga foto e documentos do Storage e depois a conta inteira. Sem volta. */
export async function excluirMinhaConta(): Promise<void> {
  const { data: arq } = await supabase.rpc('meus_arquivos');
  const fotos = ((arq as { fotos?: string[] } | null)?.fotos ?? []);
  const docs = ((arq as { documentos?: string[] } | null)?.documentos ?? []);
  if (fotos.length) { const { error } = await supabase.storage.from(BUCKET_FOTO).remove(fotos); if (error) throw error; }
  if (docs.length) { const { error } = await supabase.storage.from(BUCKET_DOC).remove(docs); if (error) throw error; }
  const { error } = await supabase.rpc('excluir_minha_conta');
  if (error) throw error;
  await supabase.auth.signOut();
}
