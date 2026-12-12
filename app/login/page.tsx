import { Suspense } from 'react';
import { EscolherLogin } from './EscolherLogin';
import { Carregando } from '@/components/auth/Carregando';

export const metadata = { title: 'Entrar | Margenta Recreação' };

export default function LoginPage() {
  return (
    <Suspense fallback={<Carregando />}>
      <EscolherLogin />
    </Suspense>
  );
}
