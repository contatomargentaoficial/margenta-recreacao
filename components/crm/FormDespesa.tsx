'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { mensagemErroCrm } from '@/lib/crm';
import { CATEGORIAS_DESPESA, type CategoriaDespesa } from '@/lib/margem';
import { supabase } from '@/lib/supabase';
import { campoClasse } from './Modal';

const num = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'));

/** Lançar uma despesa direta da festa (vai para o custo e a margem). Usado no cartão do funil e no histórico do cliente. */
export function FormDespesa({ empresaId, negocioId, onCancelar, onSalvo }: {
  empresaId: string; negocioId: string; onCancelar: () => void; onSalvo: () => void | Promise<void>;
}) {
  const [f, setF] = useState({ descricao: '', valor: '', data: '', categoria: 'outros' as CategoriaDespesa });
  const [salvando, setSalvando] = useState(false);

  const adicionar = async (e: React.FormEvent) => {
    e.preventDefault();
    const valor = num(f.valor);
    if (!f.descricao.trim()) { toast.error('Descreva a despesa.'); return; }
    if (!Number.isFinite(valor) || valor <= 0) { toast.error('Informe um valor maior que zero.'); return; }
    setSalvando(true);
    const { error } = await supabase.from('crm_despesas_festa').insert({
      empresa_id: empresaId, negocio_id: negocioId, descricao: f.descricao.trim(), valor, data: f.data || null, categoria: f.categoria,
    });
    setSalvando(false);
    if (error) { toast.error(error.message?.includes('DESPESA_LIMITE') ? 'Limite de 60 despesas por festa.' : mensagemErroCrm(error, 'Não foi possível salvar a despesa.')); return; }
    setF({ descricao: '', valor: '', data: '', categoria: 'outros' });
    await onSalvo();
  };

  return (
    <form onSubmit={adicionar} className="grid gap-2 rounded-lg bg-gray-50 p-3 sm:grid-cols-4" data-testid="despesa-form">
      <input aria-label="Descrição da despesa" value={f.descricao} onChange={e => setF({ ...f, descricao: e.target.value })} maxLength={120} placeholder="Descrição" className={`${campoClasse} sm:col-span-2`} required />
      <input aria-label="Valor da despesa (R$)" inputMode="decimal" value={f.valor} onChange={e => setF({ ...f, valor: e.target.value })} placeholder="Valor (R$)" className={campoClasse} required />
      <input aria-label="Data da despesa" type="date" value={f.data} onChange={e => setF({ ...f, data: e.target.value })} className={campoClasse} />
      <select aria-label="Categoria da despesa" value={f.categoria} onChange={e => setF({ ...f, categoria: e.target.value as CategoriaDespesa })} className={`${campoClasse} sm:col-span-2`}>
        {(Object.keys(CATEGORIAS_DESPESA) as CategoriaDespesa[]).map(k => <option key={k} value={k}>{CATEGORIAS_DESPESA[k]}</option>)}
      </select>
      <div className="flex gap-2 sm:col-span-2 sm:justify-end">
        <Button type="button" size="sm" variant="secondary" onClick={onCancelar}>Cancelar</Button>
        <Button type="submit" size="sm" isLoading={salvando}>Salvar despesa</Button>
      </div>
    </form>
  );
}
