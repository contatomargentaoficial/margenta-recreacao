'use client';

import { Bell, Cake, Wallet } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import type { Lembrete } from '@/lib/crm';

export function LembretesTab({ lembretes, abrirCliente }: { lembretes: Lembrete[]; abrirCliente: (id: string) => void }) {
  if (lembretes.length === 0) {
    return <Card className="p-6 text-center text-gray-600"><Bell className="w-6 h-6 mx-auto mb-2 text-gray-400" aria-hidden /><p>Nada pendente por aqui. Quando um sinal ficar sem pagar ou um aniversário de evento chegar perto, avisamos.</p></Card>;
  }
  return (
    <ul className="space-y-2">
      {lembretes.map(l => (
        <li key={l.chave}>
          <button onClick={() => abrirCliente(l.clienteId)} data-testid="lembrete"
            className={`w-full flex items-start gap-3 rounded-xl border p-3 text-left text-sm ${l.tipo === 'sinal' ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-emerald-50 border-emerald-200 text-emerald-900'}`}>
            {l.tipo === 'sinal' ? <Wallet className="w-5 h-5 shrink-0" aria-hidden /> : <Cake className="w-5 h-5 shrink-0" aria-hidden />}
            <span>{l.texto}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
