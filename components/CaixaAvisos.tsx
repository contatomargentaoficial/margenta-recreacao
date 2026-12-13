'use client';

import { useCallback, useEffect, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface Aviso { id: string; tipo: string; evento_id: string; titulo: string; texto: string; criado_em: string; lido: boolean }

const COR: Record<string, string> = {
  desistencia: 'bg-amber-50 border-amber-200 text-amber-900',
  recusado_pela_empresa: 'bg-rose-50 border-rose-200 text-rose-800',
  vaga_aberta: 'bg-emerald-50 border-emerald-200 text-emerald-900',
};

/**
 * Avisos dentro do app: desistência (empresa), recusa pela empresa e vaga que abriu (recreador).
 * Vêm do banco (meus_avisos); "Entendi" marca como lido. Só mostra os não lidos.
 */
export function CaixaAvisos({ aoMudar }: { aoMudar?: () => void }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);

  const carregar = useCallback(async () => {
    const { data } = await supabase.rpc('meus_avisos');
    setAvisos(((data as Aviso[]) ?? []).filter(a => !a.lido));
  }, []);

  useEffect(() => {
    let vivo = true;
    supabase.rpc('meus_avisos').then(({ data }) => { if (vivo) setAvisos(((data as Aviso[]) ?? []).filter(a => !a.lido)); });
    const aoVoltar = () => { if (document.visibilityState === 'visible') carregar(); };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => { vivo = false; document.removeEventListener('visibilitychange', aoVoltar); };
  }, [carregar]);

  const entendi = async (id: string) => {
    setAvisos(a => a.filter(x => x.id !== id));
    await supabase.rpc('marcar_avisos_lidos', { p_ids: [id] });
    aoMudar?.();
  };

  if (avisos.length === 0) return null;
  return (
    <section aria-label="Avisos" className="space-y-2">
      {avisos.map(a => (
        <div key={a.id} role="status" className={`flex items-start gap-3 rounded-xl border p-3 text-sm ${COR[a.tipo] ?? COR.desistencia}`}>
          <Bell className="w-5 h-5 shrink-0 mt-0.5" />
          <p className="flex-1">{a.texto}</p>
          <button onClick={() => entendi(a.id)} aria-label="Entendi, fechar aviso" className="shrink-0 font-semibold underline-offset-2 hover:underline">
            <span className="sr-only">Entendi</span><X className="w-4 h-4" aria-hidden />
          </button>
        </div>
      ))}
    </section>
  );
}
