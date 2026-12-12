import { createClient, type User } from '@supabase/supabase-js';

/** Cliente com a service role: ignora RLS. Usar só em rotas de servidor. */
export function supabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são obrigatórias no servidor.');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Valida o "Authorization: Bearer <token>" enviado pelo navegador e devolve o usuário logado. */
export async function usuarioDaRequisicao(request: Request): Promise<User | null> {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await supabaseAdmin().auth.getUser(token);
  if (error) return null;
  return data.user;
}
