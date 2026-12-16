import type { Metadata } from 'next';
import { FormPedido } from './FormPedido';

export const metadata: Metadata = {
  title: 'Peça seu orçamento',
  description: 'Conte sobre a sua festa e receba o orçamento da empresa de recreação pelo WhatsApp.',
  robots: { index: false, follow: false },
};

/** Página pública (sem login) de pedido de orçamento de uma empresa. */
export default async function PaginaPedido({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <FormPedido slug={slug} />;
}
