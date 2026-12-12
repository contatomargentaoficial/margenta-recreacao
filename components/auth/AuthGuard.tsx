'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { User } from '@supabase/supabase-js';
import { Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { buscarPerfil, rotaDoTipo, rotaLogin, type Perfil, type TipoUsuario } from '@/lib/auth';

interface Sessao {
  user: User;
  perfil: Perfil;
}

const SessaoContext = createContext<Sessao | null>(null);

export function useSessao(): Sessao {
  const s = useContext(SessaoContext);
  if (!s) throw new Error('useSessao precisa estar dentro de <AuthGuard>');
  return s;
}

/** Só mostra a página para usuários logados do tipo certo; senão manda para /login. */
export function AuthGuard({ tipo, children }: { tipo: TipoUsuario; children: ReactNode }) {
  const router = useRouter();
  const [sessao, setSessao] = useState<Sessao | null>(null);

  useEffect(() => {
    let ativo = true;

    async function verificar(user: User | null) {
      if (!user) {
        router.replace(rotaLogin(tipo));
        return;
      }
      const perfil = await buscarPerfil(user);
      if (!ativo) return;
      if (!perfil) {
        router.replace(rotaLogin(tipo));
        return;
      }
      if (perfil.tipo !== tipo) {
        router.replace(rotaDoTipo(perfil.tipo));
        return;
      }
      setSessao({ user, perfil });
    }

    supabase.auth.getUser().then(({ data }) => verificar(data.user));

    const { data: sub } = supabase.auth.onAuthStateChange((evento, session) => {
      if (evento === 'SIGNED_OUT' || !session) router.replace(rotaLogin(tipo));
    });

    return () => {
      ativo = false;
      sub.subscription.unsubscribe();
    };
  }, [router, tipo]);

  if (!sessao) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
      </div>
    );
  }

  return <SessaoContext.Provider value={sessao}>{children}</SessaoContext.Provider>;
}
