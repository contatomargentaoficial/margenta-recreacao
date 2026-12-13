'use client';

import { useEffect, useMemo, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatDateBR } from '@/lib/utils';
import { SeloVerificado } from '@/components/FotoRecreador';

interface Empresa {
  id: string; nome: string; responsavel: string; email: string;
  status: 'teste' | 'ativa' | 'atrasada' | 'cancelada'; valor: number;
  proximo_vencimento: string | null; eventos: number; equipe: number; criado_em: string; ultimo_acesso: string | null;
}
interface Recreador {
  id: string; nome: string; email: string; verificado: boolean; talentos: string[]; aberto_rede: boolean;
  convites: number; aceitos: number; criado_em: string; ultimo_acesso: string | null;
}
interface Resumo {
  dias: number;
  totais: { empresas: number; recreadores: number };
  cadastros: { dia: string; empresas: number; recreadores: number }[];
  empresas_por_status: Record<string, number>;
  recreadores_verificacao: { verificados: number; nao_verificados: number };
  recreadores_por_talento: { talento: string; total: number }[];
  convites_por_status: Record<string, number>;
}

const STATUS: Record<string, { texto: string; cor: string; barra: string }> = {
  teste: { texto: 'Teste', cor: 'bg-gray-100 text-gray-800', barra: 'bg-gray-400' },
  ativa: { texto: 'Ativa', cor: 'bg-emerald-100 text-emerald-800', barra: 'bg-emerald-500' },
  atrasada: { texto: 'Atrasada', cor: 'bg-rose-100 text-rose-800', barra: 'bg-rose-500' },
  cancelada: { texto: 'Cancelada', cor: 'bg-gray-200 text-gray-700', barra: 'bg-gray-500' },
};
const CONVITE: Record<string, { texto: string; barra: string }> = {
  pendente: { texto: 'Pendentes', barra: 'bg-amber-400' },
  confirmado: { texto: 'Aceitos', barra: 'bg-emerald-500' },
  recusado: { texto: 'Recusados', barra: 'bg-rose-400' },
};

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const dataHora = (iso: string | null) => (iso ? formatDateBR(iso.slice(0, 10)) : '—');

/** Barras horizontais simples (sem biblioteca). Com 0 no total, mostra aviso de vazio. */
function Barras({ itens, titulo }: { itens: { rotulo: string; valor: number; cor: string }[]; titulo: string }) {
  const max = Math.max(1, ...itens.map(i => i.valor));
  const total = itens.reduce((n, i) => n + i.valor, 0);
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <h3 className="mb-3 text-sm font-bold text-gray-900">{titulo}</h3>
      {total === 0 ? <p className="text-sm text-gray-500">Sem dados ainda.</p> : (
        <ul className="space-y-2">
          {itens.map(i => (
            <li key={i.rotulo} className="text-sm">
              <div className="mb-0.5 flex justify-between text-gray-700"><span>{i.rotulo}</span><span className="font-semibold">{i.valor}</span></div>
              <div className="h-2.5 rounded-full bg-gray-100" aria-hidden>
                <div className={`h-2.5 rounded-full ${i.cor}`} style={{ width: `${(i.valor / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Colunas por dia: empresas (índigo) e recreadores (rosa). Eixo fixo, funciona com 0 ou 1 cadastro. */
function SerieCadastros({ dados, dias }: { dados: Resumo['cadastros']; dias: number }) {
  const max = Math.max(1, ...dados.map(d => d.empresas + d.recreadores));
  const total = dados.reduce((n, d) => n + d.empresas + d.recreadores, 0);
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4" data-testid="grafico-cadastros">
      <h3 className="mb-1 text-sm font-bold text-gray-900">Cadastros por dia (últimos {dias} dias)</h3>
      <p className="mb-3 text-xs text-gray-500">
        <span className="mr-3"><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-indigo-500" />Empresas</span>
        <span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-pink-500" />Recreadores</span>
      </p>
      {total === 0 ? <p className="text-sm text-gray-500">Nenhum cadastro neste período.</p> : (
        <div className="flex h-32 items-end gap-px" role="img" aria-label={`${total} cadastros nos últimos ${dias} dias`}>
          {dados.map(d => (
            <div key={d.dia} className="flex h-full min-w-0 flex-1 flex-col justify-end"
              title={`${formatDateBR(d.dia)}: ${d.empresas} empresa(s), ${d.recreadores} recreador(es)`}>
              <div className="bg-pink-500" style={{ height: `${(d.recreadores / max) * 100}%` }} />
              <div className="bg-indigo-500" style={{ height: `${(d.empresas / max) * 100}%` }} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Admin: contas cadastradas, separadas em Empresas e Recreadores, em lista ou em gráficos. */
export function AdminContas() {
  const [tipo, setTipo] = useState<'empresa' | 'recreador'>('empresa');
  const [modo, setModo] = useState<'lista' | 'grafico'>('lista');
  const [empresas, setEmpresas] = useState<Empresa[] | null>(null);
  const [recreadores, setRecreadores] = useState<Recreador[] | null>(null);
  const [resumo, setResumo] = useState<Resumo | null>(null);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState('todos');
  const [dias, setDias] = useState(30);

  useEffect(() => {
    let vivo = true;
    Promise.all([
      supabase.rpc('admin_listar_contas', { p_tipo: 'empresa' }),
      supabase.rpc('admin_listar_contas', { p_tipo: 'recreador' }),
    ]).then(([e, r]) => {
      if (!vivo) return;
      if (e.error || r.error) { setErro('Não foi possível carregar as contas.'); return; }
      setEmpresas((e.data ?? []) as Empresa[]);
      setRecreadores((r.data ?? []) as Recreador[]);
    });
    return () => { vivo = false; };
  }, []);

  useEffect(() => {
    let vivo = true;
    supabase.rpc('admin_resumo_contas', { p_dias: dias }).then(({ data, error }) => {
      if (!vivo) return;
      if (error) { setErro('Não foi possível carregar os gráficos.'); return; }
      setResumo(data as Resumo);
    });
    return () => { vivo = false; };
  }, [dias]);

  const trocarTipo = (t: 'empresa' | 'recreador') => { setTipo(t); setFiltro('todos'); setBusca(''); };

  const empresasVis = useMemo(() => (empresas ?? []).filter(e =>
    (filtro === 'todos' || e.status === filtro) &&
    norm(`${e.nome} ${e.responsavel} ${e.email}`).includes(norm(busca.trim()))), [empresas, filtro, busca]);
  const recreadoresVis = useMemo(() => (recreadores ?? []).filter(r =>
    (filtro === 'todos' || (filtro === 'verificado' ? r.verificado : !r.verificado)) &&
    norm(`${r.nome} ${r.email} ${r.talentos.join(' ')}`).includes(norm(busca.trim()))), [recreadores, filtro, busca]);

  if (!empresas || !recreadores) {
    return erro
      ? <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700" role="alert">{erro}</p>
      : <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-indigo-600" /></div>;
  }

  const aba = (ativo: boolean) => `rounded-lg px-3 py-1.5 text-sm font-semibold ${ativo ? 'bg-gray-900 text-white' : 'bg-white text-gray-700 border border-gray-200'}`;
  const filtros = tipo === 'empresa'
    ? [['todos', 'Todas'], ['teste', 'Teste'], ['ativa', 'Ativas'], ['atrasada', 'Atrasadas'], ['cancelada', 'Canceladas']]
    : [['todos', 'Todos'], ['verificado', 'Verificados'], ['nao', 'Não verificados']];

  return (
    <section className="space-y-4" data-testid="admin-contas">
      {erro && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700" role="alert">{erro}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2" role="tablist" aria-label="Tipo de conta">
          <button role="tab" aria-selected={tipo === 'empresa'} className={aba(tipo === 'empresa')} onClick={() => trocarTipo('empresa')}>Empresas ({empresas.length})</button>
          <button role="tab" aria-selected={tipo === 'recreador'} className={aba(tipo === 'recreador')} onClick={() => trocarTipo('recreador')}>Recreadores ({recreadores.length})</button>
        </div>
        <div className="flex gap-2" role="group" aria-label="Forma de ver">
          <button aria-pressed={modo === 'lista'} className={aba(modo === 'lista')} onClick={() => setModo('lista')}>Lista</button>
          <button aria-pressed={modo === 'grafico'} className={aba(modo === 'grafico')} onClick={() => setModo('grafico')}>Gráficos</button>
        </div>
      </div>

      {modo === 'lista' ? (
        <>
          <div className="flex flex-col gap-2 sm:flex-row">
            <label className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
              <input value={busca} onChange={e => setBusca(e.target.value)} aria-label="Buscar conta"
                placeholder={tipo === 'empresa' ? 'Buscar por nome ou e-mail' : 'Buscar por nome, e-mail ou talento'}
                className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm" />
            </label>
            <select value={filtro} onChange={e => setFiltro(e.target.value)} aria-label="Filtrar"
              className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm">
              {filtros.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </div>

          {tipo === 'empresa' ? (
            <div className="space-y-2" data-testid="lista-empresas">
              {empresasVis.length === 0 && <p className="py-10 text-center text-sm text-gray-500">Nenhuma empresa encontrada.</p>}
              {empresasVis.map(e => (
                <div key={e.id} className="rounded-xl border border-gray-200 bg-white p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-gray-900">{e.nome}</p>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${STATUS[e.status].cor}`}>{STATUS[e.status].texto}</span>
                  </div>
                  <p className="text-gray-600">{e.responsavel} · {e.email}</p>
                  <p className="mt-1 text-xs text-gray-500">
                    {e.eventos} evento{e.eventos === 1 ? '' : 's'} · {e.equipe} na equipe · cadastro {dataHora(e.criado_em)} · último acesso {dataHora(e.ultimo_acesso)}
                    {e.proximo_vencimento && ` · pago até ${formatDateBR(e.proximo_vencimento)}`}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-2" data-testid="lista-recreadores">
              {recreadoresVis.length === 0 && <p className="py-10 text-center text-sm text-gray-500">Nenhum recreador encontrado.</p>}
              {recreadoresVis.map(r => (
                <div key={r.id} className="rounded-xl border border-gray-200 bg-white p-4 text-sm">
                  <p className="font-bold text-gray-900">{r.nome} {r.verificado && <SeloVerificado />}</p>
                  <p className="text-gray-600">{r.email}</p>
                  <p className="mt-1 text-xs text-gray-500">
                    {r.talentos.length ? r.talentos.join(', ') : 'Sem talentos'} · {r.aceitos}/{r.convites} convites aceitos
                    · {r.aberto_rede ? 'aberto à rede' : 'só da equipe'} · cadastro {dataHora(r.criado_em)} · último acesso {dataHora(r.ultimo_acesso)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="space-y-3" data-testid="graficos-contas">
          {!resumo ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-indigo-600" /></div> : (
            <>
              <div className="flex items-center justify-end gap-2 text-sm">
                <label htmlFor="periodo" className="text-gray-600">Período</label>
                <select id="periodo" value={dias} onChange={e => setDias(Number(e.target.value))} className="rounded-lg border border-gray-200 bg-white px-2 py-1">
                  <option value={7}>7 dias</option><option value={30}>30 dias</option><option value={90}>90 dias</option>
                </select>
              </div>
              <SerieCadastros dados={resumo.cadastros} dias={resumo.dias} />
              {tipo === 'empresa' ? (
                <Barras titulo="Empresas por situação da assinatura"
                  itens={Object.keys(STATUS).map(s => ({ rotulo: STATUS[s].texto, valor: resumo.empresas_por_status[s] ?? 0, cor: STATUS[s].barra }))} />
              ) : (
                <>
                  <Barras titulo="Verificados e não verificados" itens={[
                    { rotulo: 'Verificados', valor: resumo.recreadores_verificacao.verificados, cor: 'bg-emerald-500' },
                    { rotulo: 'Não verificados', valor: resumo.recreadores_verificacao.nao_verificados, cor: 'bg-gray-400' }]} />
                  <Barras titulo="Recreadores por talento (top 8)"
                    itens={resumo.recreadores_por_talento.map(t => ({ rotulo: t.talento, valor: Number(t.total), cor: 'bg-indigo-500' }))} />
                  <Barras titulo="Convites enviados aos recreadores"
                    itens={Object.keys(CONVITE).map(s => ({ rotulo: CONVITE[s].texto, valor: resumo.convites_por_status[s] ?? 0, cor: CONVITE[s].barra }))} />
                </>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
