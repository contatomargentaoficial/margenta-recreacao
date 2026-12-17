'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Pencil, Plus, Repeat, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { formatCurrencyBR, formatDateBR } from '@/lib/utils';
import { mensagemErroCrm, type Negocio } from '@/lib/crm';
import { CATEGORIAS_DESPESA, type CategoriaDespesa, type DespesaFesta } from '@/lib/margem';
import { CATEGORIAS_GERAIS, MESES_LONGOS, ocorrenciasNoAno, type CategoriaGeral, type DespesaGeral } from '@/lib/financeiro';
import { Modal, campoClasse } from './Modal';

const num = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'));

interface Form { id: string | null; descricao: string; valor: string; data: string; categoria: string; recorrente: boolean; ate: string; festa: string }
const vazio = (data: string): Form => ({ id: null, descricao: '', valor: '', data, categoria: 'fixa', recorrente: false, ate: '', festa: '' });

/** Despesas do mês: as gerais da empresa (com repetição mensal) e as ligadas a uma festa, juntas. */
export function FinDespesas({ empresaId, ano, mes, gerais, despesasFesta, negocios, somenteLeitura, onMudou }: {
  empresaId: string; ano: number; mes: number; gerais: DespesaGeral[]; despesasFesta: DespesaFesta[]; negocios: Negocio[]; somenteLeitura: boolean; onMudou: () => Promise<void>;
}) {
  const [form, setForm] = useState<Form | null>(null);
  const [salvando, setSalvando] = useState(false);
  const festaPorId = useMemo(() => new Map(negocios.map(n => [n.id, n])), [negocios]);

  const doMes = useMemo(() => {
    const g = gerais.flatMap(d => ocorrenciasNoAno(d, ano).filter(o => o.mes === mes).map(o => ({ chave: `g-${d.id}`, d, data: o.data })));
    const f = despesasFesta.flatMap(d => {
      const n = festaPorId.get(d.negocio_id);
      const data = d.data ?? n?.data_evento ?? null;
      return data && data.startsWith(`${ano}-`) && Number(data.slice(5, 7)) - 1 === mes ? [{ chave: `f-${d.id}`, d, n, data }] : [];
    });
    return { g, f, total: Math.round([...g.map(x => x.d.valor), ...f.map(x => x.d.valor)].reduce((s, v) => s + v, 0) * 100) / 100 };
  }, [gerais, despesasFesta, festaPorId, ano, mes]);

  const festasParaLigar = negocios.filter(n => n.status === 'realizado' || n.status === 'fechado')
    .sort((a, b) => (b.data_evento ?? '').localeCompare(a.data_evento ?? '')).slice(0, 300);
  const primeiroDia = `${ano}-${String(mes + 1).padStart(2, '0')}-01`;

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const valor = num(form.valor);
    if (!form.descricao.trim()) { toast.error('Descreva a despesa.'); return; }
    if (!Number.isFinite(valor) || valor <= 0) { toast.error('Informe um valor maior que zero.'); return; }
    if (!form.data) { toast.error('Informe a data da despesa.'); return; }
    if (form.recorrente && form.ate && form.ate < form.data) { toast.error('O fim da repetição não pode ser antes da primeira data.'); return; }
    setSalvando(true);
    const r = form.festa
      ? await supabase.from('crm_despesas_festa').insert({ empresa_id: empresaId, negocio_id: form.festa, descricao: form.descricao.trim(), valor, data: form.data, categoria: form.categoria })
      : form.id
        ? await supabase.from('crm_despesas_gerais').update({ descricao: form.descricao.trim(), valor, data: form.data, categoria: form.categoria, recorrente: form.recorrente, repetir_ate: form.recorrente && form.ate ? form.ate : null }).eq('id', form.id)
        : await supabase.from('crm_despesas_gerais').insert({ empresa_id: empresaId, descricao: form.descricao.trim(), valor, data: form.data, categoria: form.categoria, recorrente: form.recorrente, repetir_ate: form.recorrente && form.ate ? form.ate : null });
    setSalvando(false);
    if (r.error) { toast.error(r.error.message?.includes('DESPESA_LIMITE') ? 'Limite de despesas atingido.' : mensagemErroCrm(r.error, 'Não foi possível salvar a despesa.')); return; }
    setForm(null);
    toast.success('Despesa salva.');
    await onMudou();
  };

  const apagar = async (tabela: 'crm_despesas_gerais' | 'crm_despesas_festa', id: string, recorrente: boolean) => {
    if (recorrente && !window.confirm('Esta despesa se repete todo mês. Apagar remove todos os meses. Para só encerrar a repetição, use Editar e defina “Repetir até”. Apagar tudo?')) return;
    const { error } = await supabase.from(tabela).delete().eq('id', id);
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível apagar.')); return; }
    await onMudou();
  };

  const categoriasForm = form?.festa ? CATEGORIAS_DESPESA : CATEGORIAS_GERAIS;
  const trocarFesta = (festa: string) => setForm(f => f && ({ ...f, festa, recorrente: festa ? false : f.recorrente, categoria: festa ? 'outros' : 'fixa' }));

  return (
    <div className="space-y-4" data-testid="despesas-conteudo">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-gray-700">Total de {MESES_LONGOS[mes]} de {ano}: <strong data-testid="despesas-total">{formatCurrencyBR(doMes.total)}</strong></p>
        {!somenteLeitura && <Button size="sm" onClick={() => setForm(vazio(primeiroDia))} data-testid="despesa-nova"><Plus className="h-4 w-4" /> Nova despesa</Button>}
      </div>
      {doMes.g.length + doMes.f.length === 0 && <p className="text-sm text-gray-500" data-testid="despesas-vazio">Nenhuma despesa lançada neste mês.</p>}
      <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
        {doMes.g.map(({ chave, d, data }) => (
          <li key={chave} className="flex items-center gap-3 p-3 text-sm" data-testid="despesa-geral">
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-gray-900">{d.descricao}</p>
              <p className="text-xs text-gray-500">{formatDateBR(data)} · {CATEGORIAS_GERAIS[d.categoria]}{d.recorrente && <span className="ml-1 inline-flex items-center gap-0.5 text-indigo-700"><Repeat className="h-3 w-3" /> todo mês{d.repetir_ate ? ` até ${formatDateBR(d.repetir_ate)}` : ''}</span>}</p>
            </div>
            <span className="font-medium text-gray-900">{formatCurrencyBR(d.valor)}</span>
            {!somenteLeitura && <>
              <button type="button" aria-label={`Editar ${d.descricao}`} onClick={() => setForm({ id: d.id, descricao: d.descricao, valor: String(d.valor).replace('.', ','), data: d.data, categoria: d.categoria, recorrente: d.recorrente, ate: d.repetir_ate ?? '', festa: '' })} className="rounded p-1.5 text-indigo-600 hover:bg-indigo-50"><Pencil className="h-4 w-4" /></button>
              <button type="button" aria-label={`Apagar ${d.descricao}`} onClick={() => apagar('crm_despesas_gerais', d.id, d.recorrente)} className="rounded p-1.5 text-rose-600 hover:bg-rose-50"><Trash2 className="h-4 w-4" /></button>
            </>}
          </li>
        ))}
        {doMes.f.map(({ chave, d, n, data }) => (
          <li key={chave} className="flex items-center gap-3 p-3 text-sm" data-testid="despesa-da-festa">
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-gray-900">{d.descricao}</p>
              <p className="text-xs text-gray-500">{formatDateBR(data)} · {CATEGORIAS_DESPESA[d.categoria]} · festa: {n?.titulo ?? '—'}</p>
            </div>
            <span className="font-medium text-gray-900">{formatCurrencyBR(d.valor)}</span>
            {!somenteLeitura && <button type="button" aria-label={`Apagar ${d.descricao}`} onClick={() => apagar('crm_despesas_festa', d.id, false)} className="rounded p-1.5 text-rose-600 hover:bg-rose-50"><Trash2 className="h-4 w-4" /></button>}
          </li>
        ))}
      </ul>
      <p className="text-xs text-gray-500">Despesas ligadas a uma festa também aparecem na margem do cliente. Comissão é uma despesa da festa (categoria “Comissão”).</p>

      {form && (
        <Modal titulo={form.id ? 'Editar despesa' : 'Nova despesa'} onClose={() => setForm(null)}>
          <form onSubmit={salvar} className="space-y-3" data-testid="despesa-geral-form">
            <input aria-label="Descrição da despesa" value={form.descricao} onChange={e => setForm({ ...form, descricao: e.target.value })} maxLength={120} placeholder="Descrição" className={campoClasse} required />
            <div className="grid grid-cols-2 gap-3">
              <input aria-label="Valor da despesa (R$)" inputMode="decimal" value={form.valor} onChange={e => setForm({ ...form, valor: e.target.value })} placeholder="Valor (R$)" className={campoClasse} required />
              <input aria-label="Data da despesa" type="date" value={form.data} onChange={e => setForm({ ...form, data: e.target.value })} className={campoClasse} required />
            </div>
            {!form.id && (
              <select aria-label="Ligar a uma festa" value={form.festa} onChange={e => trocarFesta(e.target.value)} className={campoClasse}>
                <option value="">Despesa geral da empresa (sem festa)</option>
                {festasParaLigar.map(n => <option key={n.id} value={n.id}>{n.titulo}{n.data_evento ? ` · ${formatDateBR(n.data_evento)}` : ''}</option>)}
              </select>
            )}
            <select aria-label="Categoria da despesa" value={form.categoria} onChange={e => setForm({ ...form, categoria: e.target.value })} className={campoClasse}>
              {(Object.entries(categoriasForm) as [CategoriaGeral | CategoriaDespesa, string][]).map(([k, r]) => <option key={k} value={k}>{r}</option>)}
            </select>
            {!form.festa && (
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input type="checkbox" checked={form.recorrente} onChange={e => setForm({ ...form, recorrente: e.target.checked, ate: e.target.checked ? form.ate : '' })} className="h-4 w-4" /> Repete todo mês (no mesmo dia)
                </label>
                {form.recorrente && (
                  <label className="flex items-center gap-2 text-sm text-gray-700">Repetir até (opcional)
                    <input type="date" aria-label="Repetir até" value={form.ate} onChange={e => setForm({ ...form, ate: e.target.value })} className={`${campoClasse} !w-44 !py-1.5`} />
                  </label>
                )}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setForm(null)}>Cancelar</Button>
              <Button type="submit" isLoading={salvando}>Salvar</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
