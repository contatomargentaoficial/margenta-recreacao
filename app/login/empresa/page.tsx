import { Suspense } from 'react';
import { LoginForm } from '@/components/auth/LoginForm';
import { Carregando } from '@/components/auth/Carregando';

export const metadata = { title: 'Entrar | Empresa | Margenta Recreação' };

export default function LoginEmpresaPage() {
  return (
    <Suspense fallback={<Carregando />}>
      <LoginForm tipo="proprietario" />
    </Suspense>
  );
}
