'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Download, Plus, Save, Trash2, Upload } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SERVICOS, mensagemErroCrm } from '@/lib/crm';
import { UNIDADES, numeroBR, type Servico } from '@/lib/orcamento';
import { baixarBlob, csvServicos, xlsxServicos } from '@/lib/servicosPlanilha';
import { hojeISO } from '@/lib/utils';
import { ImportarServicos } from './ImportarServicos';

const campo = 'rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900';

/** Aba "Serviços e preços": a lista que alimenta o orçamento (cadastrada uma vez só). */
export function ServicosTab({ empresaId, somenteLeitura }: { empresaId: string; somenteLeitura: boolean }) {
  const [lista, setLista] = useState<Servico[] | null>(null);
  const [edit, setEdit] = useState<Record<string, { preco: string; unidade: string }>>({});
  const [novo, setNovo] = useState({ nome: '', preco: '', unidade: UNIDADES[0] });
  const [salvandoTudo, setSalvandoTudo] = useState(false);
  const [importando, setImportando] = useState(false);

  const buscar = useCallback(async () => {
    const { data } = await supabase.from('crm_servicos').select('id, nome, preco, unidade').eq('empresa_id', empresaId).order('nome');
    return ((data as Servico[]) ?? []).map(s => ({ ...s, preco: Number(s.preco) }));
  }, [empresaId]);

  useEffect(() => {
    let vivo = true;
    buscar().then(l => { if (vivo) setLista(l); });
    return () => { vivo = false; };
  }, [buscar]);
  // Recarrega a lista sem jogar fora o que ainda está digitado nas outras linhas (só some o de serviço que não existe mais).
  const recarregar = async () => {
    const nova = await buscar();
    setLista(nova);
    setEdit(atual => Object.fromEntries(Object.entries(atual).filter(([id]) => nova.some(s => s.id === id))));
  };
  const alterado = (s: Servico) => {
    const e = edit[s.id];
    return !!e && (numeroBR(e.preco) !== s.preco || e.unidade !== s.unidade);
  };
  const alteradas = (lista ?? []).filter(alterado);

  const carregarPadrao = async () => {
    const { error } = await supabase.from('crm_servicos').insert(SERVICOS.map(nome => ({ empresa_id: empresaId, nome, preco: 0, unidade: 'por festa' })));
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível carregar os serviços.')); return; }
    toast.success('Serviços carregados. Agora coloque o preço de cada um.');
    recarregar();
  };
  /** Grava uma linha e tira só ela da lista de pendentes; o que foi digitado nas outras continua na tela. */
  const gravar = async (s: Servico) => {
    const e = edit[s.id];
    const { error } = await supabase.from('crm_servicos').update({ preco: numeroBR(e.preco), unidade: e.unidade }).eq('id', s.id);
    return error;
  };
  const salvar = async (s: Servico) => {
    if (!edit[s.id]) return;
    const error = await gravar(s);
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível salvar o preço.')); return; }
    toast.success('Preço salvo.');
    setEdit(atual => Object.fromEntries(Object.entries(atual).filter(([id]) => id !== s.id)));
    recarregar();
  };
  const salvarTudo = async () => {
    const alvo = alteradas;
    if (!alvo.length) return;
    setSalvandoTudo(true);
    const resultados = await Promise.all(alvo.map(async s => ({ s, error: await gravar(s) })));
    setSalvandoTudo(false);
    const ok = resultados.filter(r => !r.error).map(r => r.s.id);
    const falhas = resultados.filter(r => r.error);
    setEdit(atual => Object.fromEntries(Object.entries(atual).filter(([id]) => !ok.includes(id))));
    if (falhas.length) toast.error(mensagemErroCrm(falhas[0].error, `${falhas.length} preço(s) não foram salvos. O que você digitou continua na tela.`));
    if (ok.length) toast.success(ok.length === 1 ? '1 preço salvo.' : `${ok.length} preços salvos.`);
    recarregar();
  };
  const exportar = async (formato: 'xlsx' | 'csv') => {
    const base = `servicos-e-precos-${hojeISO()}`;
    if (formato === 'csv') baixarBlob(`${base}.csv`, new Blob([csvServicos(lista ?? [])], { type: 'text/csv;charset=utf-8' }));
    else baixarBlob(`${base}.xlsx`, await xlsxServicos(lista ?? []));
  };
  const apagar = async (s: Servico) => {
    if (!confirm(`Tirar "${s.nome}" da lista? Orçamentos já feitos não mudam.`)) return;
    const { error } = await supabase.from('crm_servicos').delete().eq('id', s.id);
    if (error) toast.error(mensagemErroCrm(error, 'Não foi possível apagar.')); else recarregar();
  };
  const adicionar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!novo.nome.trim()) { toast.error('Dê um nome ao serviço.'); return; }
    const { error } = await supabase.from('crm_servicos').insert({ empresa_id: empresaId, nome: novo.nome.trim(), preco: numeroBR(novo.preco), unidade: novo.unidade });
    if (error) { toast.error(error.code === '23505' ? 'Você já tem um serviço com esse nome.' : mensagemErroCrm(error, 'Não foi possível adicionar.')); return; }
    setNovo({ nome: '', preco: '', unidade: UNIDADES[0] });
    recarregar();
  };

  if (lista === null) return <p className="text-gray-500">Carregando…</p>;
  return (
    <div className="space-y-4" data-testid="servicos">
      <Card className="p-5">
        <h2 className="text-xl font-bold text-gray-900">Serviços e preços</h2>
        <p className="mt-1 text-gray-700">Cadastre uma vez. Na hora de montar o orçamento você só marca os serviços, e o total sai sozinho. Dá para mudar o preço em cada orçamento.</p>
        {lista.length === 0 && !somenteLeitura && (
          <Button className="mt-3" onClick={carregarPadrao} data-testid="servicos-padrao">Começar com a lista de serviços de recreação</Button>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {lista.length > 0 && <>
            <Button variant="secondary" size="sm" onClick={() => exportar('xlsx')} data-testid="servicos-exportar-xlsx"><Download className="w-4 h-4" /> Exportar Excel</Button>
            <Button variant="secondary" size="sm" onClick={() => exportar('csv')} data-testid="servicos-exportar-csv"><Download className="w-4 h-4" /> Exportar CSV</Button>
          </>}
          {!somenteLeitura && <Button variant="secondary" size="sm" onClick={() => setImportando(true)} data-testid="servicos-importar"><Upload className="w-4 h-4" /> Importar planilha</Button>}
          {!somenteLeitura && alteradas.length > 0 && (
            <Button size="sm" className="ml-auto" onClick={salvarTudo} isLoading={salvandoTudo} data-testid="servicos-salvar-tudo">
              <Save className="w-4 h-4" /> Salvar tudo ({alteradas.length} alterada{alteradas.length > 1 ? 's' : ''})
            </Button>
          )}
        </div>
      </Card>

      {lista.length > 0 && (
        <Card className="divide-y divide-gray-100">
          {lista.map(s => {
            const e = edit[s.id] ?? { preco: String(s.preco).replace('.', ','), unidade: s.unidade };
            const mudou = alterado(s);
            return (
              <div key={s.id} className="flex flex-wrap items-center gap-2 p-3" data-testid="servico">
                <p className="min-w-40 flex-1 font-semibold text-gray-900">{s.nome}</p>
                <label className="sr-only" htmlFor={`sp-${s.id}`}>Preço de {s.nome}</label>
                <span className="text-sm text-gray-500">R$</span>
                <input id={`sp-${s.id}`} inputMode="decimal" disabled={somenteLeitura} value={e.preco} placeholder="0,00" className={`${campo} w-28`}
                  onChange={ev => setEdit(a => ({ ...a, [s.id]: { ...e, preco: ev.target.value } }))} />
                <select aria-label={`Unidade de ${s.nome}`} disabled={somenteLeitura} value={e.unidade} className={campo}
                  onChange={ev => setEdit(a => ({ ...a, [s.id]: { ...e, unidade: ev.target.value } }))}>
                  {[...new Set([...UNIDADES, s.unidade])].map(u => <option key={u} value={u}>{u}</option>)}
                </select>
                {!somenteLeitura && mudou && <Button size="sm" onClick={() => salvar(s)} data-testid="servico-salvar">Salvar</Button>}
                {!somenteLeitura && <button onClick={() => apagar(s)} aria-label={`Apagar ${s.nome}`} className="rounded-lg p-2 text-rose-600 hover:bg-rose-50"><Trash2 className="w-4 h-4" /></button>}
              </div>
            );
          })}
        </Card>
      )}

      {!somenteLeitura && (
        <form onSubmit={adicionar} className="flex flex-wrap items-end gap-2 rounded-2xl border border-gray-200 bg-white p-4">
          <div className="min-w-48 flex-1">
            <label htmlFor="srv-nome" className="mb-1 block text-sm font-semibold text-gray-700">Novo serviço</label>
            <input id="srv-nome" className={`${campo} w-full`} maxLength={80} placeholder="Ex.: Recreação com 2 recreadores" value={novo.nome} onChange={e => setNovo({ ...novo, nome: e.target.value })} />
          </div>
          <div>
            <label htmlFor="srv-preco" className="mb-1 block text-sm font-semibold text-gray-700">Preço (R$)</label>
            <input id="srv-preco" inputMode="decimal" className={`${campo} w-28`} placeholder="0,00" value={novo.preco} onChange={e => setNovo({ ...novo, preco: e.target.value })} />
          </div>
          <div>
            <label htmlFor="srv-un" className="mb-1 block text-sm font-semibold text-gray-700">Cobrado</label>
            <select id="srv-un" className={campo} value={novo.unidade} onChange={e => setNovo({ ...novo, unidade: e.target.value })}>{UNIDADES.map(u => <option key={u} value={u}>{u}</option>)}</select>
          </div>
          <Button type="submit" size="sm"><Plus className="w-4 h-4" /> Adicionar</Button>
        </form>
      )}
      {importando && <ImportarServicos empresaId={empresaId} existentes={lista} onClose={() => setImportando(false)} onSalvo={recarregar} />}
    </div>
  );
}
