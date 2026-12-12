
/**
 * Cliente mínimo da API v3 do Asaas.
 * Sandbox:   ASAAS_BASE_URL=https://api-sandbox.asaas.com/v3
 * Produção:  ASAAS_BASE_URL=https://api.asaas.com/v3  (só quando houver CNPJ e conta PJ)
 * A chave de sandbox só funciona com a URL de sandbox, e vice-versa.
 */
const BASE_URL = process.env.ASAAS_BASE_URL || 'https://api-sandbox.asaas.com/v3';

export const PLANO_VALOR = 150;
export const PLANO_DESCRICAO = 'Margenta Recreação - plano mensal da empresa';

export class AsaasError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function asaas<T>(path: string, init: RequestInit = {}): Promise<T> {
  const apiKey = process.env.ASAAS_API_KEY;
  if (!apiKey) throw new AsaasError('ASAAS_API_KEY não configurada.', 500);
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'margenta-recreacao',
      access_token: apiKey,
      ...init.headers,
    },
    cache: 'no-store',
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.errors?.[0]?.description || `Erro ${res.status} no Asaas`;
    throw new AsaasError(msg, res.status);
  }
  return body as T;
}

interface AsaasCustomer { id: string }
interface AsaasSubscription { id: string; nextDueDate: string }
interface AsaasPayment { id: string; status: string; dueDate: string; invoiceUrl: string }

export function criarCliente(dados: { nome: string; email: string; cpfCnpj: string; empresaId: string }) {
  return asaas<AsaasCustomer>('/customers', {
    method: 'POST',
    body: JSON.stringify({
      name: dados.nome,
      email: dados.email,
      cpfCnpj: dados.cpfCnpj,
      externalReference: dados.empresaId,
      notificationDisabled: false,
    }),
  });
}

/** Assinatura mensal; billingType UNDEFINED deixa a empresa escolher PIX, boleto ou cartão na fatura. */
export function criarAssinatura(customerId: string, empresaId: string) {
  const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }); // AAAA-MM-DD
  return asaas<AsaasSubscription>('/subscriptions', {
    method: 'POST',
    body: JSON.stringify({
      customer: customerId,
      billingType: 'UNDEFINED',
      value: PLANO_VALOR,
      nextDueDate: hoje,
      cycle: 'MONTHLY',
      description: PLANO_DESCRICAO,
      externalReference: empresaId,
    }),
  });
}

/** Fatura em aberto mais antiga da assinatura (a que a empresa precisa pagar agora). */
export async function faturaEmAberto(subscriptionId: string): Promise<AsaasPayment | null> {
  const { data } = await asaas<{ data: AsaasPayment[] }>(`/subscriptions/${subscriptionId}/payments`);
  const abertas = (data ?? [])
    .filter(p => p.status === 'PENDING' || p.status === 'OVERDUE')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return abertas[0] ?? null;
}
