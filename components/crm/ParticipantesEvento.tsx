'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { agruparParticipantes, type LinhaEscala } from '@/lib/participantes';
import { Modal } from './Modal';

/** Quem está (ou esteve) na escala de uma festa. Só nomes e funções: sem telefone, PIX ou valores. */
export function ParticipantesEvento({ eventoId, titulo, passou, onClose }: { eventoId: string; titulo: string; passou: boolean; onClose: () => void }) {
  const [linhas, setLinhas] = useState<LinhaEscala[] | null>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    let vivo = true;
    supabase.rpc('escala_do_evento', { p_evento: eventoId }).then(({ data, error }) => {
      if (!vivo) return;
      if (error) setErro(true); else setLinhas((data as LinhaEscala[]) ?? []);
    });
    return () => { vivo = false; };
  }, [eventoId]);
  const g = agruparParticipantes(linhas ?? []);
  const secao = (rotulo: string, lista: LinhaEscala[], teste: string) => lista.length > 0 && (
    <div data-testid={teste}>
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{rotulo} ({lista.length})</p>
      <ul className="mt-1 space-y-1 text-sm">
        {lista.map(l => <li key={l.convite_id} data-testid="participante"><span className="font-medium text-gray-900">{l.nome}</span>{l.especialidades?.length ? <span className="text-gray-600"> · {l.especialidades.join(', ')}</span> : null}{l.da_minha_equipe && <span className="text-xs text-indigo-700"> · minha equipe</span>}</li>)}
      </ul>
    </div>
  );
  return (
    <Modal titulo={`${passou ? 'Quem participou' : 'Equipe'}: ${titulo}`} onClose={onClose}>
      <div className="space-y-4" data-testid="participantes">
        {linhas === null && !erro && <p className="text-sm text-gray-500">Carregando…</p>}
        {erro && <p className="text-sm text-rose-700">Não foi possível carregar a equipe desta festa.</p>}
        {linhas !== null && linhas.length === 0 && <p className="text-sm text-gray-600" data-testid="participantes-vazio">Ninguém foi escalado para esta festa.</p>}
        {secao(passou ? 'Participaram' : 'Confirmados', g.confirmados, 'participantes-confirmados')}
        {secao('Sem resposta', g.pendentes, 'participantes-pendentes')}
        {secao('Saíram ou recusaram', g.sairam, 'participantes-sairam')}
      </div>
    </Modal>
  );
}
