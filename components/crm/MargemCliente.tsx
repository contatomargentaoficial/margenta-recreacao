'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Plus, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { formatCurrencyBR, formatDateBR } from '@/lib/utils';
import { STATUS, mensagemErroCrm, type Cliente, type Negocio } from '@/lib/crm';
import {
  CATEGORIAS_DESPESA, DESPESA_COLUNAS, detalheCusto, formatarMargem, festasDoCliente, margemDaFesta, normalizarCustoEquipe, totalDoCliente,
  type CategoriaDespesa, type CustoEquipe, type DespesaFesta, type MargemFesta,
} from '@/lib/margem';
import { Modal, campoClasse } from './Modal';

const num = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'));

/** Histórico de festas do cliente com receita x custo e margem. Só o dono vê (RLS no banco). */
export function MargemCliente({ empresaId, cliente, negocios, somenteLeitura, onClose, onSalvo }: {
  empresaId: string; cliente: Cliente; negocios: Negocio[]; somenteLeitura: boolean; onClose: () => void; onSalvo: () => void;
}) {
  const festas = useMemo(() => festasDoCliente(negocios, cliente.id), [negocios, cliente.id]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(false);
  const [despesas, setDespesas] = useState<DespesaFesta[]>([]);
  const [equipe, setEquipe] = useState<CustoEquipe[]>([]);
  const [percent, setPercent] = useState<number | null>(null);
  const [percentTxt, setPercentTxt] = useState('');
  const [deprPercent, setDeprPercent] = useState<number | null>(null);
  const [deprTxt, setDeprTxt] = useState('');
  const [nfLocal, setNfLocal] = useState<Record<string, boolean>>({});

  const buscar = useCallback(async () => {
    const ids = festas.map(n => n.id);
    const eventos = festas.map(n => n.evento_id).filter(Boolean) as string[];
    const [d, c, e] = await Promise.all([
      ids.length ? supabase.from('crm_despesas_festa').select(DESPESA_COLUNAS).in('negocio_id', ids) : Promise.resolve({ data: [], error: null }),
      supabase.from('crm_financeiro_config').select('imposto_nf_percent, depreciacao_percent').maybeSingle(),
      eventos.length ? supabase.rpc('equipe_custo_eventos', { p_eventos: eventos }) : Promise.resolve({ data: [], error: null }),
    ]);
    return { d, c, e };
  }, [festas]);
  const aplicar = useCallback((r: Awaited<ReturnType<typeof buscar>>) => {
    const { d, c, e } = r;
    if (d.error || c.error || e.error) { setErro(true); setCarregando(false); return; }
    setErro(false);
    setDespesas(((d.data as DespesaFesta[]) ?? []).map(x => ({ ...x, valor: Number(x.valor) })));
    setEquipe(normalizarCustoEquipe(e.data));
    const dp = (c.data as { depreciacao_percent: number | null } | null)?.depreciacao_percent;
    setDeprPercent(dp == null ? null : Number(dp));
    setDeprTxt(dp == null ? '' : String(dp).replace('.', ','));
    const p = (c.data as { imposto_nf_percent: number | null } | null)?.imposto_nf_percent;
    setPercent(p == null ? null : Number(p));
    setPercentTxt(p == null ? '' : String(p).replace('.', ','));
    setCarregando(false);
  }, []);
  const carregar = useCallback(async () => aplicar(await buscar()), [aplicar, buscar]);
  useEffect(() => {
    let vivo = true;
    buscar().then(r => { if (vivo) aplicar(r); });
    return () => { vivo = false; };
  }, [buscar, aplicar]);

  const linhas: MargemFesta[] = useMemo(() => festas.map(n => {
    const neg = n.id in nfLocal ? { ...n, nf_emitida: nfLocal[n.id] } : n;
    return margemDaFesta(neg, despesas, neg.evento_id ? equipe.find(x => x.evento_id === neg.evento_id) : undefined, percent, deprPercent);
  }), [festas, despesas, equipe, percent, deprPercent, nfLocal]);
  const total = useMemo(() => totalDoCliente(linhas), [linhas]);
  const detalhe = useMemo(() => detalheCusto(linhas), [linhas]);

  const salvarPercent = async () => {
    const t = percentTxt.trim();
    const v = t === '' ? null : num(t);
    if (v !== null && (!Number.isFinite(v) || v < 0 || v > 100)) { toast.error('O imposto é uma porcentagem de 0 a 100.'); return; }
    const { error } = await supabase.from('crm_financeiro_config').upsert({ empresa_id: empresaId, imposto_nf_percent: v, atualizado_em: new Date().toISOString() });
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível salvar o imposto.')); return; }
    setPercent(v);
    toast.success('Imposto salvo.');
  };

  const salvarDepr = async () => {
    const t = deprTxt.trim();
    const v = t === '' ? null : num(t);
    if (v !== null && (!Number.isFinite(v) || v < 0 || v > 100)) { toast.error('A depreciação é uma porcentagem de 0 a 100.'); return; }
    const { error } = await supabase.from('crm_financeiro_config').upsert({ empresa_id: empresaId, depreciacao_percent: v, atualizado_em: new Date().toISOString() });
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível salvar a depreciação.')); return; }
    setDeprPercent(v);
    toast.success('Depreciação salva.');
  };

  const marcarNf = async (n: Negocio, v: boolean) => {
    setNfLocal(x => ({ ...x, [n.id]: v }));
    const { error } = await supabase.from('crm_negocios').update({ nf_emitida: v }).eq('id', n.id);
    if (error) { setNfLocal(x => ({ ...x, [n.id]: !v })); toast.error(mensagemErroCrm(error, 'Não foi possível salvar.')); return; }
    onSalvo();
  };

  return (
    <Modal titulo={`Histórico e margem de ${cliente.nome}`} onClose={onClose} largo>
      <div className="space-y-5" data-testid="margem-cliente">
        <p className="rounded-lg bg-gray-50 p-3 text-xs text-gray-600">Custos e lucro aparecem só para você. A equipe e os recreadores não veem. Onde falta custo, mostramos “custo não informado” em vez de calcular uma margem falsa.</p>
        {carregando && <p className="text-sm text-gray-500">Carregando…</p>}
        {erro && <p className="text-sm text-rose-700" data-testid="margem-erro">Não foi possível carregar os custos. Tente de novo em instantes.</p>}
        {!carregando && !erro && <>
          <Totais total={total} detalhe={detalhe} />
          <div className="flex flex-wrap items-end gap-2 text-sm">
            <label className="font-semibold text-gray-700" htmlFor="mg-imposto">Imposto da nota fiscal (%)</label>
            <input id="mg-imposto" inputMode="decimal" value={percentTxt} onChange={e => setPercentTxt(e.target.value)} disabled={somenteLeitura} placeholder="ex.: 8" className={`${campoClasse} !w-24 !py-1.5`} />
            {!somenteLeitura && <Button type="button" size="sm" variant="secondary" onClick={salvarPercent} aria-label="Salvar imposto">Salvar</Button>}
            <span className="text-xs text-gray-500">Aplicado ao valor das festas marcadas com nota fiscal.</span>
          </div>
          <div className="flex flex-wrap items-end gap-2 text-sm">
            <label className="font-semibold text-gray-700" htmlFor="mg-depr">Depreciação (% por festa)</label>
            <input id="mg-depr" inputMode="decimal" value={deprTxt} onChange={e => setDeprTxt(e.target.value)} disabled={somenteLeitura} placeholder="ex.: 5" className={`${campoClasse} !w-24 !py-1.5`} />
            {!somenteLeitura && <Button type="button" size="sm" variant="secondary" onClick={salvarDepr} aria-label="Salvar depreciação">Salvar</Button>}
            <span className="text-xs text-gray-500">Aplicada ao valor de cada festa.</span>
          </div>
          {linhas.length === 0 && <p className="text-sm text-gray-500" data-testid="margem-vazio">Este cliente ainda não tem festa fechada ou realizada.</p>}
          {linhas.map(m => (
            <FestaMargem key={m.negocio.id} m={m} empresaId={empresaId} somenteLeitura={somenteLeitura} onMarcarNf={marcarNf}
              onMudou={async () => { await carregar(); onSalvo(); }} />
          ))}
        </>}
      </div>
    </Modal>
  );
}

function Totais({ total, detalhe }: { total: ReturnType<typeof totalDoCliente>; detalhe: ReturnType<typeof detalheCusto> }) {
  const [verCusto, setVerCusto] = useState(false);
  const card = (rotulo: string, valor: string, teste: string, dica?: string, aoClicar?: () => void) => (
    <div className="rounded-xl border border-gray-100 bg-gray-50 p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{rotulo}</p>
      {aoClicar
        ? <button type="button" onClick={aoClicar} aria-expanded={verCusto} data-testid={teste} title="Ver o que foi lançado como custo" className="mt-0.5 text-left text-lg font-bold text-indigo-700 underline decoration-dotted underline-offset-4 hover:text-indigo-900">{valor}</button>
        : <p className="mt-0.5 text-lg font-bold text-gray-900" data-testid={teste}>{valor}</p>}
      {dica && <p className="text-xs text-gray-500">{dica}</p>}
    </div>
  );
  return (
    <section aria-label="Total do cliente" className="space-y-2" data-testid="margem-total">
      <h3 className="font-bold text-gray-900">Total do cliente (festas realizadas)</h3>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {card('Receita', formatCurrencyBR(total.receita), 'total-receita', `${total.festas} ${total.festas === 1 ? 'festa' : 'festas'}`)}
        {card('Ticket médio', total.ticketMedio === null ? '—' : formatCurrencyBR(total.ticketMedio), 'total-ticket')}
        {card('Custo', total.comCusto > 0 ? formatCurrencyBR(total.custo) : 'não informado', 'total-custo', total.comCusto > 0 ? `${total.comCusto} de ${total.festas} com custo completo` : undefined, detalhe.festas.length > 0 ? () => setVerCusto(v => !v) : undefined)}
        {card('Lucro', total.lucro === null ? 'não informado' : `${formatCurrencyBR(total.lucro)} (${formatarMargem(total.margem)})`, 'total-lucro', total.comCusto > 0 && total.comCusto < total.festas ? 'só das festas com custo completo' : undefined)}
      </div>
      {verCusto && (
        <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 text-sm space-y-3" data-testid="custo-detalhe">
          <p className="font-semibold text-gray-900">O que foi lançado como custo</p>
          {detalhe.festas.map(f => (
            <div key={f.negocio.id} className="space-y-1" data-testid="custo-detalhe-festa">
              <p className="font-medium text-gray-800">{f.negocio.titulo}{f.negocio.data_evento ? ` · ${formatDateBR(f.negocio.data_evento)}` : ''}{!f.entra && <span className="text-xs font-normal text-amber-800"> · custo incompleto, fora do total</span>}</p>
              {f.itens.map((i, k) => (
                <div key={k} className="flex items-baseline justify-between gap-3 pl-3"><span className="text-gray-700">{i.rotulo}</span><span className="text-gray-900">{formatCurrencyBR(i.valor)}</span></div>
              ))}
              <div className="flex items-baseline justify-between gap-3 border-t border-indigo-100 pl-3 pt-1 font-semibold"><span>Custo da festa</span><span>{formatCurrencyBR(f.total)}</span></div>
            </div>
          ))}
          <div className="flex items-baseline justify-between gap-3 border-t border-indigo-200 pt-2 font-bold text-gray-900"><span>Total do custo</span><span data-testid="custo-detalhe-total">{formatCurrencyBR(detalhe.total)}</span></div>
        </div>
      )}
      {total.futuras > 0 && <p className="text-xs text-gray-600" data-testid="total-futuras">Festas futuras fechadas: {total.futuras} · {formatCurrencyBR(total.receitaFutura)} (previsão, fora do total).</p>}
    </section>
  );
}

function FestaMargem({ m, empresaId, somenteLeitura, onMarcarNf, onMudou }: {
  m: MargemFesta; empresaId: string; somenteLeitura: boolean; onMarcarNf: (n: Negocio, v: boolean) => void; onMudou: () => Promise<void>;
}) {
  const n = m.negocio;
  const [novo, setNovo] = useState(false);
  const [f, setF] = useState({ descricao: '', valor: '', data: '', categoria: 'outros' as CategoriaDespesa });
  const [salvando, setSalvando] = useState(false);

  const adicionar = async (e: React.FormEvent) => {
    e.preventDefault();
    const valor = num(f.valor);
    if (!f.descricao.trim()) { toast.error('Descreva a despesa.'); return; }
    if (!Number.isFinite(valor) || valor <= 0) { toast.error('Informe um valor maior que zero.'); return; }
    setSalvando(true);
    const { error } = await supabase.from('crm_despesas_festa').insert({
      empresa_id: empresaId, negocio_id: n.id, descricao: f.descricao.trim(), valor, data: f.data || null, categoria: f.categoria,
    });
    setSalvando(false);
    if (error) { toast.error(error.message?.includes('DESPESA_LIMITE') ? 'Limite de 60 despesas por festa.' : mensagemErroCrm(error, 'Não foi possível salvar a despesa.')); return; }
    setF({ descricao: '', valor: '', data: '', categoria: 'outros' });
    setNovo(false);
    await onMudou();
  };
  const apagar = async (d: DespesaFesta) => {
    const { error } = await supabase.from('crm_despesas_festa').delete().eq('id', d.id);
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível apagar.')); return; }
    await onMudou();
  };

  const linha = (rotulo: string, valor: string, extra?: string, teste?: string) => (
    <div className="flex items-baseline justify-between gap-3"><span className="text-gray-700">{rotulo}{extra && <span className="text-xs text-gray-500"> {extra}</span>}</span><span className="font-medium text-gray-900" data-testid={teste}>{valor}</span></div>
  );

  return (
    <section className="rounded-xl border border-gray-100 p-4 text-sm space-y-3" data-testid="margem-festa">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold text-gray-900">{n.titulo}</p>
        <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-700">{STATUS[n.status]}</span>
        <span className="text-gray-600">{n.data_evento ? formatDateBR(n.data_evento) : 'Sem data'}</span>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5" aria-label="Receita">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">O que o cliente pagou</p>
          {linha('Valor da festa', formatCurrencyBR(m.receita))}
          {n.sinal_valor > 0 && linha('Sinal', formatCurrencyBR(n.sinal_valor), n.sinal_pago ? '(pago)' : '(pendente)')}
          {linha('Já recebido', formatCurrencyBR(m.recebido), undefined, 'recebido')}
          {m.aReceber > 0 && linha('A receber', formatCurrencyBR(m.aReceber))}
        </div>
        <div className="space-y-1.5" aria-label="Despesas">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Despesas da festa</p>
          {m.equipe.qtd > 0
            ? linha('Equipe (cachê da escala)', formatCurrencyBR(m.equipe.total), m.equipe.aDefinir > 0 ? `· ${m.equipe.aDefinir} a definir` : `· ${m.equipe.qtd} ${m.equipe.qtd === 1 ? 'pessoa' : 'pessoas'}`, 'custo-equipe')
            : linha('Equipe (cachê da escala)', 'sem equipe na escala', undefined, 'custo-equipe')}
          {m.despesas.map(d => (
            <div key={d.id} className="flex items-baseline justify-between gap-2" data-testid="despesa">
              <span className="text-gray-700">{d.descricao} <span className="text-xs text-gray-500">· {CATEGORIAS_DESPESA[d.categoria]}{d.data ? ` · ${formatDateBR(d.data)}` : ''}</span></span>
              <span className="flex items-center gap-1 font-medium text-gray-900">{formatCurrencyBR(d.valor)}
                {!somenteLeitura && <button type="button" onClick={() => apagar(d)} aria-label={`Apagar despesa ${d.descricao}`} className="rounded p-1 text-rose-600 hover:bg-rose-50"><Trash2 className="h-3.5 w-3.5" /></button>}
              </span>
            </div>
          ))}
          <label className="flex items-center gap-2 pt-1 text-gray-700">
            <input type="checkbox" checked={n.nf_emitida} disabled={somenteLeitura} onChange={e => onMarcarNf(n, e.target.checked)} className="h-4 w-4" aria-label={`Nota fiscal emitida em ${n.titulo}`} /> Nota fiscal emitida
          </label>
          {m.imposto !== null && linha('Imposto da nota', formatCurrencyBR(m.imposto), undefined, 'custo-imposto')}
          {m.depreciacao !== null && linha('Depreciação', formatCurrencyBR(m.depreciacao), undefined, 'custo-depreciacao')}
          {!somenteLeitura && !novo && <Button type="button" size="sm" variant="outline" onClick={() => setNovo(true)}><Plus className="h-4 w-4" /> Despesa</Button>}
        </div>
      </div>

      {novo && (
        <form onSubmit={adicionar} className="grid gap-2 rounded-lg bg-gray-50 p-3 sm:grid-cols-4" data-testid="despesa-form">
          <input aria-label="Descrição da despesa" value={f.descricao} onChange={e => setF({ ...f, descricao: e.target.value })} maxLength={120} placeholder="Descrição" className={`${campoClasse} sm:col-span-2`} required />
          <input aria-label="Valor da despesa (R$)" inputMode="decimal" value={f.valor} onChange={e => setF({ ...f, valor: e.target.value })} placeholder="Valor (R$)" className={campoClasse} required />
          <input aria-label="Data da despesa" type="date" value={f.data} onChange={e => setF({ ...f, data: e.target.value })} className={campoClasse} />
          <select aria-label="Categoria da despesa" value={f.categoria} onChange={e => setF({ ...f, categoria: e.target.value as CategoriaDespesa })} className={`${campoClasse} sm:col-span-2`}>
            {(Object.keys(CATEGORIAS_DESPESA) as CategoriaDespesa[]).map(k => <option key={k} value={k}>{CATEGORIAS_DESPESA[k]}</option>)}
          </select>
          <div className="flex gap-2 sm:col-span-2 sm:justify-end">
            <Button type="button" size="sm" variant="secondary" onClick={() => setNovo(false)}>Cancelar</Button>
            <Button type="submit" size="sm" isLoading={salvando}>Salvar despesa</Button>
          </div>
        </form>
      )}

      <div className="rounded-lg bg-gray-50 p-3 space-y-1" data-testid="margem-resultado">
        {m.situacao === 'nao_informado' && <p className="font-semibold text-amber-800" data-testid="custo-nao-informado">Custo não informado. Lance as despesas desta festa para ver a margem.</p>}
        {m.situacao === 'incompleto' && <p className="font-semibold text-amber-800" data-testid="custo-incompleto">Custo incompleto ({m.avisos.join('; ')}). A margem aparece quando estiver completo.</p>}
        {m.situacao !== 'nao_informado' && linha('Custo total', formatCurrencyBR(m.custo), m.situacao === 'incompleto' ? '(parcial)' : undefined, 'custo-total')}
        {m.resultado !== null && <>
          {linha('Resultado', formatCurrencyBR(m.resultado), undefined, 'resultado')}
          {linha('Margem', formatarMargem(m.margem), undefined, 'margem')}
        </>}
      </div>
    </section>
  );
}
