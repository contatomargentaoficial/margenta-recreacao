import { supabase } from '@/lib/supabase';
import { BUCKET_DOC, BUCKET_FOTO } from '@/lib/arquivos';

/** Versão dos Termos/Política que o usuário aceita no cadastro. Subir ao mudar o texto. */
export const VERSAO_TERMOS = '2026-12-v2';

/** Versão do texto de consentimento sobre os dados cadastrais da empresa (CPF/CNPJ, endereço, Pix). Subir ao mudar o texto. */
export const VERSAO_CONSENTIMENTO_DADOS = '2026-12-d1';
export const TEXTO_CONSENTIMENTO_DADOS =
  'Autorizo a Margenta a guardar os dados cadastrais da minha empresa (CPF ou CNPJ, endereço e chave Pix) para emitir orçamentos, cobrar a mensalidade e operar o sistema, conforme a Política de Privacidade. Posso baixar ou apagar esses dados quando quiser.';

/** Versão do aceite do recreador que entra numa equipe (CPF, nome, WhatsApp e PIX). Subir ao mudar o texto. */
export const VERSAO_CONSENTIMENTO_EQUIPE = '2026-12-r1';
export const textoConsentimentoEquipe = (empresa: string) =>
  `Autorizo a ${empresa} a guardar meu nome, WhatsApp, PIX e CPF para me enviar convites, montar a escala e pagar meu cachê. A ${empresa} e os coordenadores que ela indicar veem meu nome e o que for preciso para a escala; o CPF só a ${empresa} vê, nunca o coordenador nem outras empresas. Posso retirar esta autorização quando quiser no meu Perfil, e então saio da equipe e meu CPF é apagado.`;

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

/** Apaga CPF/CNPJ, endereço e consentimento da empresa (a conta continua) e tira o Pix cadastrado. */
export async function apagarDadosCadastraisEmpresa(): Promise<void> {
  const { error } = await supabase.rpc('apagar_dados_empresa');
  if (error) throw error;
  const { data } = await supabase.auth.getUser();
  if (data.user) await supabase.from('crm_pix').delete().eq('empresa_id', data.user.id); // melhor esforço (mensalidade em atraso trava o CRM)
}
