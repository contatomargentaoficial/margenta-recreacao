/**
 * Acesso ao banco de TESTE para preparar cenários e conferir resultados.
 * Recusa rodar contra qualquer Supabase que não seja local, para nunca
 * criar ou apagar dados no projeto de produção.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';

const URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';
const ANON = process.env.SUPABASE_ANON_KEY ?? '';
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';

export const SENHA = 'Teste@12345';

function garantirBancoDeTeste() {
  const host = new globalThis.URL(URL).hostname;
  const local = ['127.0.0.1', 'localhost', '::1'].includes(host) || host.endsWith('.local');
  if (!local && process.env.E2E_PERMITIR_REMOTO !== '1') {
    throw new Error(
      `Os testes E2E só rodam contra um Supabase local (recebido: ${host}). ` +
        'Isso protege o banco de produção. Use `supabase start --workdir e2e`.'
    );
  }
  if (!ANON || !SERVICE) {
    throw new Error('Defina SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY (saída de `supabase status -o env --workdir e2e`).');
  }
}

let _admin: SupabaseClient | null = null;
/** Cliente com chave de serviço: só para montar cenários (ignora RLS). */
export function admin(): SupabaseClient {
  garantirBancoDeTeste();
  _admin ??= createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
  return _admin;
}

/** Cliente logado como um usuário real (respeita RLS), para testar as regras do banco. */
export async function comoUsuario(email: string, senha = SENHA): Promise<SupabaseClient> {
  garantirBancoDeTeste();
  const c = createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: senha });
  if (error) throw error;
  return c;
}

export const unico = (prefixo: string) => `${prefixo}-${randomUUID().slice(0, 8)}`;
export const emailUnico = (prefixo: string) => `${unico(prefixo)}@example.com`;

/** Data (AAAA-MM-DD) daqui a N dias, no fuso de Brasília (o mesmo do banco: hoje_br()). */
export function daquiADias(n: number): string {
  const hojeBR = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const d = new Date(`${hojeBR}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export interface Empresa { id: string; email: string; nome: string; empresa_nome: string }
export interface Recreador { user_id: string; profissional_id: string; email: string; nome: string }

/**
 * Cria uma empresa de teste. Por padrão ela já tem o cadastro completo (CNPJ, endereço e consentimento),
 * para o popup de primeiro acesso não cobrir a tela dos outros testes. `semCadastro` cria como empresa nova.
 */
export async function criarEmpresa(opcoes: { semCadastro?: boolean } = {}): Promise<Empresa> {
  const email = emailUnico('empresa');
  const empresa_nome = unico('Empresa Teste');
  const nome = 'Dona Teste';
  const { data, error } = await admin().auth.admin.createUser({
    email,
    password: SENHA,
    email_confirm: true,
    user_metadata: { tipo: 'proprietario', nome, empresa_nome },
  });
  if (error) throw error;
  if (!opcoes.semCadastro) {
    const { error: e2 } = await admin().from('empresa_dados').insert({
      empresa_id: data.user.id, doc_tipo: 'cnpj', documento: gerarCNPJ(), cep: '01001000', logradouro: 'Praça da Sé', numero: '1',
      cidade: 'São Paulo', uf: 'SP', consentimento_em: new Date().toISOString(), consentimento_versao: 'teste',
    });
    if (e2) throw e2;
  }
  return { id: data.user.id, email, nome, empresa_nome };
}

export async function criarAdmin(): Promise<Empresa> {
  const e = await criarEmpresa();
  const { error } = await admin().from('admins').insert({ user_id: e.id });
  if (error) throw error;
  return e;
}

export async function criarRecreador(opcoes: {
  talentos: string[];
  disponivel_rede?: boolean;
  empresa_id?: string;
}): Promise<Recreador> {
  const email = emailUnico('recreador');
  const nome = unico('Recreador');
  const { data, error } = await admin().auth.admin.createUser({
    email,
    password: SENHA,
    email_confirm: true,
    user_metadata: {
      tipo: 'recreador',
      nome,
      telefone: '(11) 98888-0000',
      especialidades: opcoes.talentos,
      disponivel_rede: opcoes.disponivel_rede ?? true,
      empresa_id: opcoes.empresa_id,
      // entrar numa equipe exige CPF válido + aceite (LGPD)
      ...(opcoes.empresa_id ? { cpf: gerarCPF(), consentimento_versao: 'teste' } : {}),
    },
  });
  if (error) throw error;
  const { data: prof, error: e2 } = await admin()
    .from('profissionais')
    .select('id')
    .eq('user_id', data.user.id)
    .single();
  if (e2) throw e2;
  return { user_id: data.user.id, profissional_id: prof.id, email, nome };
}

/** Talento exclusivo do teste, para o convite não vazar para recreadores de outros testes. */
export async function criarTalento(): Promise<string> {
  const nome = unico('Talento');
  const { error } = await admin().from('talentos').insert({ nome, criado_por: null });
  if (error) throw error;
  return nome;
}

export async function criarEvento(
  empresaId: string,
  talento: string,
  extra: Partial<{ titulo: string; vagas_totais: number; vagas_por_talento: { talento: string; vagas: number; cache?: number; a_combinar?: boolean }[]; data_evento: string; hora_inicio: string; hora_fim: string; rede_disparada: boolean }> = {}
): Promise<{ id: string; titulo: string }> {
  const titulo = extra.titulo ?? unico('Festa');
  const { data, error } = await admin()
    .from('eventos')
    .insert({
      titulo,
      cliente: 'Cliente Teste',
      data_evento: extra.data_evento ?? daquiADias(30),
      hora_inicio: extra.hora_inicio ?? '14:00',
      hora_fim: extra.hora_fim ?? '18:00',
      localizacao: 'Rua Teste, 100, Jundiaí',
      valor_cache: 150,
      perfil_exigido: talento,
      talentos_exigidos: [talento],
      vagas_totais: extra.vagas_totais ?? 1,
      proprietario_id: empresaId,
      // padrão dos testes antigos: a rede já foi convidada (festa "aberta"); os testes novos passam false
      rede_disparada: extra.rede_disparada ?? true,
    })
    .select('id')
    .single();
  if (error) throw error;
  // Vagas por talento (ex.: 1 mágico + 2 garçons). Sem isso, o banco divide as vagas entre os talentos.
  if (extra.vagas_por_talento) {
    const r = await admin().rpc('aplicar_vagas', { p_evento: data.id, p_vagas: extra.vagas_por_talento });
    if (r.error) throw r.error;
  }
  return { id: data.id, titulo };
}

export async function convidar(eventoId: string, profissionalIds: string[]) {
  const { error } = await admin()
    .from('convites_escala')
    .insert(profissionalIds.map((p) => ({ evento_id: eventoId, profissional_id: p, status: 'pendente' })));
  if (error) throw error;
}

export async function statusConvite(eventoId: string, profissionalId: string): Promise<string> {
  const { data, error } = await admin()
    .from('convites_escala')
    .select('status')
    .eq('evento_id', eventoId)
    .eq('profissional_id', profissionalId)
    .single();
  if (error) throw error;
  return data.status;
}

export async function evento(eventoId: string) {
  const { data, error } = await admin().from('eventos').select('*').eq('id', eventoId).single();
  if (error) throw error;
  return data;
}

export async function assinatura(empresaId: string) {
  const { data, error } = await admin().from('assinaturas').select('*').eq('empresa_id', empresaId).single();
  if (error) throw error;
  return data;
}

// ---- CPF/CNPJ válidos e únicos (o banco recusa o mesmo documento em duas contas) ----
function dv(base: number[], pesos: number[]): number {
  const r = base.reduce((a, n, i) => a + n * pesos[i], 0) % 11;
  return r < 2 ? 0 : 11 - r;
}
const digitosAleatorios = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10));

export function gerarCNPJ(): string {
  const b = [...digitosAleatorios(8), 0, 0, 0, 1];
  b.push(dv(b, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]));
  b.push(dv(b, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]));
  return b.join('');
}

export function gerarCPF(): string {
  const b = digitosAleatorios(9);
  b.push(dv(b, [10, 9, 8, 7, 6, 5, 4, 3, 2]));
  b.push(dv(b, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]));
  return b.join('');
}

/** Recreador da equipe da empresa, sem talento nenhum, já com a marca de coordenador. */
export async function criarCoordenador(empresaId: string): Promise<Recreador> {
  const r = await criarRecreador({ talentos: [], disponivel_rede: false, empresa_id: empresaId });
  const { error } = await admin().from('equipe_membros').update({ coordenador: true }).eq('empresa_id', empresaId).eq('profissional_id', r.profissional_id);
  if (error) throw error;
  return r;
}
