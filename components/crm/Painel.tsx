'use client';

import { Card } from '@/components/ui/Card';
import { formatCurrencyBR } from '@/lib/utils';
import { ORIGENS, resumoPainel, type Cliente, type Negocio } from '@/lib/crm';
import { resumoEquipe, type LinhaCache } from '@/lib/equipe';

function Numero({ rotulo, valor, detalhe, id }: { rotulo: string; valor: string; detalhe?: string; id: string }) {
  return (
    <Card className="p-4" data-testid={`painel-${id}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{rotulo}</p>
      <p className="mt-1 text-2xl font-bold text-gray-900">{valor}</p>
      {detalhe && <p className="text-xs text-gray-500">{detalhe}</p>}
    </Card>
  );
}

/** Painel simples: o que entra, o que falta receber, orçamentos em aberto e de onde vêm as festas. */
export function Painel({ clientes, negocios, caches }: { clientes: Cliente[]; negocios: Negocio[]; caches: LinhaCache[] }) {
  const r = resumoPainel(clientes, negocios);
  const eq = resumoEquipe(caches);
  const maior = Math.max(...r.porOrigem.map(o => o.valor), 1);
  const mes = new Date().toLocaleDateString('pt-BR', { month: 'long' });
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Numero id="mes" rotulo={`Festas em ${mes}`} valor={String(r.festasMes)} detalhe={formatCurrencyBR(r.valorMes)} />
        <Numero id="receber" rotulo="A receber" valor={formatCurrencyBR(r.aReceber)} detalhe="sinais e saldos de festas fechadas" />
        <Numero id="aberto" rotulo="Orçamentos em aberto" valor={String(r.emAberto)} detalhe={formatCurrencyBR(r.valorEmAberto)} />
        <Numero id="conversao" rotulo="Orçamentos que viram festa" valor={r.conversao == null ? '—' : `${r.conversao}%`} detalhe="festas fechadas ÷ negócios com orçamento" />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Numero id="cache-pagar" rotulo="Cachês a pagar" valor={formatCurrencyBR(eq.aPagar)} detalhe={(eq.qtdAPagar > 0 ? `${eq.qtdAPagar} de festas que já aconteceram` : 'nada vencido') + (eq.qtdADefinir > 0 ? ` · ${eq.qtdADefinir} a definir (a combinar)` : '')} />
        <Numero id="cache-previsto" rotulo="Cachês previstos" valor={formatCurrencyBR(eq.previsto)} detalhe="de festas que ainda vão acontecer" />
        <Numero id="cache-pago" rotulo="Cachês pagos no mês" valor={formatCurrencyBR(eq.pagoMes)} detalhe="recreadores já pagos" />
      </div>
      <Card className="p-4">
        <h3 className="font-bold text-gray-900">De onde vêm as festas</h3>
        {r.porOrigem.length === 0 ? <p className="mt-2 text-sm text-gray-500">Quando você fechar a primeira festa, mostramos aqui por onde o cliente chegou.</p> : (
          <ul className="mt-3 space-y-2">
            {r.porOrigem.map(o => (
              <li key={o.origem} data-testid={`origem-${o.origem}`}>
                <div className="flex justify-between text-sm"><span className="font-semibold text-gray-800">{ORIGENS[o.origem]}</span><span className="text-gray-600">{o.festas} festa(s) · {formatCurrencyBR(o.valor)}</span></div>
                <div className="mt-1 h-2 rounded-full bg-gray-100"><div className="h-2 rounded-full bg-indigo-500" style={{ width: `${Math.max((o.valor / maior) * 100, 4)}%` }} /></div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
