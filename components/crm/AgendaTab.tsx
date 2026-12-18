'use client';

import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { hojeISO } from '@/lib/utils';
import { confirmado, type Cliente, type EventoEscala, type Negocio } from '@/lib/crm';

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** Agenda do mês: eventos fechados, orçamentos com data e escalas com vaga aberta. Dia sem nada = livre. */
export function AgendaTab({ clientes, negocios, eventos, abrir }: {
  clientes: Cliente[]; negocios: Negocio[]; eventos: EventoEscala[];
  /** Clique num evento ou pendência da agenda: leva ao cartão da festa (funil) ou à escala. */
  abrir?: (destino: { aba: 'funil' | 'escalas'; negocioId?: string }) => void;
}) {
  const hoje = hojeISO();
  const [[ano, mes], setMes] = useState(() => hoje.split('-').slice(0, 2).map(Number) as [number, number]);
  const nome = new Map(clientes.map(c => [c.id, c.nome]));
  const vinculados = new Set(negocios.map(n => n.evento_id).filter(Boolean));
  const ev = new Map(eventos.map(e => [e.id, e]));
  const faltam = (e?: EventoEscala) => (e && e.status !== 'cancelado' ? Math.max(e.vagas_totais - e.vagas_confirmadas, 0) : 0);

  const diasNoMes = new Date(ano, mes, 0).getDate();
  const primeiro = new Date(ano, mes - 1, 1).getDay();
  const iso = (d: number) => `${ano}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const mover = (delta: number) => { const d = new Date(ano, mes - 1 + delta, 1); setMes([d.getFullYear(), d.getMonth() + 1]); };
  const titulo = new Date(ano, mes - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

  const celulas: (number | null)[] = [...Array(primeiro).fill(null), ...Array.from({ length: diasNoMes }, (_, i) => i + 1)];
  const fechados = negocios.filter(n => confirmado(n) && n.data_evento?.startsWith(`${ano}-${String(mes).padStart(2, '0')}`)).length;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <button onClick={() => mover(-1)} aria-label="Mês anterior" className="rounded-lg p-2 text-indigo-600 hover:bg-indigo-50"><ChevronLeft className="w-5 h-5" /></button>
        <div className="text-center">
          <p className="font-bold text-gray-900 capitalize" data-testid="agenda-titulo">{titulo}</p>
          <p className="text-xs text-gray-500">{fechados} evento(s) fechado(s) neste mês</p>
        </div>
        <button onClick={() => mover(1)} aria-label="Próximo mês" className="rounded-lg p-2 text-indigo-600 hover:bg-indigo-50"><ChevronRight className="w-5 h-5" /></button>
      </div>
      <Card className="p-2">
        <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-gray-500 mb-1">{DIAS.map(d => <div key={d}>{d}</div>)}</div>
        <div className="grid grid-cols-7 gap-1">
          {celulas.map((d, i) => {
            if (!d) return <div key={i} />;
            const dia = iso(d);
            const doDia = negocios.filter(n => n.data_evento === dia && n.status !== 'perdido' && n.status !== 'contato').sort((a, b) => (a.horario ?? '').localeCompare(b.horario ?? ''));
            const soEscala = eventos.filter(e => e.data_evento === dia && e.status !== 'cancelado' && !vinculados.has(e.id));
            return (
              <div key={i} data-testid={`dia-${dia}`}
                className={`min-h-16 rounded-lg border p-1 text-left text-[11px] leading-tight ${dia === hoje ? 'border-indigo-400 bg-indigo-50' : 'border-gray-100 bg-white'}`}>
                <p className="font-semibold text-gray-700">{d}</p>
                {doDia.map(n => {
                  const f = faltam(n.evento_id ? ev.get(n.evento_id) : undefined);
                  return (
                    <button type="button" key={n.id} onClick={() => abrir?.({ aba: 'funil', negocioId: n.id })} data-testid="agenda-evento" className={`mt-0.5 block w-full cursor-pointer rounded px-1 py-0.5 text-left truncate hover:brightness-95 ${confirmado(n) ? 'bg-emerald-100 text-emerald-800' : 'border border-dashed border-gray-300 text-gray-600'}`}
                      title={`${nome.get(n.cliente_id)}: ${n.titulo}${n.horario ? ` às ${n.horario.slice(0, 5)}` : ''}`}>
                      {n.horario && <span className="font-semibold">{n.horario.slice(0, 5)} </span>}{nome.get(n.cliente_id)}{f > 0 && <span className="text-amber-700"> · faltam {f}</span>}
                    </button>
                  );
                })}
                {soEscala.map(e => faltam(e) > 0 && (
                  <button type="button" key={e.id} onClick={() => abrir?.({ aba: 'escalas' })} data-testid="agenda-pendencia" className="mt-0.5 block w-full cursor-pointer rounded bg-amber-100 px-1 py-0.5 text-left truncate text-amber-800 hover:brightness-95" title={e.titulo}>faltam {faltam(e)}: {e.titulo}</button>
                ))}
              </div>
            );
          })}
        </div>
      </Card>
      <p className="text-xs text-gray-500">
        <span className="rounded bg-emerald-100 px-1 text-emerald-800">verde</span> fechado ou realizado ·{' '}
        <span className="rounded border border-dashed border-gray-300 px-1">tracejado</span> orçamento ou negociação com data ·{' '}
        <span className="rounded bg-amber-100 px-1 text-amber-800">âmbar</span> faltam recreadores na escala · dia em branco = livre
      </p>
    </div>
  );
}
