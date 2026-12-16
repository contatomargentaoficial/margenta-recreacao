'use client';

import { Bell, Cake, Clock, PhoneCall, Users, Wallet } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import type { Lembrete } from '@/lib/crm';

const ESTILO: Record<Lembrete['tipo'], string> = {
  pedido: 'bg-pink-50 border-pink-200 text-pink-900', orcamento: 'bg-cyan-50 border-cyan-200 text-cyan-900', parcela: 'bg-rose-50 border-rose-200 text-rose-900', festa: 'bg-violet-50 border-violet-200 text-violet-900', sinal: 'bg-amber-50 border-amber-200 text-amber-900', saldo: 'bg-rose-50 border-rose-200 text-rose-900',
  followup: 'bg-rose-50 border-rose-200 text-rose-900', parado: 'bg-gray-50 border-gray-200 text-gray-800',
  recontratar: 'bg-emerald-50 border-emerald-200 text-emerald-900', cache: 'bg-indigo-50 border-indigo-200 text-indigo-900', escala: 'bg-amber-50 border-amber-200 text-amber-900',
};

export function LembretesTab({ lembretes, abrirCliente, abrirEquipe }: { lembretes: Lembrete[]; abrirCliente: (id: string) => void; abrirEquipe: () => void }) {
  if (lembretes.length === 0) {
    return <Card className="p-6 text-center text-gray-600"><Bell className="w-6 h-6 mx-auto mb-2 text-gray-400" aria-hidden /><p>Nada pendente por aqui. Avisamos de sinal sem pagar, saldo a receber, cachê de recreador a pagar, follow-up combinado, orçamento parado e aniversário de festa chegando.</p></Card>;
  }
  return (
    <>
    <p className="mb-2 text-xs text-gray-500">Os lembretes saem da lista 24 horas depois de vistos.</p>
    <ul className="grid gap-2 lg:grid-cols-2 items-start">
      {lembretes.map(l => (
        <li key={l.chave}>
          <button onClick={() => (l.tipo === 'cache' ? abrirEquipe() : abrirCliente(l.clienteId))} data-testid="lembrete"
            className={`w-full flex items-start gap-3 rounded-xl border p-3 text-left text-sm ${ESTILO[l.tipo]}`}>
            {l.tipo === 'pedido' ? <PhoneCall className="w-5 h-5 shrink-0" aria-hidden /> : l.tipo === 'recontratar' ? <Cake className="w-5 h-5 shrink-0" aria-hidden /> : l.tipo === 'followup' ? <PhoneCall className="w-5 h-5 shrink-0" aria-hidden /> : l.tipo === 'parado' ? <Clock className="w-5 h-5 shrink-0" aria-hidden /> : l.tipo === 'escala' || l.tipo === 'cache' ? <Users className="w-5 h-5 shrink-0" aria-hidden /> : <Wallet className="w-5 h-5 shrink-0" aria-hidden />}
            <span>{l.texto}</span>
          </button>
        </li>
      ))}
    </ul>
    </>
  );
}
