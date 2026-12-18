'use client';

import { useCallback, useEffect, useState } from 'react';
import { ClipboardList } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { supabase } from '@/lib/supabase';
import { traduzirErro } from '@/lib/api';
import { mascararCPF } from '@/lib/documentos';

interface Membro { profissional_id: string; nome: string; tem_conta: boolean; coordenador: boolean; especialidades: string[]; aceitou: boolean }

/** O coordenador é um recreador da equipe com a marca "coordenador": a empresa liga e desliga aqui, para quantos quiser. */
export function CoordenadoresCadastro() {
  const [equipe, setEquipe] = useState<Membro[] | null>(null);
  const [cpfs, setCpfs] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const { data } = await supabase.rpc('equipe_da_empresa');
    setEquipe((data as Membro[]) ?? []);
    const { data: c } = await supabase.rpc('equipe_cpfs');
    setCpfs(Object.fromEntries(((c as { profissional_id: string; cpf: string }[] | null) ?? []).map(x => [x.profissional_id, x.cpf])));
  }, []);
  useEffect(() => {
    let vivo = true;
    supabase.rpc('equipe_da_empresa').then(({ data }) => { if (vivo) setEquipe((data as Membro[]) ?? []); });
    supabase.rpc('equipe_cpfs').then(({ data }) => {
      if (vivo) setCpfs(Object.fromEntries(((data as { profissional_id: string; cpf: string }[] | null) ?? []).map(x => [x.profissional_id, x.cpf])));
    });
    return () => { vivo = false; };
  }, []);

  const alternar = async (m: Membro) => {
    setOcupado(m.profissional_id);
    const { error } = await supabase.rpc('equipe_definir_coordenador', { p_prof: m.profissional_id, p_coordenador: !m.coordenador });
    setOcupado(null);
    if (error) { toast.error(traduzirErro(error)); return; }
    toast.success(m.coordenador ? `${m.nome} deixou de ser coordenador.` : `${m.nome} agora é coordenador de evento.`);
    carregar();
  };

  return (
    <section className="space-y-3 border-t border-gray-100 pt-4" data-testid="coordenadores-cadastro">
      <h3 className="flex items-center gap-2 text-sm font-bold text-gray-900"><ClipboardList className="w-4 h-4" /> Coordenadores de evento</h3>
      <p className="text-xs text-gray-600">O coordenador é alguém da sua equipe com a marca de coordenador. Ele vê todas as festas e escala a equipe (interna e de fora), mas só enxerga o cachê da vaga: nada de clientes, pagamentos ou custos. Tudo o que ele faz fica registrado com o nome dele. Ele abre o painel de coordenador pelo próprio app de recreador.</p>
      {equipe === null ? <p className="text-xs text-gray-500">Carregando…</p>
        : equipe.length === 0 ? <p className="text-xs text-gray-500">Sua equipe ainda está vazia. Cadastre alguém acima e mande o link para a pessoa criar o acesso.</p>
        : (
          <ul className="space-y-2" aria-label="Equipe e coordenadores">
            {equipe.map(m => (
              <li key={m.profissional_id} className="flex items-center justify-between gap-2 rounded-xl border border-gray-100 p-3 text-sm" data-testid="equipe-membro-linha">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-gray-900">{m.nome}</p>
                  {m.coordenador && <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-xs font-semibold">Coordenador</span>}
                  {!m.tem_conta && <p className="text-xs text-amber-700 mt-1">Ainda sem conta no app</p>}
                  <p className="text-xs text-gray-500 mt-1" data-testid="equipe-cpf">
                    {m.aceitou && cpfs[m.profissional_id] ? `CPF ${mascararCPF(cpfs[m.profissional_id])} (autorizado por ele; só você vê)` : 'CPF: ainda sem autorização'}
                  </p>
                </div>
                <Button variant="secondary" size="sm" isLoading={ocupado === m.profissional_id} disabled={!m.tem_conta && !m.coordenador} onClick={() => alternar(m)}
                  aria-label={`${m.coordenador ? 'Tirar a marca de coordenador de' : 'Marcar como coordenador:'} ${m.nome}`}>{m.coordenador ? 'Tirar marca' : 'Marcar coordenador'}</Button>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}
