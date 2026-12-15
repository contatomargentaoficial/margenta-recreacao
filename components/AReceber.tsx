'use client';

import { useEffect, useState } from 'react';
import { Wallet } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatCurrencyBR, formatDateBR, hojeISO } from '@/lib/utils';
import { mesDoPagamento } from '@/lib/equipe';

interface Linha { evento_id: string; titulo: string; data_evento: string; empresa: string; talento: string | null; total: number | null; pago_em: string | null; ativo: boolean }

/** Aba do recreador: o que tem a receber (e já recebeu) de cada festa em que está confirmado. */
export function AReceber() {
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  useEffect(() => {
    let vivo = true;
    supabase.rpc('meus_a_receber').then(({ data }) => {
      if (vivo) setLinhas(((data as Linha[]) ?? []).map(l => ({ ...l, total: l.total === null || l.total === undefined ? null : Number(l.total) })));
    });
    return () => { vivo = false; };
  }, []);
  if (!linhas) return null;

  const hoje = hojeISO();
  const devidas = linhas.filter(l => l.ativo && !l.pago_em && l.data_evento <= hoje);
  const previstas = linhas.filter(l => l.ativo && !l.pago_em && l.data_evento > hoje);
  const pagas = linhas.filter(l => l.pago_em).sort((a, b) => (b.pago_em ?? '').localeCompare(a.pago_em ?? ''));
  const soma = (ls: Linha[]) => ls.reduce((t, l) => t + (l.total ?? 0), 0);
  const aDefinir = devidas.filter(l => l.total === null).length;
  const recebidoMes = soma(pagas.filter(l => mesDoPagamento(l.pago_em!) === hoje.slice(0, 7)));

  if (linhas.length === 0) {
    return <p className="text-center text-sm text-gray-500 py-10">Quando você confirmar uma festa, o cachê aparece aqui, com o que falta receber e o que já recebeu.</p>;
  }
  const bloco = (titulo: string, ls: Linha[], id: string) => ls.length > 0 && (
    <section className="space-y-2" data-testid={`receber-${id}`}>
      <h2 className="text-sm font-bold text-gray-900">{titulo}</h2>
      {ls.map(l => (
        <div key={l.evento_id} className="rounded-xl bg-white border border-gray-200 p-3 text-sm" data-testid="receber-linha">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-semibold text-gray-900">{l.titulo}</p>
              <p className="text-gray-600">{l.empresa} · {formatDateBR(l.data_evento)}{l.talento ? ` · ${l.talento}` : ''}</p>
              {l.pago_em && <p className="text-xs text-emerald-700">Recebido em {formatDateBR(new Date(l.pago_em).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }))}</p>}
            </div>
            <p className="font-bold text-gray-900">{l.total === null ? 'A combinar' : formatCurrencyBR(l.total)}</p>
          </div>
        </div>
      ))}
    </section>
  );
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-white border border-gray-200 p-3" data-testid="receber-devido">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">A receber</p>
          <p className="text-xl font-bold text-gray-900">{formatCurrencyBR(soma(devidas))}</p>
          <p className="text-xs text-gray-500">de festas que já aconteceram{aDefinir > 0 ? ` · ${aDefinir} a combinar com a empresa` : ''}</p>
        </div>
        <div className="rounded-xl bg-white border border-gray-200 p-3" data-testid="receber-mes">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Recebido no mês</p>
          <p className="text-xl font-bold text-emerald-700">{formatCurrencyBR(recebidoMes)}</p>
          <p className="text-xs text-gray-500">já pago pela empresa</p>
        </div>
      </div>
      <p className="flex items-start gap-2 text-xs text-gray-500"><Wallet className="w-4 h-4 shrink-0" aria-hidden />O pagamento é feito pela empresa no fim da festa. Se a festa for cancelada ou você sair da escala, o valor deixa de aparecer.</p>
      {bloco('A receber (festa já aconteceu)', devidas, 'devidas')}
      {bloco('Previstas (festas que vêm por aí)', previstas, 'previstas')}
      {bloco('Já recebidos', pagas, 'pagas')}
    </div>
  );
}
