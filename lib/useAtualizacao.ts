'use client';

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { criarAtualizador, gravarSalvo, lerSalvo, INTERVALO_PADRAO } from '@/lib/atualizar';

/** Refaz `buscar` a cada `intervalo` ms com a tela visível e ao voltar para a aba. Use uma busca silenciosa (sem "Carregando…"). */
export function useAtualizacao(buscar: () => void | PromiseLike<unknown>, intervalo = INTERVALO_PADRAO, ativo = true) {
  const ref = useRef(buscar);
  useEffect(() => { ref.current = buscar; });
  useEffect(() => {
    if (!ativo) return;
    return criarAtualizador(() => ref.current(), {
      visivel: () => document.visibilityState === 'visible',
      aoVoltar: cb => {
        const f = () => { if (document.visibilityState === 'visible') cb(); };
        document.addEventListener('visibilitychange', f);
        window.addEventListener('focus', f);
        return () => { document.removeEventListener('visibilitychange', f); window.removeEventListener('focus', f); };
      },
      setIntervalo: (cb, ms) => window.setInterval(cb, ms),
      limparIntervalo: id => window.clearInterval(id as number),
    }, intervalo);
  }, [intervalo, ativo]);
}

/** useState que lembra o valor na sessão da aba: o F5 continua onde estava (aba, visão, filtros). */
export function useEstadoSalvo<T>(chave: string, padrao: T): [T, Dispatch<SetStateAction<T>>] {
  const [v, setV] = useState<T>(() => lerSalvo(chave, padrao));
  useEffect(() => { gravarSalvo(chave, v); }, [chave, v]);
  return [v, setV];
}
