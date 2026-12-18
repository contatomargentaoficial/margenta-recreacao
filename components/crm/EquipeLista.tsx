'use client';

import { useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Card } from '@/components/ui/Card';
import { mascararCPF } from '@/lib/documentos';

interface Membro { profissional_id: string; nome: string; tem_conta: boolean; coordenador: boolean; especialidades: string[] | null; aceitou: boolean }

/** Equipe restrita da empresa (quem ela mesma cadastrou). Só a empresa dona vê; o CPF só de quem deu o aceite. */
export function EquipeLista() {
  const [membros, setMembros] = useState<Membro[] | null>(null);
  const [cpfs, setCpfs] = useState<Record<string, string>>({});

  useEffect(() => {
    let vivo = true;
    supabase.rpc('equipe_da_empresa').then(({ data, error }) => { if (vivo) setMembros(error ? [] : ((data as Membro[]) ?? [])); });
    supabase.rpc('equipe_cpfs').then(({ data }) => {
      if (vivo) setCpfs(Object.fromEntries(((data as { profissional_id: string; cpf: string }[] | null) ?? []).map(x => [x.profissional_id, x.cpf])));
    });
    return () => { vivo = false; };
  }, []);

  return (
    <Card className="p-4 space-y-3" data-testid="equipe-lista">
      <p className="flex items-center gap-2 font-semibold text-gray-900"><Users className="w-4 h-4 text-gray-500" aria-hidden />Minha equipe{membros ? ` (${membros.length})` : ''}</p>
      {membros === null && <p className="text-sm text-gray-500">Carregando…</p>}
      {membros?.length === 0 && <p className="text-sm text-gray-600" data-testid="equipe-lista-vazia">Ninguém na equipe ainda. Convide pelo botão &ldquo;Convidar minha equipe&rdquo; em Eventos.</p>}
      <ul className="divide-y divide-gray-100">
        {membros?.map(m => (
          <li key={m.profissional_id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm" data-testid="equipe-lista-membro">
            <div>
              <p className="font-medium text-gray-900">{m.nome}{m.coordenador && <span className="ml-2 rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-700">coordenador</span>}</p>
              <p className="text-xs text-gray-600">{m.especialidades?.length ? m.especialidades.join(', ') : 'sem função informada'}{cpfs[m.profissional_id] ? ` · CPF ${mascararCPF(cpfs[m.profissional_id])}` : ''}</p>
            </div>
            <span className={`text-xs font-semibold ${m.aceitou ? 'text-emerald-700' : 'text-amber-700'}`}>{!m.tem_conta ? 'ainda não entrou' : m.aceitou ? 'autorizou os dados' : 'sem autorização dos dados'}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
