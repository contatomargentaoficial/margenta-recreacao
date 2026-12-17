'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Bookmark, Filter, Trash2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { FILTROS_VAZIOS, filtrosAtivos, lerFiltros, type Filtros } from '@/lib/busca';
import { CONDICOES, ORIGENS, ORIGENS_AUTOMATICAS, SEGMENTOS, SERVICOS, STATUS, mensagemErroCrm, type Origem, type StatusNegocio } from '@/lib/crm';
import { FAIXAS_ETARIAS } from '@/lib/ficha';
import { campoClasse } from './Modal';

interface Salvo { id: string; nome: string; filtros: Filtros }
const rotulo = 'block text-xs font-semibold text-gray-600 mb-1';

export function FiltrosClientes({ empresaId, filtros, setFiltros, cidades, faixas, pagamentos, total, somenteLeitura }: {
  empresaId: string; filtros: Filtros; setFiltros: (f: Filtros) => void; cidades: string[]; faixas: string[]; pagamentos: string[];
  total: number; somenteLeitura: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [salvos, setSalvos] = useState<Salvo[]>([]);
  const [nome, setNome] = useState('');
  const ativos = filtrosAtivos(filtros);
  const set = <K extends keyof Filtros>(k: K, v: Filtros[K]) => setFiltros({ ...filtros, [k]: v });

  const carregar = async () => {
    const { data } = await supabase.from('crm_filtros').select('id, nome, filtros').order('nome').limit(50);
    return ((data ?? []) as { id: string; nome: string; filtros: unknown }[]).map(r => ({ id: r.id, nome: r.nome, filtros: lerFiltros(r.filtros) }));
  };
  useEffect(() => {
    let vivo = true;
    carregar().then(l => { if (vivo) setSalvos(l); });
    return () => { vivo = false; };
  }, []);

  const salvar = async () => {
    if (!nome.trim()) { toast.error('Dê um nome para guardar este filtro.'); return; }
    const { texto: _t, ...resto } = filtros; // o texto digitado não entra: o filtro guarda só as escolhas
    void _t;
    const { error } = await supabase.from('crm_filtros').insert({ empresa_id: empresaId, nome: nome.trim(), filtros: resto });
    if (error) {
      toast.error(error.message?.includes('crm_filtros_empresa_id_nome_key') ? 'Já existe um filtro com esse nome.'
        : error.message?.includes('CRM_LIMITE_FILTROS') ? 'Limite de 50 filtros salvos.' : mensagemErroCrm(error, 'Não foi possível guardar o filtro.'));
      return;
    }
    toast.success('Filtro guardado.');
    setNome('');
    setSalvos(await carregar());
  };
  const apagar = async (s: Salvo) => {
    const { error } = await supabase.from('crm_filtros').delete().eq('id', s.id);
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível apagar o filtro.')); return; }
    setSalvos(l => l.filter(x => x.id !== s.id));
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => setAberto(a => !a)} aria-expanded={aberto} data-testid="filtros-abrir">
          <Filter className="w-4 h-4" /> Filtros{ativos > 0 && <span className="ml-1 rounded-full bg-indigo-600 px-1.5 text-xs text-white" data-testid="filtros-contagem">{ativos}</span>}
        </Button>
        {salvos.map(s => (
          <span key={s.id} className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 text-sm text-indigo-800" data-testid="filtro-salvo">
            <button type="button" onClick={() => { setFiltros({ ...s.filtros, texto: filtros.texto }); setAberto(true); }} className="pl-3 pr-2 py-1 font-semibold">{s.nome}</button>
            {!somenteLeitura && <button type="button" onClick={() => apagar(s)} aria-label={`Apagar o filtro ${s.nome}`} className="pr-2 text-indigo-500 hover:text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>}
          </span>
        ))}
        {(ativos > 0 || filtros.texto) && (
          <button type="button" onClick={() => setFiltros(FILTROS_VAZIOS)} className="inline-flex items-center gap-1 text-sm font-semibold text-gray-600 hover:text-gray-900"><X className="w-4 h-4" /> Limpar</button>
        )}
        <span className="ml-auto text-sm text-gray-500" aria-live="polite" data-testid="filtros-total">{total} cliente(s)</span>
      </div>

      {aberto && (
        <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-4" data-testid="filtros-painel">
          <fieldset className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <legend className="mb-2 text-sm font-bold text-gray-900">Cliente</legend>
            <div><label htmlFor="f-origem" className={rotulo}>Origem</label>
              <select id="f-origem" value={filtros.origem} onChange={e => set('origem', e.target.value as Origem | '')} className={campoClasse}>
                <option value="">Todas</option>
                {(Object.keys(ORIGENS) as Origem[]).map(o => <option key={o} value={o}>{ORIGENS[o]}{ORIGENS_AUTOMATICAS.includes(o) ? ' (automática)' : ''}</option>)}
              </select></div>
            <div><label htmlFor="f-cidade" className={rotulo}>Cidade</label>
              <select id="f-cidade" value={filtros.cidade} onChange={e => set('cidade', e.target.value)} className={campoClasse}>
                <option value="">Todas</option>
                {cidades.map(c => <option key={c} value={c}>{c}</option>)}
              </select></div>
            <div><label htmlFor="f-bairro" className={rotulo}>Bairro</label>
              <input id="f-bairro" value={filtros.bairro} onChange={e => set('bairro', e.target.value)} className={campoClasse} /></div>
            <div><label htmlFor="f-faixa" className={rotulo}>Faixa etária</label>
              <select id="f-faixa" value={filtros.faixa_etaria} onChange={e => set('faixa_etaria', e.target.value)} className={campoClasse}>
                <option value="">Todas</option>
                {[...new Set([...FAIXAS_ETARIAS, ...faixas])].map(x => <option key={x} value={x}>{x}</option>)}
              </select></div>
            <div><label htmlFor="f-ficha" className={rotulo}>Ficha</label>
              <select id="f-ficha" value={filtros.ficha} onChange={e => set('ficha', e.target.value as Filtros['ficha'])} className={campoClasse}>
                <option value="">Todas</option><option value="completa">Completa</option><option value="pendente">Pendente</option>
              </select></div>
          </fieldset>

          <fieldset className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <legend className="mb-2 text-sm font-bold text-gray-900">Festa <span className="font-normal text-gray-500">(o cliente tem uma festa que cumpra tudo isto)</span></legend>
            <div><label htmlFor="f-status" className={rotulo}>Situação</label>
              <select id="f-status" value={filtros.status} onChange={e => set('status', e.target.value as StatusNegocio | '')} className={campoClasse}>
                <option value="">Todas</option>
                {(Object.keys(STATUS) as StatusNegocio[]).map(s => <option key={s} value={s}>{STATUS[s]}</option>)}
              </select></div>
            <div><label htmlFor="f-segmento" className={rotulo}>Segmento</label>
              <select id="f-segmento" value={filtros.segmento} onChange={e => set('segmento', e.target.value)} className={campoClasse}>
                <option value="">Todos</option>
                {SEGMENTOS.map(s => <option key={s} value={s}>{s}</option>)}
              </select></div>
            <div><label htmlFor="f-servico" className={rotulo}>Serviço</label>
              <select id="f-servico" value={filtros.servico} onChange={e => set('servico', e.target.value)} className={campoClasse}>
                <option value="">Todos</option>
                {SERVICOS.map(s => <option key={s} value={s}>{s}</option>)}
              </select></div>
            <div><label htmlFor="f-tema" className={rotulo}>Tema</label>
              <input id="f-tema" value={filtros.tema} onChange={e => set('tema', e.target.value)} className={campoClasse} /></div>
            <div><label htmlFor="f-pagto" className={rotulo}>Condição de pagamento</label>
              <select id="f-pagto" value={filtros.pagamento} onChange={e => set('pagamento', e.target.value)} className={campoClasse}>
                <option value="">Todas</option>
                {[...new Set([...CONDICOES, ...pagamentos])].map(x => <option key={x} value={x}>{x}</option>)}
              </select></div>
            <div><label htmlFor="f-de" className={rotulo}>Data de</label>
              <input id="f-de" type="date" value={filtros.data_de} onChange={e => set('data_de', e.target.value)} className={campoClasse} /></div>
            <div><label htmlFor="f-ate" className={rotulo}>Data até</label>
              <input id="f-ate" type="date" value={filtros.data_ate} onChange={e => set('data_ate', e.target.value)} className={campoClasse} /></div>
            <div><label htmlFor="f-nota" className={rotulo}>Nota mínima</label>
              <select id="f-nota" value={filtros.nota_min} onChange={e => set('nota_min', e.target.value)} className={campoClasse}>
                <option value="">Qualquer</option>
                {[1, 2, 3, 4, 5].map(n => <option key={n} value={String(n)}>{n} {n === 1 ? 'estrela' : 'estrelas'} ou mais</option>)}
              </select></div>
            <div><label htmlFor="f-vmin" className={rotulo}>Valor mínimo (R$)</label>
              <input id="f-vmin" inputMode="decimal" value={filtros.valor_min} onChange={e => set('valor_min', e.target.value)} className={campoClasse} /></div>
            <div><label htmlFor="f-vmax" className={rotulo}>Valor máximo (R$)</label>
              <input id="f-vmax" inputMode="decimal" value={filtros.valor_max} onChange={e => set('valor_max', e.target.value)} className={campoClasse} /></div>
          </fieldset>

          {!somenteLeitura && ativos > 0 && (
            <div className="flex flex-wrap items-end gap-2 border-t border-gray-100 pt-3">
              <div className="flex-1 min-w-48"><label htmlFor="f-nome" className={rotulo}>Guardar este filtro como</label>
                <input id="f-nome" value={nome} onChange={e => setNome(e.target.value)} maxLength={60} placeholder="Ex.: Aniversários nota 5" className={campoClasse} /></div>
              <Button type="button" size="sm" variant="outline" onClick={salvar}><Bookmark className="w-4 h-4" /> Guardar filtro</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
