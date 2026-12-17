'use client';

import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { formatDiaSemanaBR, hojeISO } from '@/lib/utils';

export type StatusDia = 'disponivel' | 'indisponivel';
export type DiasMarcados = Record<string, StatusDia>;
/** Uma festa em que o recreador está confirmado (só o que o calendário precisa). */
export interface FestaDoDia { evento_id: string; titulo: string; data_evento: string }

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SEMANA = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const iso = (a: number, m: number, d: number) => `${a}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** Calendário do recreador: festas confirmadas + dias que ele marca como disponível ou indisponível. */
export function MinhaDisponibilidade({ dias, aoMudar, profissionalId, festas }: {
  dias: DiasMarcados; aoMudar: (d: DiasMarcados) => void; profissionalId: string; festas: FestaDoDia[];
}) {
  const hoje = hojeISO();
  const [ano0, mes0] = hoje.split('-').map(Number);
  const [vista, setVista] = useState({ a: ano0, m: mes0 - 1 });
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const primeiro = new Date(vista.a, vista.m, 1).getDay();
  const total = new Date(vista.a, vista.m + 1, 0).getDate();
  const celulas: (number | null)[] = [...Array(primeiro).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)];
  const mover = (delta: number) => {
    const d = new Date(vista.a, vista.m + delta, 1);
    setVista({ a: d.getFullYear(), m: d.getMonth() });
    setSelecionado(null);
  };

  const marcar = async (dia: string, status: StatusDia | null) => {
    setSalvando(true);
    const { error } = status
      ? await supabase.from('disponibilidade_recreador').upsert({ profissional_id: profissionalId, dia, status, atualizado_em: new Date().toISOString() })
      : await supabase.from('disponibilidade_recreador').delete().eq('profissional_id', profissionalId).eq('dia', dia);
    setSalvando(false);
    if (error) { toast.error('Não foi possível salvar. Tente de novo.'); return; }
    const novo = { ...dias };
    if (status) novo[dia] = status; else delete novo[dia];
    aoMudar(novo);
  };

  const festasDoDia = (dia: string) => festas.filter(f => f.data_evento === dia);
  const sel = selecionado;
  const passado = sel !== null && sel < hoje;

  return (
    <section className="rounded-xl bg-white border border-gray-200 p-3 space-y-3" data-testid="minha-disponibilidade" aria-label="Minha disponibilidade">
      <div className="flex items-center justify-between">
        <button type="button" onClick={() => mover(-1)} aria-label="Mês anterior" className="rounded-lg p-2 text-indigo-600 hover:bg-indigo-50"><ChevronLeft className="w-5 h-5" /></button>
        <h2 className="text-sm font-bold text-gray-900 capitalize">{MESES[vista.m]} de {vista.a}</h2>
        <button type="button" onClick={() => mover(1)} aria-label="Próximo mês" className="rounded-lg p-2 text-indigo-600 hover:bg-indigo-50"><ChevronRight className="w-5 h-5" /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-gray-400">{SEMANA.map((s, i) => <span key={i}>{s}</span>)}</div>
      <div className="grid grid-cols-7 gap-1">
        {celulas.map((d, i) => {
          if (d === null) return <span key={`v${i}`} />;
          const dia = iso(vista.a, vista.m, d);
          const st = dias[dia];
          const tem = festasDoDia(dia).length > 0;
          const cor = tem ? 'bg-emerald-600 text-white'
            : st === 'indisponivel' ? 'bg-rose-100 text-rose-800'
            : st === 'disponivel' ? 'bg-sky-100 text-sky-800' : 'bg-gray-50 text-gray-700';
          return (
            <button key={dia} type="button" onClick={() => setSelecionado(dia === sel ? null : dia)}
              aria-label={`${dia}${tem ? ', tem festa' : st === 'indisponivel' ? ', indisponível' : st === 'disponivel' ? ', disponível' : ''}`}
              data-testid={`dia-${dia}`} data-estado={tem ? 'festa' : st ?? 'livre'}
              className={`h-10 rounded-lg text-sm font-medium ${cor} ${dia === hoje ? 'ring-2 ring-indigo-400' : ''} ${dia === sel ? 'outline outline-2 outline-indigo-600' : ''} ${dia < hoje ? 'opacity-60' : ''}`}>
              {d}
            </button>
          );
        })}
      </div>
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-gray-500">
        <span><span className="inline-block w-2.5 h-2.5 rounded-sm bg-emerald-600 mr-1" />festa confirmada</span>
        <span><span className="inline-block w-2.5 h-2.5 rounded-sm bg-sky-200 mr-1" />disponível</span>
        <span><span className="inline-block w-2.5 h-2.5 rounded-sm bg-rose-200 mr-1" />indisponível</span>
      </p>

      {sel && (
        <div className="rounded-lg border border-gray-100 p-3 space-y-2" data-testid="dia-painel">
          <p className="text-sm font-bold text-gray-900 capitalize">{formatDiaSemanaBR(sel)}</p>
          {festasDoDia(sel).map(f => <p key={f.evento_id} className="text-sm text-emerald-700">Festa: {f.titulo}</p>)}
          {passado ? <p className="text-xs text-gray-500">Dia que já passou.</p> : (
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={salvando} onClick={() => marcar(sel, 'disponivel')}
                className={`rounded-lg px-3 py-2 text-xs font-semibold ${dias[sel] === 'disponivel' ? 'bg-sky-600 text-white' : 'bg-sky-50 text-sky-800'}`}>Estou disponível</button>
              <button type="button" disabled={salvando} onClick={() => marcar(sel, 'indisponivel')}
                className={`rounded-lg px-3 py-2 text-xs font-semibold ${dias[sel] === 'indisponivel' ? 'bg-rose-600 text-white' : 'bg-rose-50 text-rose-800'}`}>Não posso</button>
              {dias[sel] && <button type="button" disabled={salvando} onClick={() => marcar(sel, null)} className="rounded-lg px-3 py-2 text-xs font-semibold text-gray-600 bg-gray-100">Limpar</button>}
            </div>
          )}
        </div>
      )}
      <p className="text-xs text-gray-500">Toque num dia para avisar as empresas da sua equipe. É só um aviso: você continua podendo receber e aceitar convites.</p>
    </section>
  );
}
