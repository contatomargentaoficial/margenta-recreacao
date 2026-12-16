import type { Metadata } from 'next';
import { VerOrcamento } from './VerOrcamento';

export const metadata: Metadata = {
  title: 'Seu orçamento',
  robots: { index: false, follow: false },
};

/** Página pública (sem login) do orçamento: o cliente abre pelo link e responde. */
export default async function PaginaOrcamento({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <VerOrcamento token={token} />;
}
