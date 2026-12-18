'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { formatDateBR } from '@/lib/utils';
import { mascararCPF } from '@/lib/documentos';
import { Modal } from './Modal';

interface Perfil {
  profissional_id: string; nome: string; tem_conta: boolean; coordenador: boolean; especialidades: string[]; apresentacao: string | null;
  disponibilidade: { dia: string; status: 'disponivel' | 'indisponivel' }[];
  festas: { evento_id: string; titulo: string; data_evento: string; talento: string | null }[];
}

/** Ficha do recreador da equipe. Sem telefone, PIX nem valores; o CPF só aparece se vier de quem pode ver (empresa dona, só de quem autorizou). */
export function PerfilEquipe({ profissionalId, nome, cpf, onClose }: { profissionalId: string; nome: string; cpf?: string; onClose: () => void }) {
  const [p, setP] = useState<Perfil | null>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    let vivo = true;
    supabase.rpc('equipe_perfil', { p_prof: profissionalId }).then(({ data, error }) => {
      if (!vivo) return;
      if (error || !data) setErro(true); else setP(data as Perfil);
    });
    return () => { vivo = false; };
  }, [profissionalId]);
  const dias = (s: 'disponivel' | 'indisponivel') => (p?.disponibilidade ?? []).filter(d => d.status === s);
  return (
    <Modal titulo={nome} onClose={onClose}>
      <div className="space-y-4 text-sm" data-testid="perfil-equipe">
        {!p && !erro && <p className="text-gray-500">Carregando…</p>}
        {erro && <p className="text-rose-700">Não foi possível carregar o perfil.</p>}
        {p && (<>
          <div>
            {p.coordenador && <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-700">coordenador</span>}
            <p className="mt-1 text-gray-700"><b>Funções:</b> {p.especialidades?.length ? p.especialidades.join(', ') : 'sem função informada'}</p>
            {cpf && <p className="text-gray-700" data-testid="perfil-cpf"><b>CPF:</b> {mascararCPF(cpf)}</p>}
            {p.apresentacao && <p className="mt-1 text-gray-600">{p.apresentacao}</p>}
            {!p.tem_conta && <p className="mt-1 text-amber-700">Ainda não entrou no app: não dá para chamar para festas.</p>}
          </div>
          <div data-testid="perfil-disponibilidade">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Disponibilidade (próximos 90 dias)</p>
            {p.disponibilidade.length === 0 ? <p className="text-gray-600">Nenhum dia marcado.</p> : (<>
              {dias('disponivel').length > 0 && <p className="text-emerald-700">Disponível: {dias('disponivel').map(d => formatDateBR(d.dia)).join(', ')}</p>}
              {dias('indisponivel').length > 0 && <p className="text-rose-700">Indisponível: {dias('indisponivel').map(d => formatDateBR(d.dia)).join(', ')}</p>}
            </>)}
          </div>
          <div data-testid="perfil-festas">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Festas em que participou ({p.festas.length})</p>
            {p.festas.length === 0 ? <p className="text-gray-600">Ainda não participou de nenhuma festa.</p> : (
              <ul className="mt-1 space-y-1">
                {p.festas.map(f => <li key={f.evento_id}><span className="font-medium text-gray-900">{f.titulo}</span> <span className="text-gray-600">· {formatDateBR(f.data_evento)}{f.talento ? ` · ${f.talento}` : ''}</span></li>)}
              </ul>
            )}
          </div>
        </>)}
      </div>
    </Modal>
  );
}
