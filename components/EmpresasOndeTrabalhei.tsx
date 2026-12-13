'use client';

import { useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatDiaSemanaBR } from '@/lib/utils';

interface Linha { empresa_id: string; empresa_nome: string; eventos: number; ultimo_evento: string | null; na_equipe: boolean }

/** Aba do recreador: empresas em que já confirmou eventos. Não mostra nada que a empresa anota sobre ele. */
export function EmpresasOndeTrabalhei() {
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  useEffect(() => {
    let vivo = true;
    supabase.rpc('empresas_onde_trabalhei').then(({ data }) => { if (vivo) setLinhas((data as Linha[]) ?? []); });
    return () => { vivo = false; };
  }, []);
  if (!linhas) return null;
  if (linhas.length === 0) return <p className="text-center text-sm text-gray-500 py-10">Quando você confirmar eventos, as empresas em que trabalhou aparecem aqui.</p>;
  return (
    <ul className="space-y-3">
      {linhas.map(l => (
        <li key={l.empresa_id} className="rounded-xl bg-white border border-gray-200 p-4 flex items-center gap-3" data-testid="empresa-trabalhei">
          <Building2 className="w-6 h-6 text-indigo-500 shrink-0" />
          <div className="min-w-0">
            <p className="font-semibold text-gray-900 truncate">{l.empresa_nome}</p>
            <p className="text-xs text-gray-600">
              {l.eventos} evento{l.eventos > 1 ? 's' : ''}{l.ultimo_evento && <> · último: {formatDiaSemanaBR(l.ultimo_evento)}</>}
              {l.na_equipe && <> · você está na equipe</>}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
