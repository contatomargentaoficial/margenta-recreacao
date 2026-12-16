'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Briefcase, Smile, ArrowRight } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { rotaLogin } from '@/lib/auth';

/** Tela de escolha. Links antigos (/login?tipo=... e /login?empresa=...) seguem para a tela certa. */
export function EscolherLogin() {
  const router = useRouter();
  const params = useSearchParams();

  useEffect(() => {
    const tipo = params.get('tipo');
    if (params.get('empresa') || tipo === 'recreador' || tipo === 'proprietario') {
      const destino = rotaLogin(tipo === 'proprietario' && !params.get('empresa') ? 'proprietario' : 'recreador');
      const resto = new URLSearchParams(params);
      resto.delete('tipo');
      const qs = resto.toString();
      router.replace(`${destino}${qs ? `?${qs}` : ''}${window.location.hash}`);
    }
  }, [params, router]);

  const opcoes = [
    { href: rotaLogin('proprietario'), icon: Briefcase, t: 'Sou empresa', d: 'Crie eventos e escale sua equipe.' },
    { href: rotaLogin('recreador'), icon: Smile, t: 'Sou recreador', d: 'Receba convites e organize sua agenda. Grátis.' },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-600 via-indigo-800 to-indigo-950 flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <Link href="/" className="flex items-center justify-center gap-3 mb-8 text-white">
          <div className="w-11 h-11 bg-white/20 rounded-xl flex items-center justify-center font-black text-lg">M</div>
          <span className="font-bold text-xl">Margenta Recreação</span>
        </Link>
        <h1 className="text-center text-2xl font-black text-white mb-6">Como você quer entrar?</h1>
        <div className="space-y-4">
          {opcoes.map(({ href, icon: Icon, t, d }) => (
            <Link key={href} href={href} className="block">
              <Card className="p-5 flex items-center gap-4 border-none shadow-xl hover:-translate-y-0.5 transition-transform">
                <div className="w-12 h-12 rounded-xl bg-indigo-600 text-white flex items-center justify-center"><Icon className="w-6 h-6" /></div>
                <div className="flex-1">
                  <p className="font-bold text-gray-900">{t}</p>
                  <p className="text-sm text-gray-500">{d}</p>
                </div>
                <ArrowRight className="w-5 h-5 text-indigo-600" />
              </Card>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
