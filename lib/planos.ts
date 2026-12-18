/** Preço da mensalidade no cartão (inclui a taxa do Asaas). O PIX segue o valor da assinatura (R$ 150). */
export const VALOR_CARTAO = 155;

/** Evento que pede o popup de venda da mensalidade (plano grátis que tentou criar mais um evento). */
export const EVENTO_VENDA_PLANO = 'margenta:venda-plano';
export function pedirVendaPlano() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENTO_VENDA_PLANO));
}
