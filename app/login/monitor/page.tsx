import { Suspense } from 'react';
import { LoginForm } from '@/components/auth/LoginForm';
import { Carregando } from '@/components/auth/Carregando';

export const metadata = { title: 'Entrar | Coordenador de evento | Margenta Recreação' };

export default function LoginMonitorPage() {
  return (
    <Suspense fallback={<Carregando />}>
      <LoginForm tipo="monitor" />
    </Suspense>
  );
}
