'use client';

import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { buscarTalentos, criarTalento, TALENTOS_PADRAO } from '@/lib/talentos';
import { Button } from '@/components/ui/Button';

/** Uma linha da tabela do evento: quantidade - talento - cachê por pessoa. */
export interface Funcao { key: string; qtd: string; talento: string; cache: string; combinar: boolean }

let contador = 0;
export const novaFuncao = (parcial: Partial<Funcao> = {}): Funcao => ({ key: `f${++contador}`, qtd: '1', talento: '', cache: '', combinar: false, ...parcial });

const NOVO = '__novo__';
const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const campo = 'rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-base font-semibold text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500';

/** Total de vagas e custo (quantidade x cachê) de uma lista de funções. */
export function totais(funcoes: Funcao[]) {
  let vagas = 0; let custo = 0; let combinar = 0;
  for (const f of funcoes) {
    const q = Math.floor(Number(f.qtd)); const c = Number(f.cache);
    if (q >= 1) { vagas += q; if (f.combinar) combinar += q; else if (c > 0) custo += q * c; }
  }
  return { vagas, custo, combinar };
}

/** Tabela interativa: "2 - Mágicos - 200,00 / 3 - Garçom - 120,00 ...". */
export function FuncoesEvento({ value, onChange }: { value: Funcao[]; onChange: (v: Funcao[]) => void }) {
  const [opcoes, setOpcoes] = useState<string[]>(TALENTOS_PADRAO);
  const [criando, setCriando] = useState<string | null>(null);   // key da linha criando talento novo
  const [novo, setNovo] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let ativo = true;
    buscarTalentos().then(l => ativo && setOpcoes(l));
    return () => { ativo = false; };
  }, []);

  const muda = (key: string, parte: Partial<Funcao>) => onChange(value.map(f => (f.key === key ? { ...f, ...parte } : f)));
  const usados = (key: string) => new Set(value.filter(f => f.key !== key && f.talento).map(f => f.talento));
  const todas = [...opcoes, ...value.map(f => f.talento).filter(t => t && !opcoes.includes(t))];
  const { vagas, custo, combinar } = totais(value);

  async function confirmarNovo(key: string) {
    setErro(''); setSalvando(true);
    try {
      const nome = await criarTalento(novo, todas);
      if (!opcoes.includes(nome)) setOpcoes(o => [...o, nome].sort((a, b) => a.localeCompare(b, 'pt-BR')));
      muda(key, { talento: nome });
      setCriando(null); setNovo('');
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível criar o talento.');
    } finally { setSalvando(false); }
  }

  return (
    <fieldset>
      <legend className="block text-sm font-semibold text-gray-700 mb-1">Quem você precisa e quanto paga</legend>
      <p className="text-xs text-gray-500 mb-2">Uma linha por função: quantidade, talento e cachê por pessoa (ou marque &ldquo;A combinar&rdquo; se o valor será definido depois). Convidamos quem tem o talento.</p>
      <div className="space-y-2 rounded-2xl bg-gray-50 p-3">
        <div className="grid grid-cols-[4.5rem_1fr_7rem_2.25rem] gap-2 px-1 text-xs font-bold uppercase tracking-wide text-gray-500">
          <span>Qtd</span><span>Talento</span><span>Cachê R$</span><span />
        </div>
        {value.map((f, i) => (
          <div key={f.key} className="grid grid-cols-[4.5rem_1fr_7rem_2.25rem] items-start gap-2">
            <input type="number" inputMode="numeric" min="1" max="500" aria-label={`Quantidade da linha ${i + 1}`} value={f.qtd}
              onChange={e => muda(f.key, { qtd: e.target.value })} className={`${campo} w-full text-center`} />
            {criando === f.key ? (
              <div className="flex gap-1">
                <input autoFocus aria-label="Nome do talento novo" placeholder="Nome do talento" value={novo} onChange={e => setNovo(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void confirmarNovo(f.key); } }} className={`${campo} min-w-0 flex-1`} />
                <Button type="button" size="sm" isLoading={salvando} onClick={() => confirmarNovo(f.key)}>Criar</Button>
              </div>
            ) : (
              <select aria-label={`Talento da linha ${i + 1}`} value={f.talento}
                onChange={e => { if (e.target.value === NOVO) { setCriando(f.key); setNovo(''); setErro(''); } else muda(f.key, { talento: e.target.value }); }}
                className={`${campo} w-full min-w-0`}>
                <option value="">Escolha o talento…</option>
                {todas.map(t => <option key={t} value={t} disabled={usados(f.key).has(t)}>{t}</option>)}
                <option value={NOVO}>＋ Criar talento novo…</option>
              </select>
            )}
            <div className="min-w-0">
              <input type="number" inputMode="decimal" min="1" step="0.01" aria-label={`Cachê da linha ${i + 1}`} placeholder={f.combinar ? 'A combinar' : '0,00'}
                value={f.combinar ? '' : f.cache} disabled={f.combinar}
                onChange={e => muda(f.key, { cache: e.target.value })} className={`${campo} w-full disabled:bg-gray-100 disabled:placeholder-gray-500`} />
              <label className="mt-1 flex items-center gap-1 text-xs font-medium text-gray-600">
                <input type="checkbox" checked={f.combinar} aria-label={`Cachê a combinar na linha ${i + 1}`}
                  onChange={e => muda(f.key, { combinar: e.target.checked, cache: e.target.checked ? '' : f.cache })} />
                A combinar
              </label>
            </div>
            <button type="button" aria-label={`Remover linha ${i + 1}`} disabled={value.length === 1}
              onClick={() => onChange(value.filter(x => x.key !== f.key))}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 disabled:opacity-30"><Trash2 className="h-5 w-5" /></button>
          </div>
        ))}
        {erro && <p className="text-xs font-medium text-rose-600" role="alert">{erro}</p>}
        <Button type="button" variant="outline" size="sm" className="w-full" onClick={() => onChange([...value, novaFuncao()])}>
          <Plus className="h-4 w-4" /> Adicionar função
        </Button>
        <div className="flex items-center justify-between border-t border-gray-200 pt-2 text-sm font-bold text-gray-800">
          <span>{vagas} vaga{vagas === 1 ? '' : 's'}</span>
          <span>Custo total: {brl(custo)}{combinar > 0 ? ` + ${combinar} a combinar` : ''}</span>
        </div>
      </div>
    </fieldset>
  );
}
