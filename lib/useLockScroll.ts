'use client';

import { useEffect } from 'react';

/** Trava o scroll da página enquanto um modal está aberto (classe .lock-scroll do globals.css). */
export function useLockScroll(travado: boolean) {
  useEffect(() => {
    if (!travado) return;
    document.body.classList.add('lock-scroll');
    document.documentElement.classList.add('lock-scroll');
    return () => {
      document.body.classList.remove('lock-scroll');
      document.documentElement.classList.remove('lock-scroll');
    };
  }, [travado]);
}
