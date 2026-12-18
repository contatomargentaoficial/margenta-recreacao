'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAtualizacao, useEstadoSalvo } from '@/lib/useAtualizacao';
import { supabase } from '@/lib/supabase';
import { traduzirErro } from '@/lib/api';
import { ParticipantesEvento } from '@/components/crm/ParticipantesEvento';
import { EquipeLista, TIPO_ARRASTE } from '@/components/crm/EquipeLista';
import { chamarEquipe } from '@/lib/chamarEquipe';
import { toast } from 'sonner';
import { formatDiaSemanaBR, formatTimeBR } from '@/lib/utils';

/** Uma festa com a situação da escala. Só contagens e datas: nenhum valor, cliente ou pagamento. */
export interface FestaAcomp {
  id: string; titulo: string; data_evento: string; hora_inicio: string; hora_fim: string; localizacao: string; status: string;
  vagas_totais: number; confirmados: number; pendentes: number; recusaram: number;
  faltam_talentos: string | null; ultimo_por: string | null; ultimo_em: string | null;
}

type Etapa = 'sem' | 'incompleta' | 'completa' | 'realizada';
const ETAPAS: { id: Etapa; titulo: string; dica: string; cor: string }[] = [
  { id: 'sem', titulo: 'Sem equipe', dica: 'Ninguém chamado ainda', cor: 'bg-rose-50 border-rose-200' },
  { id: 'incompleta', titulo: 'Escala incompleta', dica: 'Faltam confirmações', cor: 'bg-amber-50 border-amber-200' },
  { id: 'completa', titulo: 'Equipe completa', dica: 'Todas as vagas confirmadas', cor: 'bg-emerald-50 border-emerald-200' },
  { id: 'realizada', titulo: 'Já aconteceu', dica: 'Festas passadas', cor: 'bg-gray-50 border-gray-200' },
];

function hojeBR(): string { return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }); }

export function etapaDaFesta(f: FestaAcomp, hoje: string): Etapa {
  if (f.data_evento < hoje) return 'realizada';
  if (f.confirmados + f.pendentes === 0) return 'sem';
  if (f.vagas_totais > 0 && f.confirmados >= f.vagas_totais) return 'completa';
  return 'incompleta';
}

function dataCurta(d: string): string { const [, m, dia] = d.split('-'); return `${dia}/${m}`; }

/** Acompanhamento das escalas em quadro (colunas) ou tabela. Usado pela empresa e, só para ler, pelo coordenador. */
export function AcompanhamentoEscala({ fonte, abrir, comEquipe = false }: { fonte: 'empresa' | 'coordenador'; abrir?: (id: string) => void; /** Mostra a equipe restrita abaixo; arrastar um nome até a festa (ou "Chamar") envia o convite. */ comEquipe?: boolean }) {
  const [festas, setFestas] = useState<FestaAcomp[] | null>(null);
  const [erro, setErro] = useState('');
  const [modo, setModo] = useEstadoSalvo<'quadro' | 'tabela'>('acomp.modo', 'quadro');
  const [busca, setBusca] = useState('');
  const [vendo, setVendo] = useState<FestaAcomp | null>(null);
  const [soPendentes, setSoPendentes] = useEstadoSalvo('acomp.pendentes', false);

  const buscar = useCallback((silencioso = false) => supabase.rpc(fonte === 'empresa' ? 'acompanhamento_escala' : 'coordenador_acompanhamento').then(({ data, error }) => {
    if (error) { if (!silencioso) { setErro(traduzirErro(error, 'Não foi possível carregar o acompanhamento. Tente de novo.')); setFestas([]); } return; }
    setErro(''); setFestas((data as FestaAcomp[]) ?? []);
  }), [fonte]);
  useEffect(() => { buscar(); }, [buscar]);
  // Quem aceitou/recusou aparece em poucos segundos, sem recarregar.
  useAtualizacao(() => buscar(true));

  const hoje = hojeBR();
  const [sobre, setSobre] = useState<string | null>(null);

  const chamar = useCallback(async (prof: { id: string; nome: string }, festaId: string) => { await chamarEquipe(fonte, prof, festaId); buscar(true); }, [fonte, buscar]);
  const dropProps = (f: FestaAcomp) => !comEquipe ? {} : {
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes(TIPO_ARRASTE)) { e.preventDefault(); setSobre(f.id); } },
    onDragLeave: () => setSobre(s => (s === f.id ? null : s)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault(); setSobre(null);
      const bruto = e.dataTransfer.getData(TIPO_ARRASTE); if (!bruto) return;
      if (f.data_evento < hoje) { toast.error('Esta festa já aconteceu.'); return; }
      try { void chamar(JSON.parse(bruto) as { id: string; nome: string }, f.id); } catch { /* arraste de outra coisa */ }
    },
  };
  const lista = (festas ?? []).filter(f =>
    (!busca.trim() || `${f.titulo} ${f.localizacao}`.toLowerCase().includes(busca.trim().toLowerCase())) &&
    (!soPendentes || etapaDaFesta(f, hoje) === 'sem' || etapaDaFesta(f, hoje) === 'incompleta'));

  const cartao = (f: FestaAcomp) => (
    <div key={f.id} data-testid="acomp-festa" data-etapa={etapaDaFesta(f, hoje)}
      {...dropProps(f)}
      className={`rounded-xl bg-white border p-3 space-y-1 text-sm ${sobre === f.id ? 'border-indigo-500 ring-2 ring-indigo-200' : 'border-gray-200'}`}>
      <p className="font-semibold text-gray-900">{f.titulo}</p>
      <p className="text-xs text-gray-500">{formatDiaSemanaBR(f.data_evento)} · {dataCurta(f.data_evento)} · {formatTimeBR(f.hora_inicio)}</p>
      <p className="text-xs text-gray-700">
        <b>{f.confirmados}</b> de {f.vagas_totais} confirmados{f.pendentes > 0 && <> · {f.pendentes} sem resposta</>}{f.recusaram > 0 && <> · {f.recusaram} saíram</>}
      </p>
      {f.faltam_talentos && etapaDaFesta(f, hoje) !== 'realizada' && <p className="text-xs text-amber-700">Falta: {f.faltam_talentos}</p>}
      {f.ultimo_por && <p className="text-[11px] text-gray-400">Última mudança: {f.ultimo_por}</p>}
      {abrir && <button onClick={() => abrir(f.id)} className="text-xs font-semibold text-indigo-600">Abrir escala</button>}
      {fonte === 'empresa' && <button type="button" onClick={() => setVendo(f)} data-testid="acomp-ver-equipe" className="text-xs font-semibold text-indigo-600">{f.data_evento < hoje ? 'Ver quem participou' : 'Ver equipe da festa'}</button>}
    </div>
  );

  return (
    <section className="space-y-3" data-testid="acompanhamento">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-full bg-white border border-gray-200 p-0.5 text-xs font-semibold" role="group" aria-label="Modo de exibição">
          {(['quadro', 'tabela'] as const).map(m => (
            <button key={m} onClick={() => setModo(m)} aria-pressed={modo === m}
              className={`rounded-full px-3 py-1.5 ${modo === m ? 'bg-indigo-600 text-white' : 'text-gray-600'}`}>{m === 'quadro' ? 'Quadro' : 'Tabela'}</button>
          ))}
        </div>
        <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar festa ou local" aria-label="Buscar festa"
          className="flex-1 min-w-[10rem] rounded-lg border border-gray-200 px-3 py-2 text-sm" />
        <label className="flex items-center gap-1.5 text-xs text-gray-700">
          <input type="checkbox" checked={soPendentes} onChange={e => setSoPendentes(e.target.checked)} /> Só o que precisa de atenção
        </label>
      </div>
      {erro && <p className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700" role="alert">{erro}</p>}
      {festas === null ? <p className="text-sm text-gray-500">Carregando…</p>
        : lista.length === 0 ? <p className="text-center text-sm text-gray-500 py-8" data-testid="acomp-vazio">Nenhuma festa para mostrar.</p>
        : modo === 'quadro' ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {ETAPAS.map(et => {
              const itens = lista.filter(f => etapaDaFesta(f, hoje) === et.id);
              return (
                <div key={et.id} className={`rounded-2xl border p-3 space-y-2 ${et.cor}`} data-testid={`acomp-col-${et.id}`}>
                  <div><h3 className="text-sm font-bold text-gray-800">{et.titulo} <span className="text-gray-500 font-normal">({itens.length})</span></h3>
                    <p className="text-[11px] text-gray-500">{et.dica}</p></div>
                  {itens.map(cartao)}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
            <table className="w-full text-sm" data-testid="acomp-tabela">
              <thead className="bg-gray-50 text-left text-xs text-gray-500"><tr>
                <th className="p-2">Festa</th><th className="p-2">Data</th><th className="p-2">Situação</th><th className="p-2">Confirmados</th><th className="p-2">Sem resposta</th><th className="p-2">Falta</th><th className="p-2">Última mudança</th></tr></thead>
              <tbody>{lista.map(f => (
                <tr key={f.id} {...dropProps(f)} className={`border-t border-gray-100 ${sobre === f.id ? 'bg-indigo-50' : ''}`} data-testid="acomp-linha">
                  <td className="p-2 font-medium">{fonte === 'empresa'
                    ? <button type="button" onClick={() => setVendo(f)} data-testid="acomp-ver-equipe" className="text-left text-indigo-700 underline decoration-dotted underline-offset-2">{f.titulo}</button> : f.titulo}</td>
                  <td className="p-2 whitespace-nowrap">{dataCurta(f.data_evento)} · {formatTimeBR(f.hora_inicio)}</td>
                  <td className="p-2">{ETAPAS.find(e => e.id === etapaDaFesta(f, hoje))?.titulo}</td>
                  <td className="p-2">{f.confirmados}/{f.vagas_totais}</td>
                  <td className="p-2">{f.pendentes}</td>
                  <td className="p-2 text-amber-700">{etapaDaFesta(f, hoje) === 'realizada' ? '' : (f.faltam_talentos ?? '')}</td>
                  <td className="p-2 text-gray-500">{f.ultimo_por ?? ''}</td>
                </tr>))}</tbody>
            </table>
          </div>
        )}
      {comEquipe && <EquipeLista fonte={fonte} onChamar={chamar}
        festas={(festas ?? []).filter(f => f.data_evento >= hoje && f.status !== 'cancelado').map(f => ({ id: f.id, titulo: f.titulo, rotulo: `${dataCurta(f.data_evento)} · ${formatTimeBR(f.hora_inicio)}` }))} />}
      {vendo && <ParticipantesEvento eventoId={vendo.id} titulo={vendo.titulo} passou={vendo.data_evento < hoje} onClose={() => setVendo(null)} />}
    </section>
  );
}
