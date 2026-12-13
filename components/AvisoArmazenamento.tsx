'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

export const CHAVE_AVISO_ARMAZENAMENTO = 'margenta-aviso-armazenamento';

/** Aviso discreto: o site só usa armazenamento essencial (login). Lembra a escolha neste aparelho. */
export function AvisoArmazenamento() {
  const [visivel, setVisivel] = useState(false);

  useEffect(() => {
    try {
      setVisivel(!localStorage.getItem(CHAVE_AVISO_ARMAZENAMENTO));
    } catch {
      setVisivel(false); // sem acesso ao armazenamento: não insiste
    }
  }, []);

  if (!visivel) return null;

  function fechar() {
    try { localStorage.setItem(CHAVE_AVISO_ARMAZENAMENTO, '1'); } catch { /* ignora */ }
    setVisivel(false);
  }

  return (
    <div
      role="region"
      aria-label="Aviso sobre armazenamento no aparelho"
      data-testid="aviso-armazenamento"
      className="fixed bottom-3 left-3 right-3 z-50 mx-auto max-w-md rounded-xl border border-gray-200 bg-white p-3 text-xs text-gray-700 shadow-lg sm:left-3 sm:right-auto sm:mx-0"
    >
      <p>
        Usamos apenas o armazenamento essencial do navegador para manter você conectado. Não usamos análise nem publicidade.{' '}
        <Link href="/privacidade#cookies" className="text-indigo-600 underline">Saiba mais</Link>
      </p>
      <button
        type="button"
        onClick={fechar}
        className="mt-2 rounded-lg bg-indigo-600 px-3 py-1.5 font-bold text-white hover:bg-indigo-700"
      >
        Entendi
      </button>
    </div>
  );
}
