'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { formatCurrencyBR, formatDateBR } from '@/lib/utils';

interface Pagamento {
  id: string;
  empresa_id: string;
  valor: number;
  meses: number;
  periodo_inicio: string;
  periodo_fim: string;
  forma: string;
  observacao: string | null;
  criado_em: string;
}

/**
 * Quem pagou, quanto e qual período. A empresa vê só os dela (regra do banco);
 * o admin vê todos e passa `nomes` para mostrar de qual empresa é cada linha.
 */
export function HistoricoPagamentos({ nomes, atualizar = 0 }: { nomes?: Record<string, string>; atualizar?: number }) {
  const [pagamentos, setPagamentos] = useState<Pagamento[] | null>(null);

  useEffect(() => {
    let vivo = true;
    supabase.from('pagamentos').select('*').order('criado_em', { ascending: false }).limit(200)
      .then(({ data, error }) => { if (vivo) setPagamentos(error ? [] : (data as Pagamento[])); });
    return () => { vivo = false; };
  }, [atualizar]);

  if (pagamentos === null) return <div className="h-16 animate-pulse rounded-xl bg-gray-100" />;
  if (pagamentos.length === 0) return <p className="text-sm text-gray-500">Nenhum pagamento registrado ainda.</p>;

  const total = pagamentos.reduce((s, p) => s + Number(p.valor), 0);
  return (
    <div className="space-y-2">
      <p className="text-sm text-gray-600">Total registrado: <strong className="text-gray-900">{formatCurrencyBR(total)}</strong></p>
      <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
        {pagamentos.map(p => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
            <div>
              {nomes && <p className="font-semibold text-gray-900">{nomes[p.empresa_id] ?? 'Empresa'}</p>}
              <p className="text-gray-700">
                {formatDateBR(p.periodo_inicio)} a {formatDateBR(p.periodo_fim)} · {p.meses} {p.meses === 1 ? 'mês' : 'meses'}
              </p>
              <p className="text-xs text-gray-500">
                Registrado em {new Date(p.criado_em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}
                {p.forma === 'pix_manual' ? ' · PIX' : ` · ${p.forma}`}
                {p.observacao ? ` · ${p.observacao}` : ''}
              </p>
            </div>
            <strong className="text-gray-900">{formatCurrencyBR(Number(p.valor))}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
