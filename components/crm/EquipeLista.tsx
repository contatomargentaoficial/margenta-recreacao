'use client';

import { useEffect, useState } from 'react';
import { GripVertical, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Card } from '@/components/ui/Card';
import { mascararCPF } from '@/lib/documentos';
import { PerfilEquipe } from './PerfilEquipe';
import { Modal } from './Modal';

export const TIPO_ARRASTE = 'application/x-margenta-equipe';
interface Membro { profissional_id: string; nome: string; tem_conta: boolean; coordenador: boolean; especialidades: string[] | null; aceitou?: boolean }
export interface FestaChamar { id: string; titulo: string; rotulo: string }

/**
 * Equipe restrita. Clicar abre o perfil; arrastar para uma festa (ou "Chamar") envia o convite.
 * Empresa: vê o aceite dos dados e o CPF de quem autorizou. Coordenador: só nome e funções, nunca CPF.
 */
export function EquipeLista({ fonte = 'empresa', festas, onChamar }: { fonte?: 'empresa' | 'coordenador'; festas?: FestaChamar[]; onChamar?: (prof: { id: string; nome: string }, festaId: string) => void }) {
  const [membros, setMembros] = useState<Membro[] | null>(null);
  const [cpfs, setCpfs] = useState<Record<string, string>>({});
  const [vendo, setVendo] = useState<Membro | null>(null);
  const [chamando, setChamando] = useState<Membro | null>(null);
  const empresa = fonte === 'empresa';

  useEffect(() => {
    let vivo = true;
    supabase.rpc(empresa ? 'equipe_da_empresa' : 'coordenador_equipe').then(({ data, error }) => { if (vivo) setMembros(error ? [] : ((data as Membro[]) ?? [])); });
    if (empresa) supabase.rpc('equipe_cpfs').then(({ data }) => {
      if (vivo) setCpfs(Object.fromEntries(((data as { profissional_id: string; cpf: string }[] | null) ?? []).map(x => [x.profissional_id, x.cpf])));
    });
    return () => { vivo = false; };
  }, [empresa]);

  const podeChamar = !!onChamar;
  return (
    <Card className="p-4 space-y-3" data-testid="equipe-lista">
      <p className="flex items-center gap-2 font-semibold text-gray-900"><Users className="w-4 h-4 text-gray-500" aria-hidden />Minha equipe{membros ? ` (${membros.length})` : ''}</p>
      {podeChamar && <p className="text-xs text-gray-500">Clique para ver o perfil. Arraste um nome até a festa para convidar, ou use &ldquo;Chamar&rdquo;.</p>}
      {membros === null && <p className="text-sm text-gray-500">Carregando…</p>}
      {membros?.length === 0 && <p className="text-sm text-gray-600" data-testid="equipe-lista-vazia">{empresa ? 'Ninguém na equipe ainda. Convide pelo botão “Convidar minha equipe” em Eventos.' : 'A empresa ainda não cadastrou equipe.'}</p>}
      <ul className="divide-y divide-gray-100">
        {membros?.map(m => {
          const arrastavel = podeChamar && m.tem_conta;
          return (
            <li key={m.profissional_id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm" data-testid="equipe-lista-membro"
              draggable={arrastavel}
              onDragStart={e => { e.dataTransfer.setData(TIPO_ARRASTE, JSON.stringify({ id: m.profissional_id, nome: m.nome })); e.dataTransfer.effectAllowed = 'copy'; }}>
              <div className="flex items-start gap-2">
                {arrastavel && <GripVertical className="mt-0.5 w-4 h-4 text-gray-400 cursor-grab" aria-hidden />}
                <button type="button" onClick={() => setVendo(m)} data-testid="equipe-perfil-abrir" className="text-left">
                  <span className="block font-medium text-gray-900">{m.nome}{m.coordenador && <span className="ml-2 rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-700">coordenador</span>}</span>
                  <span className="block text-xs text-gray-600">{m.especialidades?.length ? m.especialidades.join(', ') : 'sem função informada'}{cpfs[m.profissional_id] ? ` · CPF ${mascararCPF(cpfs[m.profissional_id])}` : ''}</span>
                </button>
              </div>
              <div className="flex items-center gap-3">
                {empresa && <span className={`text-xs font-semibold ${m.aceitou ? 'text-emerald-700' : 'text-amber-700'}`}>{!m.tem_conta ? 'ainda não entrou' : m.aceitou ? 'autorizou os dados' : 'sem autorização dos dados'}</span>}
                {!empresa && !m.tem_conta && <span className="text-xs font-semibold text-amber-700">ainda não entrou</span>}
                {arrastavel && <button type="button" onClick={() => setChamando(m)} data-testid="equipe-chamar" className="rounded-lg border border-indigo-200 px-2 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50">Chamar</button>}
              </div>
            </li>
          );
        })}
      </ul>
      {vendo && <PerfilEquipe profissionalId={vendo.profissional_id} nome={vendo.nome} cpf={cpfs[vendo.profissional_id]} onClose={() => setVendo(null)} />}
      {chamando && onChamar && (
        <ModalChamar nome={chamando.nome} festas={festas ?? []} onEscolher={id => { onChamar({ id: chamando.profissional_id, nome: chamando.nome }, id); setChamando(null); }} onClose={() => setChamando(null)} />
      )}
    </Card>
  );
}

function ModalChamar({ nome, festas, onEscolher, onClose }: { nome: string; festas: FestaChamar[]; onEscolher: (id: string) => void; onClose: () => void }) {
  return (
    <Modal titulo={`Chamar ${nome}`} onClose={onClose}>
      <div className="space-y-2" data-testid="chamar-festas">
        {festas.length === 0 && <p className="text-sm text-gray-600">Não há festa futura para chamar.</p>}
        {festas.map(f => (
          <button key={f.id} type="button" onClick={() => onEscolher(f.id)} data-testid="chamar-festa"
            className="w-full rounded-xl border border-gray-200 p-3 text-left text-sm hover:bg-indigo-50">
            <span className="block font-semibold text-gray-900">{f.titulo}</span><span className="block text-xs text-gray-500">{f.rotulo}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}
