/** Chamadas ao Asaas. Só roda no servidor (usa a chave secreta). */
import { VALOR_CARTAO } from '@/lib/planos';
export const ASAAS_VALOR_CARTAO = VALOR_CARTAO;

function config() {
  const chave = process.env.ASAAS_API_KEY;
  if (!chave) return null;
  const base = process.env.ASAAS_BASE_URL || 'https://api.asaas.com/v3';
  return { chave, base };
}

export const asaasConfigurado = () => config() !== null;

export async function asaas<T = Record<string, unknown>>(caminho: string, init?: { metodo?: string; corpo?: unknown }): Promise<T> {
  const c = config();
  if (!c) throw new Error('ASAAS_NAO_CONFIGURADO');
  const resp = await fetch(c.base + caminho, {
    method: init?.metodo ?? (init?.corpo ? 'POST' : 'GET'),
    headers: { access_token: c.chave, 'Content-Type': 'application/json', 'User-Agent': 'margenta-recreacao' },
    body: init?.corpo ? JSON.stringify(init.corpo) : undefined,
    cache: 'no-store',
  });
  const dados = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error('ASAAS_ERRO ' + resp.status + ' ' + JSON.stringify((dados as { errors?: unknown }).errors ?? ''));
  return dados as T;
}
