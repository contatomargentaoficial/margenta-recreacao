'use client';

import { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Sobreposicao } from '@/components/ui/Sobreposicao';
import { ModalPagamentoPix } from '@/components/PlanoBanner';
import { EVENTO_VENDA_PLANO, VALOR_CARTAO } from '@/lib/planos';

const real = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * Popup de venda da mensalidade: aparece quando a empresa no plano grátis (teste) tenta criar
 * outro evento. Quem pede é pedirVendaPlano() (lib/planos). "Assinar" abre o pagamento (cartão ou Pix).
 */
export function VendaPlano({ empresaId }: { empresaId: string }) {
  const [etapa, setEtapa] = useState<'fechado' | 'venda' | 'pagar'>('fechado');
  useEffect(() => {
    const abrir = () => setEtapa('venda');
    window.addEventListener(EVENTO_VENDA_PLANO, abrir);
    return () => window.removeEventListener(EVENTO_VENDA_PLANO, abrir);
  }, []);

  if (etapa === 'pagar') return <ModalPagamentoPix empresaId={empresaId} valor={150} onClose={() => setEtapa('fechado')} onInformado={() => setEtapa('fechado')} />;
  if (etapa === 'fechado') return null;
  return (
    <Sobreposicao onClose={() => setEtapa('fechado')} className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="titulo-venda">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" data-testid="venda-plano">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 id="titulo-venda" className="text-lg font-bold text-gray-900">Seu evento grátis já foi usado</h2>
            <p className="text-sm text-gray-600">Para abrir mais eventos e escalas, assine o plano Margenta.</p>
          </div>
          <button type="button" onClick={() => setEtapa('fechado')} aria-label="Fechar" className="rounded-lg p-1 hover:bg-indigo-50"><X className="h-5 w-5 text-indigo-600" /></button>
        </div>
        <ul className="mb-4 space-y-2 text-sm text-gray-700">
          {['Eventos e escalas ilimitados', 'Convites automáticos para a sua equipe e para a rede', 'CRM, orçamentos com link, Pix do sinal e financeiro da festa', 'Cancele quando quiser, sem multa'].map(t => (
            <li key={t} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> {t}</li>
          ))}
        </ul>
        <p className="mb-4 rounded-xl bg-indigo-50 p-3 text-sm text-indigo-900">
          <strong>{real(VALOR_CARTAO)}/mês no cartão</strong> (renova sozinho) ou <strong>{real(150)}/mês por Pix</strong>.
        </p>
        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <Button type="button" className="flex-1" onClick={() => setEtapa('pagar')} data-testid="venda-assinar">Assinar agora</Button>
          <Button type="button" variant="outline" className="flex-1" onClick={() => setEtapa('fechado')}>Agora não</Button>
        </div>
      </div>
    </Sobreposicao>
  );
}
