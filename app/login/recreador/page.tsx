import { Suspense } from 'react';
import { LoginForm } from '@/components/auth/LoginForm';
import { Carregando } from '@/components/auth/Carregando';

export const metadata = { title: 'Entrar | Recreador | Margenta Recreação' };

export default function LoginRecreadorPage() {
  return (
    <Suspense fallback={<Carregando />}>
      <LoginForm tipo="recreador" />
    </Suspense>
  );
}
