import type { User } from '@supabase/supabase-js';
import { desligarAvisosDesteAparelho } from './push';
import { supabase } from './supabase';

export type TipoUsuario = 'proprietario' | 'recreador' | 'coordenador';

export interface Perfil {
  id: string;
  tipo: TipoUsuario;
  nome: string;
  empresa_nome: string | null;
}

export const rotaDoTipo = (tipo: TipoUsuario) => (tipo === 'proprietario' ? '/proprietario/crm' : tipo === 'coordenador' ? '/coordenador' : '/recreador');
export const rotaLogin = (tipo: TipoUsuario) => (tipo === 'proprietario' ? '/login/empresa' : tipo === 'coordenador' ? '/login/coordenador' : '/login/recreador');

interface CadastroBase {
  email: string;
  senha: string;
  nome: string;
}

export interface CadastroProprietario extends CadastroBase {
  tipo: 'proprietario';
  empresa_nome: string;
  aceite_versao: string;
  // CPF/CNPJ e endereço não são mais pedidos no cadastro: vêm no primeiro acesso (popup) e ficam em empresa_dados
}

export interface CadastroRecreador extends CadastroBase {
  tipo: 'recreador';
  telefone: string;
  pix_chave?: string;
  especialidades: string[];
  disponivel_rede: boolean;
  empresa_id?: string; // empresa que convidou (link de convite)
  cpf?: string; // só com link de equipe: vai junto com o aceite (consentimento_versao)
  consentimento_versao?: string;
  aceite_versao: string;
}

/** Coordenador de evento: só se cadastra com o link pessoal que a empresa mandou (coordenador_token). */
export interface CadastroCoordenador extends CadastroBase {
  tipo: 'coordenador';
  coordenador_token: string;
  aceite_versao: string;
}

export type DadosCadastro = CadastroProprietario | CadastroRecreador | CadastroCoordenador;

/** Cria a conta. O perfil (e a ficha do recreador) é gerado no banco pelo trigger handle_new_user. */
export async function cadastrar(dados: DadosCadastro) {
  const { email, senha, ...metadados } = dados;
  const { data, error } = await supabase.auth.signUp({
    email,
    password: senha,
    options: {
      data: metadados,
      emailRedirectTo: typeof window !== 'undefined' ? `${window.location.origin}${rotaLogin(dados.tipo)}` : undefined,
    },
  });
  if (error) throw error;
  // Sem sessão = o projeto exige confirmação por e-mail
  return { precisaConfirmarEmail: !data.session, user: data.user };
}

/** Cadastro simples da empresa: só nome da empresa, nome do proprietário, e-mail e senha. */
export interface CadastroEmpresaSimples { email: string; senha: string; nome: string; empresa_nome: string; aceite_versao: string }

/** Entrar/cadastrar com a conta Google. Volta para a tela de login da empresa, que termina o cadastro. */
export async function entrarComGoogle(tipo: TipoUsuario = 'proprietario') {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${window.location.origin}${rotaLogin(tipo)}` },
  });
  if (error) throw error;
}

/** Conta Google sem perfil ainda: cria o perfil de empresa (nome da empresa + aceite dos termos). */
export async function criarPerfilEmpresaGoogle(nome: string, empresaNome: string, aceiteVersao: string) {
  const { error } = await supabase.rpc('criar_perfil_empresa_google', { p_nome: nome, p_empresa_nome: empresaNome, p_aceite_versao: aceiteVersao });
  if (error) throw error;
}

export async function entrar(email: string, senha: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: senha });
  if (error) throw error;
  return data.user;
}

export async function sair() {
  // Celular compartilhado: quem sai deixa de receber os avisos desta conta
  await desligarAvisosDesteAparelho();
  await supabase.auth.signOut();
}

export async function recuperarSenha(email: string, tipo: TipoUsuario) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}${rotaLogin(tipo)}`,
  });
  if (error) throw error;
}

export async function buscarPerfil(user: User): Promise<Perfil | null> {
  const { data } = await supabase.from('perfis').select('id, tipo, nome, empresa_nome').eq('id', user.id).maybeSingle();
  if (data) return data as Perfil;
  // Fallback: metadados do cadastro (ex.: migração ainda não aplicada)
  const meta = user.user_metadata ?? {};
  if (meta.tipo === 'proprietario' || meta.tipo === 'recreador' || meta.tipo === 'coordenador') {
    return { id: user.id, tipo: meta.tipo, nome: meta.nome ?? user.email ?? '', empresa_nome: meta.empresa_nome ?? null };
  }
  return null;
}

const MENSAGENS: Record<string, string> = {
  'Invalid login credentials': 'E-mail ou senha incorretos.',
  'Email not confirmed': 'Confirme seu e-mail antes de entrar (veja sua caixa de entrada).',
  'User already registered': 'Já existe uma conta com este e-mail. Tente entrar.',
  'Password should be at least 6 characters.': 'A senha precisa ter pelo menos 6 caracteres.',
};

export function traduzirErroAuth(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (MENSAGENS[msg]) return MENSAGENS[msg];
  if (/rate limit/i.test(msg)) return 'Muitas tentativas. Aguarde alguns minutos e tente de novo.';
  if (msg.includes('EMPRESA_NOME_INVALIDO')) return 'Informe o nome da empresa (de 2 a 120 letras).';
  if (msg.includes('CPF_INVALIDO')) return 'CPF inválido. Confira os números.';
  if (msg.includes('LINK_EQUIPE_USADO')) return 'Este link pessoal já foi usado por outra conta. Peça um link novo à empresa.';
  if (msg.includes('LINK_EQUIPE_INVALIDO')) return 'Este link de equipe não é válido. Peça um link novo à empresa.';
  if (msg.includes('EQUIPE_FECHADA_OUTRA') || msg.includes('JA_EM_OUTRA_EQUIPE')) return 'Você já está em outra equipe fechada, então não dá para entrar nesta.';
  if (msg.includes('ACEITE_OBRIGATORIO')) return 'Marque a autorização dos seus dados para entrar na equipe.';
  if (msg.includes('PERFIL_JA_EXISTE')) return 'Esta conta já tem cadastro. Entre normalmente.';
  if (/password/i.test(msg)) return 'Senha inválida: use pelo menos 6 caracteres.';
  return msg || 'Não foi possível concluir. Tente novamente.';
}
