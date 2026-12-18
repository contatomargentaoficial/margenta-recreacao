import type { Metadata } from 'next';
import { FormularioPublico } from './FormularioPublico';

export const metadata: Metadata = {
  title: 'Formulário da festa',
  robots: { index: false, follow: false },
};

/** Página pública (sem login) dos formulários por link: dados da festa, pós-festa e feedback do coordenador. */
export default async function PaginaFormulario({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <FormularioPublico token={token} />;
}
