'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { supabase } from '@/lib/supabase';
import { formatCurrencyBR, formatDateBR, hojeISO, linkWhatsApp, telefoneWhatsApp } from '@/lib/utils';
import type { Cliente, Negocio } from '@/lib/crm';
import { numeroBR } from '@/lib/orcamento';
import { gerarParcelas, mensagemCobranca, mensagemErroParcelas, pixDeCobranca, type Parcela, type PixEmpresa } from '@/lib/parcelas';
import { Modal, campoClasse } from './Modal';

interface Linha { valor: string; vence_em: string }
const paraTexto = (v: number) => String(v).replace('.', ',');

/** Parcelas do saldo da festa e cobrança pelo WhatsApp (com o Pix da empresa, se cadastrado). */
export function FormParcelas({ negocio, cliente, empresa, parcelas, pix, somenteLeitura, onClose, onSalvo }: {
  negocio: Negocio; cliente: Cliente; empresa: string; parcelas: Parcela[]; pix: PixEmpresa | null; somenteLeitura: boolean; onClose: () => void; onSalvo: () => void;
}) {
  const saldo = Math.max(Math.round((negocio.valor - negocio.sinal_valor) * 100) / 100, 0);
  const minhas = useMemo(() => parcelas.filter(p => p.negocio_id === negocio.id).sort((a, b) => a.numero - b.numero), [parcelas, negocio.id]);
  const [n, setN] = useState('3');
  const [primeira, setPrimeira] = useState(hojeISO());
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [salvando, setSalvando] = useState(false);
  const temWa = !!telefoneWhatsApp(cliente.telefone);

  const gerar = () => {
    const q = Math.min(Math.max(Math.round(Number(n)) || 1, 1), 36);
    setLinhas(gerarParcelas(saldo, q, primeira).map(p => ({ valor: paraTexto(p.valor), vence_em: p.vence_em })));
  };
  const soma = Math.round(linhas.reduce((t, l) => t + numeroBR(l.valor), 0) * 100) / 100;

  const gravar = async (lista: { valor: number; vence_em: string }[]) => {
    setSalvando(true);
    const { error } = await supabase.rpc('parcelas_definir', { p_negocio: negocio.id, p_parcelas: lista });
    setSalvando(false);
    if (error) { toast.error(mensagemErroParcelas(error.message, 'Não foi possível salvar as parcelas.')); return false; }
    return true;
  };
  const salvar = async () => {
    if (linhas.some(l => !l.vence_em || !(numeroBR(l.valor) > 0))) { toast.error('Confira as parcelas: valor e data em cada uma.'); return; }
    if (soma !== saldo) { toast.error(`A soma das parcelas (${formatCurrencyBR(soma)}) precisa ser igual ao saldo (${formatCurrencyBR(saldo)}).`); return; }
    if (await gravar(linhas.map(l => ({ valor: numeroBR(l.valor), vence_em: l.vence_em })))) { toast.success('Parcelas salvas.'); setLinhas([]); onSalvo(); }
  };
  const apagar = async () => {
    if (!confirm('Apagar as parcelas desta festa?')) return;
    if (await gravar([])) { toast.success('Parcelas apagadas.'); onSalvo(); }
  };
  const marcar = async (p: Parcela, paga: boolean) => {
    const { error } = await supabase.rpc('parcela_marcar', { p_parcela: p.id, p_paga: paga });
    if (error) { toast.error(mensagemErroParcelas(error.message, 'Não foi possível marcar.')); return; }
    onSalvo();
  };
  const cobrar = (rotulo: string, valor: number, vence: string | null) =>
    linkWhatsApp(mensagemCobranca({ cliente, empresa, negocio, rotulo, valor, vence_em: vence, pix: pixDeCobranca(pix, valor, negocio.id) }), cliente.telefone);

  return (
    <Modal titulo={`Parcelas e cobrança: ${cliente.nome}`} onClose={onClose}>
      <div className="space-y-4" data-testid="form-parcelas">
        <p className="text-sm text-gray-700">
          Festa {formatCurrencyBR(negocio.valor)}
          {negocio.sinal_valor > 0 && <> · sinal {formatCurrencyBR(negocio.sinal_valor)} {negocio.sinal_pago ? '(pago)' : '(a receber)'}</>}
          {' '}· saldo para parcelar <strong>{formatCurrencyBR(saldo)}</strong>
        </p>
        {!pix && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Cadastre seu Pix na aba &quot;Serviços e preços&quot; para a mensagem de cobrança já levar o Pix copia e cola.</p>}

        {!negocio.sinal_pago && negocio.sinal_valor > 0 && temWa && (
          <a href={cobrar('o sinal', negocio.sinal_valor, null)} target="_blank" rel="noopener noreferrer" data-testid="cobrar-sinal"
            className="flex items-center justify-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700"><MessageCircle className="w-4 h-4" aria-hidden /> Cobrar o sinal pelo WhatsApp</a>
        )}

        {minhas.length > 0 && (
          <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200" data-testid="parcelas-lista">
            {minhas.map(p => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 p-3" data-testid="parcela">
                <label className="flex flex-1 items-center gap-2 text-sm">
                  <input type="checkbox" className="h-5 w-5" checked={!!p.pago_em} disabled={somenteLeitura} onChange={e => marcar(p, e.target.checked)} aria-label={`Parcela ${p.numero} paga`} />
                  <span><strong>{p.numero}/{minhas.length}</strong> · {formatCurrencyBR(p.valor)} · vence {formatDateBR(p.vence_em)}{p.pago_em && <span className="text-emerald-700"> · pago em {formatDateBR(p.pago_em)}</span>}</span>
                </label>
                {!p.pago_em && temWa && (
                  <a href={cobrar(`a parcela ${p.numero}/${minhas.length}`, p.valor, p.vence_em)} target="_blank" rel="noopener noreferrer" aria-label={`Cobrar parcela ${p.numero}`}
                    className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"><MessageCircle className="w-3.5 h-3.5" aria-hidden /> Cobrar</a>
                )}
              </li>
            ))}
          </ul>
        )}

        {!somenteLeitura && saldo > 0 && (
          <div className="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-3">
            <p className="text-sm font-semibold text-gray-800">{minhas.length ? 'Refazer as parcelas' : 'Dividir o saldo em parcelas'}</p>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-semibold text-gray-600">Quantas parcelas
                <input id="parc-n" inputMode="numeric" className={`${campoClasse} mt-1`} value={n} onChange={e => setN(e.target.value.replace(/\D/g, '').slice(0, 2))} /></label>
              <label className="text-xs font-semibold text-gray-600">Primeiro vencimento
                <input id="parc-primeira" type="date" className={`${campoClasse} mt-1`} value={primeira} onChange={e => setPrimeira(e.target.value)} /></label>
            </div>
            <Button variant="secondary" size="sm" onClick={gerar} data-testid="parcelas-gerar">Montar parcelas</Button>
            {linhas.length > 0 && (
              <div className="space-y-2">
                {linhas.map((l, i) => (
                  <div key={i} className="grid grid-cols-2 gap-2" data-testid="parcela-nova">
                    <input aria-label={`Valor da parcela ${i + 1}`} inputMode="decimal" className={campoClasse} value={l.valor} onChange={e => setLinhas(ls => ls.map((x, j) => (j === i ? { ...x, valor: e.target.value } : x)))} />
                    <input aria-label={`Vencimento da parcela ${i + 1}`} type="date" className={campoClasse} value={l.vence_em} onChange={e => setLinhas(ls => ls.map((x, j) => (j === i ? { ...x, vence_em: e.target.value } : x)))} />
                  </div>
                ))}
                <p className={`text-sm ${soma === saldo ? 'text-gray-600' : 'font-semibold text-rose-700'}`}>Soma {formatCurrencyBR(soma)} de {formatCurrencyBR(saldo)}</p>
                <Button onClick={salvar} isLoading={salvando} data-testid="parcelas-salvar">Salvar parcelas</Button>
              </div>
            )}
            {minhas.length > 0 && <button type="button" onClick={apagar} className="block text-sm font-semibold text-rose-700 underline">Apagar as parcelas</button>}
          </div>
        )}
        {saldo === 0 && <p className="text-sm text-gray-600">Não há saldo para parcelar (o sinal cobre o valor da festa).</p>}
      </div>
    </Modal>
  );
}
