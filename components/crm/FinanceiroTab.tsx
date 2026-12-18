'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Download } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { lerSalvo, gravarSalvo } from '@/lib/atualizar';
import { Button } from '@/components/ui/Button';
import { formatCurrencyBR, formatDateBR, hojeISO } from '@/lib/utils';
import { mensagemErroCrm, type Cliente, type Negocio } from '@/lib/crm';
import { DESPESA_COLUNAS, type DespesaFesta } from '@/lib/margem';
import type { LinhaCache } from '@/lib/equipe';
import {
  DESPESA_GERAL_COLUNAS, MESES, SOCIO_COLUNAS, normalizarSocios, MESES_LONGOS, folhaDoMes, normalizarGerais, percentualDaReceita, receitasDoMes, resumoAnual,
  type ConfigFinanceiro, type DespesaGeral, type Socio, type LinhaMes,
} from '@/lib/financeiro';
import { baixarArquivo, csvFolha, csvResumo } from '@/lib/exportar';
import { campoClasse } from './Modal';
import { FinDespesas } from './FinDespesas';
import { FinProLabore } from './FinProLabore';
import { Painel } from './Painel';

export type SubFinanceiro = 'painel' | 'resumo' | 'receitas' | 'despesas' | 'folha' | 'prolabore';
type Sub = SubFinanceiro;
const SUBS: [Sub, string][] = [['painel', 'Painel'], ['resumo', 'Resumo do ano'], ['receitas', 'Receitas'], ['despesas', 'Despesas'], ['folha', 'Folha'], ['prolabore', 'Pró-labore']];
const num = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'));
const paraTexto = (v: number | null) => (v === null ? '' : String(v).replace('.', ','));

/** Financeiro geral da empresa. SÓ O DONO vê (RLS no banco). Receitas vêm dos pagamentos das festas, sem cadastro próprio. */
export function FinanceiroTab({ empresaId, negocios, clientes, caches, somenteLeitura, subInicial = 'resumo' }: {
  empresaId: string; negocios: Negocio[]; clientes: Cliente[]; caches: LinhaCache[]; somenteLeitura: boolean; subInicial?: SubFinanceiro;
}) {
  const hoje = hojeISO();
  const anoAtual = Number(hoje.slice(0, 4));
  // Link direto (?aba=painel) manda; senão volta para a última sub-aba usada (F5 continua onde estava).
  const [sub, setSub] = useState<Sub>(() => (subInicial !== 'resumo' ? subInicial : lerSalvo<Sub>('crm.financeiro.sub', 'resumo')));
  useEffect(() => { gravarSalvo('crm.financeiro.sub', sub); }, [sub]);
  const [ano, setAno] = useState(anoAtual);
  const [mes, setMes] = useState(Number(hoje.slice(5, 7)) - 1);
  const [incluirFuturas, setIncluirFuturas] = useState(true);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(false);
  const [despesasFesta, setDespesasFesta] = useState<DespesaFesta[]>([]);
  const [gerais, setGerais] = useState<DespesaGeral[]>([]);
  const [config, setConfig] = useState<ConfigFinanceiro>({ imposto: null, depreciacao: null, proLaborePercent: null });
  const [socios, setSocios] = useState<Socio[]>([]);
  const [proTxt, setProTxt] = useState('');
  const [impostoTxt, setImpostoTxt] = useState('');
  const [deprTxt, setDeprTxt] = useState('');

  const buscar = useCallback(async () => {
    const [f, g, c, so] = await Promise.all([
      supabase.from('crm_despesas_festa').select(DESPESA_COLUNAS).limit(20000),
      supabase.from('crm_despesas_gerais').select(DESPESA_GERAL_COLUNAS).limit(2000),
      supabase.from('crm_financeiro_config').select('imposto_nf_percent, depreciacao_percent, pro_labore_percent').maybeSingle(),
      supabase.from('crm_socios').select(SOCIO_COLUNAS).order('criado_em').limit(20),
    ]);
    return { f, g, c, so };
  }, []);
  const aplicar = useCallback((r: Awaited<ReturnType<typeof buscar>>) => {
    const { f, g, c, so } = r;
    if (f.error || g.error || c.error || so.error) { setErro(true); setCarregando(false); return; }
    setErro(false);
    setDespesasFesta(((f.data as DespesaFesta[]) ?? []).map(x => ({ ...x, valor: Number(x.valor) })));
    setGerais(normalizarGerais(g.data));
    setSocios(normalizarSocios(so.data));
    const cfg = c.data as { imposto_nf_percent: number | null; depreciacao_percent: number | null; pro_labore_percent: number | null } | null;
    const proLaborePercent = cfg?.pro_labore_percent == null ? null : Number(cfg.pro_labore_percent);
    const imposto = cfg?.imposto_nf_percent == null ? null : Number(cfg.imposto_nf_percent);
    const depreciacao = cfg?.depreciacao_percent == null ? null : Number(cfg.depreciacao_percent);
    setConfig({ imposto, depreciacao, proLaborePercent });
    setImpostoTxt(paraTexto(imposto)); setDeprTxt(paraTexto(depreciacao)); setProTxt(paraTexto(proLaborePercent));
    setCarregando(false);
  }, []);
  const recarregar = useCallback(async () => aplicar(await buscar()), [aplicar, buscar]);
  useEffect(() => {
    let vivo = true;
    buscar().then(r => { if (vivo) aplicar(r); });
    return () => { vivo = false; };
  }, [buscar, aplicar]);

  const resumo = useMemo(() => resumoAnual({ ano, negocios, despesasFesta, gerais, caches, config, incluirFuturas, hoje }), [ano, negocios, despesasFesta, gerais, caches, config, incluirFuturas, hoje]);

  const salvarConfig = async () => {
    const lerNum = (t: string, max: number, nome: string): number | null | undefined => {
      const s = t.trim();
      if (s === '') return null;
      const v = num(s);
      if (!Number.isFinite(v) || v < 0 || v > max) { toast.error(`${nome}: informe um número entre 0 e ${max}.`); return undefined; }
      return v;
    };
    const imposto = lerNum(impostoTxt, 100, 'Imposto da nota');
    const depreciacao = lerNum(deprTxt, 100, 'Depreciação');
    if (imposto === undefined || depreciacao === undefined) return;
    const { error } = await supabase.from('crm_financeiro_config').upsert({ empresa_id: empresaId, imposto_nf_percent: imposto, depreciacao_percent: depreciacao, atualizado_em: new Date().toISOString() });
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível salvar.')); return; }
    setConfig(c => ({ ...c, imposto, depreciacao }));
    toast.success('Ajustes salvos.');
  };

  const salvarProPercent = async () => {
    const t = proTxt.trim();
    const v = t === '' ? null : num(t);
    if (v !== null && (!Number.isFinite(v) || v < 0 || v > 100)) { toast.error('O pró-labore é uma porcentagem de 0 a 100.'); return; }
    const { error } = await supabase.from('crm_financeiro_config').upsert({ empresa_id: empresaId, pro_labore_percent: v, atualizado_em: new Date().toISOString() });
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível salvar.')); return; }
    setConfig(c => ({ ...c, proLaborePercent: v }));
    toast.success('Pró-labore salvo.');
  };

  const anos = [anoAtual - 1, anoAtual, anoAtual + 1];
  return (
    <div className="space-y-4" data-testid="aba-financeiro">
      <p className="rounded-lg bg-gray-50 p-3 text-xs text-gray-600">Valores financeiros aparecem só para você. Tudo é contado no mês da data da festa (as despesas gerais, no mês de cada uma). Onde falta informação, aparece “não informado” em vez de um número inventado.</p>
      <div className="flex flex-wrap items-center gap-2">
        <nav className="flex gap-2 overflow-x-auto" aria-label="Financeiro">
          {SUBS.map(([id, r]) => (
            <button key={id} type="button" onClick={() => setSub(id)} aria-pressed={sub === id} data-testid={`fin-${id}`}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold ${sub === id ? 'bg-gray-900 text-white' : 'bg-white text-gray-700 border border-gray-200'}`}>{r}</button>
          ))}
        </nav>
        {sub !== 'painel' && <select aria-label="Ano" value={ano} onChange={e => setAno(Number(e.target.value))} className={`${campoClasse} !w-28 !py-1.5`}>{anos.map(a => <option key={a} value={a}>{a}</option>)}</select>}
        {sub !== 'resumo' && sub !== 'painel' && (
          <select aria-label="Mês" value={mes} onChange={e => setMes(Number(e.target.value))} className={`${campoClasse} !w-40 !py-1.5`}>{MESES_LONGOS.map((m, i) => <option key={m} value={i}>{m}</option>)}</select>
        )}
      </div>
      {sub === 'painel' && <Painel clientes={clientes} negocios={negocios} caches={caches} />}
      {sub !== 'painel' && carregando && <p className="text-sm text-gray-500">Carregando…</p>}
      {sub !== 'painel' && erro && <p className="text-sm text-rose-700" data-testid="fin-erro">Não foi possível carregar o financeiro. Tente de novo em instantes.</p>}
      {sub !== 'painel' && !carregando && !erro && <>
        {(sub === 'resumo' || sub === 'receitas' || sub === 'folha' || sub === 'prolabore') && (
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={incluirFuturas} onChange={e => setIncluirFuturas(e.target.checked)} className="h-4 w-4" data-testid="fin-futuras" /> Incluir festas fechadas que ainda vão acontecer (previsão)
          </label>
        )}
        {sub === 'resumo' && <Resumo r={resumo} ano={ano} impostoTxt={impostoTxt} setImpostoTxt={setImpostoTxt} deprTxt={deprTxt} setDeprTxt={setDeprTxt} salvarConfig={salvarConfig} somenteLeitura={somenteLeitura} />}
        {sub === 'receitas' && <Receitas negocios={negocios} clientes={clientes} ano={ano} mes={mes} incluirFuturas={incluirFuturas} />}
        {sub === 'despesas' && <FinDespesas empresaId={empresaId} ano={ano} mes={mes} gerais={gerais} despesasFesta={despesasFesta} negocios={negocios} somenteLeitura={somenteLeitura} onMudou={recarregar} />}
        {sub === 'prolabore' && <FinProLabore empresaId={empresaId} ano={ano} socios={socios} proLaborePercent={config.proLaborePercent} proLabore={resumo.total.proLabore} comissao={resumo.total.comissao}
          proTxt={proTxt} setProTxt={setProTxt} salvarPercent={salvarProPercent} somenteLeitura={somenteLeitura} onMudou={recarregar} />}
        {sub === 'folha' && <Folha caches={caches} ano={ano} mes={mes} incluirFuturas={incluirFuturas} hoje={hoje} />}
      </>}
    </div>
  );
}

const brl = (v: number) => formatCurrencyBR(v);

function Resumo({ r, ano, impostoTxt, setImpostoTxt, deprTxt, setDeprTxt, salvarConfig, somenteLeitura }: {
  r: ReturnType<typeof resumoAnual>; ano: number; impostoTxt: string; setImpostoTxt: (s: string) => void; deprTxt: string; setDeprTxt: (s: string) => void; salvarConfig: () => void; somenteLeitura: boolean;
}) {
  const todas = [...r.meses, r.total];
  type Linha = { id: string; rotulo: string; v: (l: LinhaMes) => number | null; semPct?: boolean; vazioTxt?: string; forte?: boolean; naoInformado?: (l: LinhaMes) => boolean };
  const linhas: Linha[] = [
    { id: 'receita', rotulo: 'Receita', v: l => l.receita, semPct: true },
    { id: 'despesa-festa', rotulo: 'Despesa de festa', v: l => l.despesaFesta },
    { id: 'folha', rotulo: 'Folha (cachê da equipe)', v: l => l.folha },
    { id: 'comissao', rotulo: 'Comissão', v: l => l.comissao },
    { id: 'gerais', rotulo: 'Despesas gerais', v: l => l.gerais },
    { id: 'nf', rotulo: 'NF a pagar (imposto da nota)', v: l => l.nf, naoInformado: l => l.avisos.some(a => a.includes('nota fiscal')) },
    { id: 'caixa', rotulo: 'Caixa / margem', v: l => l.caixa, forte: true },
    { id: 'depreciacao', rotulo: 'Depreciação', v: l => l.depreciacao, naoInformado: l => l.depreciacao === null },
    { id: 'prolabore', rotulo: 'Pró-labore', v: l => l.proLabore, naoInformado: l => l.proLabore === null },
    { id: 'saldo', rotulo: 'Saldo', v: l => l.saldo, forte: true },
  ];
  const parcial = (l: LinhaMes) => l.avisos.length > 0;
  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="min-w-full text-sm" data-testid="resumo-tabela">
          <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
            <tr><th className="sticky left-0 bg-gray-50 p-2 text-left">{ano}</th>{todas.map(l => <th key={l.mes} className="p-2 text-right">{l.mes < 0 ? 'Total' : MESES[l.mes]}</th>)}</tr>
          </thead>
          <tbody>
            {linhas.map(li => (
              <tr key={li.id} className={`border-t border-gray-100 ${li.forte ? 'font-bold' : ''}`} data-testid={`resumo-${li.id}`}>
                <th scope="row" className="sticky left-0 bg-white p-2 text-left font-medium text-gray-700">{li.rotulo}</th>
                {todas.map(l => {
                  const v = li.v(l);
                  const sem = li.naoInformado?.(l) ?? false;
                  const pct = !li.semPct && v !== null && !sem ? percentualDaReceita(v, l.receita) : null;
                  return (
                    <td key={l.mes} className="whitespace-nowrap p-2 text-right align-top text-gray-900" data-testid={`resumo-${li.id}-${l.mes}`}>
                      {sem ? <span className="text-xs font-normal text-amber-700">não informado</span> : v === null ? '—' : brl(v)}
                      {(li.id === 'caixa' || li.id === 'saldo') && parcial(l) && !sem && <span className="block text-[10px] font-normal text-amber-700">parcial</span>}
                      {pct !== null && <span className="block text-[10px] font-normal text-gray-500">{pct.toLocaleString('pt-BR')}%</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {r.total.avisos.length > 0 && (
        <div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900" data-testid="resumo-avisos">
          <p className="font-semibold">Resultado parcial, pois falta informação:</p>
          <ul className="list-disc pl-5">{r.total.avisos.map(a => <li key={a}>{a}</li>)}</ul>
        </div>
      )}
      <p className="text-xs text-gray-500">A porcentagem abaixo de cada valor é a parte da receita do mês. “NF a pagar” é o imposto das festas do mês marcadas com nota fiscal (a marcação fica na margem do cliente). “Depreciação” é a porcentagem informada abaixo aplicada ao valor de cada festa do mês.</p>
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-gray-200 bg-white p-3 text-sm" data-testid="fin-ajustes">
        <label className="font-semibold text-gray-700">Imposto da nota fiscal (%)
          <input inputMode="decimal" value={impostoTxt} onChange={e => setImpostoTxt(e.target.value)} disabled={somenteLeitura} placeholder="ex.: 8" aria-label="Imposto da nota fiscal (%)" className={`${campoClasse} mt-1 !w-28 !py-1.5`} />
        </label>
        <label className="font-semibold text-gray-700">Depreciação (% por festa)
          <input inputMode="decimal" value={deprTxt} onChange={e => setDeprTxt(e.target.value)} disabled={somenteLeitura} placeholder="ex.: 5" aria-label="Depreciação (% por festa)" className={`${campoClasse} mt-1 !w-28 !py-1.5`} />
        </label>
        {!somenteLeitura && <Button size="sm" variant="secondary" onClick={salvarConfig}>Salvar ajustes</Button>}
        <Button size="sm" variant="secondary" onClick={() => baixarArquivo(`resumo-financeiro-${ano}.csv`, csvResumo(r.meses, r.total))} data-testid="fin-exportar-resumo"><Download className="h-4 w-4" /> Exportar o resumo</Button>
      </div>
    </div>
  );
}

function Receitas({ negocios, clientes, ano, mes, incluirFuturas }: { negocios: Negocio[]; clientes: Cliente[]; ano: number; mes: number; incluirFuturas: boolean }) {
  const nome = useMemo(() => new Map(clientes.map(c => [c.id, c.nome])), [clientes]);
  const linhas = useMemo(() => receitasDoMes(negocios, ano, mes, incluirFuturas), [negocios, ano, mes, incluirFuturas]);
  const total = linhas.reduce((s, l) => s + l.negocio.valor, 0);
  const rec = linhas.reduce((s, l) => s + l.recebido, 0);
  return (
    <div className="space-y-3" data-testid="receitas-conteudo">
      <p className="text-sm text-gray-700">{MESES_LONGOS[mes]} de {ano}: {linhas.length} {linhas.length === 1 ? 'festa' : 'festas'} · valor <strong>{brl(total)}</strong> · recebido <strong>{brl(rec)}</strong> · a receber <strong>{brl(Math.max(total - rec, 0))}</strong></p>
      <p className="text-xs text-gray-500">As receitas vêm automáticas dos pagamentos das festas (sinal e parcelas marcados no funil). Não há cadastro separado.</p>
      {linhas.length === 0 && <p className="text-sm text-gray-500" data-testid="receitas-vazio">Nenhuma festa neste mês.</p>}
      <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
        {linhas.map(({ negocio: n, recebido, aReceber }) => (
          <li key={n.id} className="grid gap-1 p-3 text-sm sm:grid-cols-[1fr_auto_auto_auto] sm:items-center sm:gap-4" data-testid="receita-linha">
            <div className="min-w-0"><p className="font-semibold text-gray-900">{n.titulo}</p><p className="text-xs text-gray-500">{nome.get(n.cliente_id) ?? ''} · {n.data_evento ? formatDateBR(n.data_evento) : ''}</p></div>
            <span className="text-gray-900">{brl(n.valor)}</span>
            <span className="text-emerald-700">recebido {brl(recebido)}</span>
            <span className={aReceber > 0 ? 'text-amber-700' : 'text-gray-500'}>{aReceber > 0 ? `a receber ${brl(aReceber)}` : 'quitado'}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const ROTULO_PAGTO = { pago: 'Pago', pendente: 'Pendente', parcial: 'Parcialmente pago' } as const;

function Folha({ caches, ano, mes, incluirFuturas, hoje }: { caches: LinhaCache[]; ano: number; mes: number; incluirFuturas: boolean; hoje: string }) {
  const grupos = useMemo(() => folhaDoMes(caches.filter(l => incluirFuturas || l.data_evento <= hoje), ano, mes), [caches, ano, mes, incluirFuturas, hoje]);
  const total = grupos.reduce((s, g) => s + g.total, 0);
  return (
    <div className="space-y-3" data-testid="folha-conteudo">
      <p className="text-sm text-gray-700">{MESES_LONGOS[mes]} de {ano}: {grupos.length} {grupos.length === 1 ? 'recreador' : 'recreadores'} · total <strong data-testid="folha-total">{brl(total)}</strong></p>
      <p className="text-xs text-gray-500">Cachê da escala, no mês da festa. Cachê “a combinar” sem valor definido não entra no total. Para marcar o pagamento, use a aba Equipe. A escala guarda festas dos últimos 13 meses.</p>
      {grupos.length === 0 && <p className="text-sm text-gray-500" data-testid="folha-vazio">Nenhum recreador na escala neste mês.</p>}
      {grupos.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500"><tr><th className="p-2 text-left">Recreador</th><th className="p-2 text-right">Festas</th><th className="p-2 text-right">Total do mês</th><th className="p-2 text-left">Situação</th></tr></thead>
            <tbody>
              {grupos.map(g => (
                <tr key={g.profissional_id} className="border-t border-gray-100" data-testid="folha-linha">
                  <td className="p-2 font-medium text-gray-900">{g.nome}</td>
                  <td className="p-2 text-right">{g.festas}</td>
                  <td className="p-2 text-right">{brl(g.total)}{g.qtdADefinir > 0 && <span className="block text-[10px] text-amber-700">{g.qtdADefinir} a definir</span>}</td>
                  <td className="p-2">{ROTULO_PAGTO[g.situacaoPagto]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {grupos.length > 0 && <Button size="sm" variant="secondary" onClick={() => baixarArquivo(`folha-${ano}-${String(mes + 1).padStart(2, '0')}.csv`, csvFolha(grupos))} data-testid="folha-exportar"><Download className="h-4 w-4" /> Exportar folha do mês</Button>}
    </div>
  );
}
