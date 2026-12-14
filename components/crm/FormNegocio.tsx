'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { formatDateBR } from '@/lib/utils';
import { STATUS, type Cliente, type EventoEscala, type Negocio, type StatusNegocio, mensagemErroCrm } from '@/lib/crm';
import { Modal, campoClasse } from './Modal';

export function FormNegocio({ empresaId, cliente, negocio, eventos, onClose, onSalvo }: {
  empresaId: string; cliente: Cliente; negocio: Negocio | null; eventos: EventoEscala[]; onClose: () => void; onSalvo: () => void;
}) {
  const [f, setF] = useState({
    titulo: negocio?.titulo ?? '', descricao: negocio?.descricao ?? '', data_evento: negocio?.data_evento ?? '',
    valor: negocio ? String(negocio.valor) : '', sinal_valor: negocio?.sinal_valor ? String(negocio.sinal_valor) : '',
    sinal_pago: negocio?.sinal_pago ?? false, status: (negocio?.status ?? 'orcamento') as StatusNegocio, evento_id: negocio?.evento_id ?? '',
  });
  const [salvando, setSalvando] = useState(false);
  const num = (s: string) => Number(s.replace(',', '.')) || 0;

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    const valor = num(f.valor), sinal = num(f.sinal_valor);
    if (sinal > valor) { toast.error('O sinal não pode ser maior que o valor combinado.'); return; }
    if (f.status !== 'orcamento' && !f.data_evento) { toast.error('Informe a data do evento para fechar.'); return; }
    setSalvando(true);
    const dados = {
      titulo: f.titulo.trim(), descricao: f.descricao.trim() || null, data_evento: f.data_evento || null,
      valor, sinal_valor: sinal, sinal_pago: sinal > 0 && f.sinal_pago, status: f.status,
      evento_id: f.status === 'orcamento' ? null : f.evento_id || null,
    };
    const { error } = negocio
      ? await supabase.from('crm_negocios').update(dados).eq('id', negocio.id)
      : await supabase.from('crm_negocios').insert({ ...dados, empresa_id: empresaId, cliente_id: cliente.id });
    setSalvando(false);
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível salvar o evento do cliente.')); return; }
    toast.success('Salvo.');
    onSalvo();
  };

  return (
    <Modal titulo={`${negocio ? 'Editar' : 'Novo'} evento de ${cliente.nome}`} onClose={onClose}>
      <form onSubmit={salvar} className="space-y-4">
        <Input id="neg-titulo" label="Evento" placeholder="Ex.: Aniversário 5 anos da Maria" value={f.titulo} onChange={e => setF({ ...f, titulo: e.target.value })} maxLength={120} required />
        <div>
          <label htmlFor="neg-status" className="block text-sm font-semibold text-gray-700 mb-1.5">Situação</label>
          <select id="neg-status" value={f.status} onChange={e => setF({ ...f, status: e.target.value as StatusNegocio })} className={campoClasse}>
            {(Object.keys(STATUS) as StatusNegocio[]).map(s => <option key={s} value={s}>{STATUS[s]}</option>)}
          </select>
        </div>
        <Input id="neg-data" label={f.status === 'orcamento' ? 'Data (se já souber)' : 'Data do evento'} type="date" value={f.data_evento} onChange={e => setF({ ...f, data_evento: e.target.value })} />
        <div className="grid grid-cols-2 gap-4">
          <Input id="neg-valor" label="Valor combinado (R$)" inputMode="decimal" value={f.valor} onChange={e => setF({ ...f, valor: e.target.value })} required />
          <Input id="neg-sinal" label="Sinal (R$)" inputMode="decimal" value={f.sinal_valor} onChange={e => setF({ ...f, sinal_valor: e.target.value })} />
        </div>
        {num(f.sinal_valor) > 0 && (
          <label className="flex items-center gap-2 text-sm font-semibold text-gray-700">
            <input id="neg-sinal-pago" type="checkbox" checked={f.sinal_pago} onChange={e => setF({ ...f, sinal_pago: e.target.checked })} className="w-4 h-4" /> Sinal já foi pago
          </label>
        )}
        <div>
          <label htmlFor="neg-desc" className="block text-sm font-semibold text-gray-700 mb-1.5">Descrição (vai no texto do orçamento)</label>
          <textarea id="neg-desc" rows={3} value={f.descricao} onChange={e => setF({ ...f, descricao: e.target.value })} maxLength={2000}
            placeholder="Ex.: 3 horas de recreação com 2 recreadores, pintura facial e brincadeiras" className={campoClasse} />
        </div>
        {f.status !== 'orcamento' && eventos.length > 0 && (
          <div>
            <label htmlFor="neg-evento" className="block text-sm font-semibold text-gray-700 mb-1.5">Escala de recreadores (opcional)</label>
            <select id="neg-evento" value={f.evento_id} onChange={e => setF({ ...f, evento_id: e.target.value })} className={campoClasse}>
              <option value="">Sem escala vinculada</option>
              {eventos.map(ev => <option key={ev.id} value={ev.id}>{ev.titulo} · {formatDateBR(ev.data_evento)}</option>)}
            </select>
          </div>
        )}
        <Button type="submit" isLoading={salvando} className="w-full">Salvar</Button>
      </form>
    </Modal>
  );
}
