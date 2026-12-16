import { formatCurrencyBR, formatDateBR } from './utils';
import { diasEntre, type Cliente, type Lembrete, type Negocio } from './crm';
import { pixCopiaECola } from './pix';

export interface Parcela { id: string; negocio_id: string; numero: number; valor: number; vence_em: string; pago_em: string | null }
export const PARCELA_COLUNAS = 'id, negocio_id, numero, valor, vence_em, pago_em';

/** Chave Pix da empresa (cadastrada na aba Serviços e preços). */
export interface PixEmpresa { chave: string; nome: string; cidade: string }

const centavos = (n: number) => Math.round(n * 100) / 100;

/** Soma ISO + dias (sem fuso). */
export function maisDias(iso: string, dias: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + dias));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

/** Mesmo dia, N meses depois (dia 31 vira o último dia do mês). */
export function maisMeses(iso: string, meses: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const alvo = new Date(Date.UTC(y, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  return `${alvo.getUTCFullYear()}-${String(alvo.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(d, ultimo)).padStart(2, '0')}`;
}

/** Divide o saldo em N parcelas mensais; a última leva a sobra dos centavos. */
export function gerarParcelas(saldo: number, n: number, primeira: string): { valor: number; vence_em: string }[] {
  if (!(saldo > 0) || n < 1) return [];
  const base = Math.floor((saldo / n) * 100) / 100;
  return Array.from({ length: n }, (_, i) => ({
    valor: i === n - 1 ? centavos(saldo - base * (n - 1)) : base,
    vence_em: maisMeses(primeira, i),
  }));
}

export function mensagemErroParcelas(msg: string | undefined, padrao: string): string {
  const m = msg ?? '';
  if (m.includes('PARCELAS_SOMA')) return 'A soma das parcelas precisa ser igual ao saldo (valor da festa menos o sinal).';
  if (m.includes('PARCELAS_JA_PAGAS')) return 'Já há parcela paga. Desmarque os pagamentos antes de refazer as parcelas.';
  if (m.includes('PARCELAS_LISTA')) return 'Confira as parcelas: valor maior que zero e uma data em cada uma.';
  if (m.includes('PARCELAS_NEGOCIO')) return 'Não encontrei esta festa. Atualize a tela e tente de novo.';
  if (m.includes('CRM_PLANO_ATRASADO')) return 'Sua mensalidade está em atraso. O CRM fica só para leitura até o pagamento.';
  return padrao;
}

/** Pix copia e cola de um valor, ou null se a empresa ainda não cadastrou a chave. */
export function pixDeCobranca(pix: PixEmpresa | null, valor: number, negocioId: string): string | null {
  if (!pix || !(valor > 0)) return null;
  return pixCopiaECola({ chave: pix.chave, nome: pix.nome, cidade: pix.cidade, valor, txid: `MG${negocioId.replace(/-/g, '').slice(0, 12)}` });
}

/** Mensagem de cobrança (sinal ou parcela) pronta para o WhatsApp, com o Pix copia e cola se houver. */
export function mensagemCobranca(opts: { cliente: Pick<Cliente, 'nome'>; empresa: string; negocio: Pick<Negocio, 'titulo' | 'data_evento'>; rotulo: string; valor: number; vence_em?: string | null; pix: string | null }): string {
  const l = [`Olá, ${opts.cliente.nome.split(' ')[0]}! Aqui é da ${opts.empresa}.`, '',
    `Segue ${opts.rotulo} de ${opts.negocio.titulo}${opts.negocio.data_evento ? ` (${formatDateBR(opts.negocio.data_evento)})` : ''}: ${formatCurrencyBR(opts.valor)}${opts.vence_em ? `, com vencimento em ${formatDateBR(opts.vence_em)}` : ''}.`];
  if (opts.pix) l.push('', 'Pix copia e cola:', opts.pix);
  l.push('', 'Quando fizer o pagamento, me avise por aqui. Obrigado!');
  return l.join('\n');
}

/** Lembretes: parcela vencida ou que vence em até 3 dias, de festa ainda ativa. */
export function lembretesParcelas(clientes: Pick<Cliente, 'id' | 'nome'>[], negocios: Negocio[], parcelas: Parcela[], hoje: string): Lembrete[] {
  const nome = new Map(clientes.map(c => [c.id, c.nome]));
  const neg = new Map(negocios.map(n => [n.id, n]));
  const total = new Map<string, number>();
  for (const p of parcelas) total.set(p.negocio_id, (total.get(p.negocio_id) ?? 0) + 1);
  const out: Lembrete[] = [];
  for (const p of parcelas) {
    const n = neg.get(p.negocio_id);
    if (!n || p.pago_em || n.status === 'perdido' || !nome.has(n.cliente_id)) continue;
    const dias = diasEntre(hoje, p.vence_em);
    if (dias > 3) continue;
    out.push({
      chave: `parcela-${p.id}`, tipo: 'parcela', clienteId: n.cliente_id, negocioId: n.id, urgencia: dias - 600,
      texto: `Cobrar a parcela ${p.numero}/${total.get(p.negocio_id)} de ${formatCurrencyBR(p.valor)} de ${nome.get(n.cliente_id)} (${n.titulo}): ${dias < 0 ? `venceu em ${formatDateBR(p.vence_em)}` : dias === 0 ? 'vence hoje' : `vence em ${formatDateBR(p.vence_em)}`}.`,
    });
  }
  return out;
}
