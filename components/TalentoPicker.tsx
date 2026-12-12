'use client';

import { useEffect, useState } from 'react';
import { CheckCircle, Plus } from 'lucide-react';
import { buscarTalentos, criarTalento, TALENTOS_PADRAO } from '@/lib/talentos';
import { cn } from '@/lib/utils';

interface Props {
  label: string;
  value: string[];
  onChange: (talentos: string[]) => void;
  /** Mostra o campo para criar talento novo (empresas). */
  podeCriar?: boolean;
  ajuda?: string;
}

/** Lista de talentos em "pílulas": clica para marcar/desmarcar, várias ao mesmo tempo. */
export function TalentoPicker({ label, value, onChange, podeCriar, ajuda }: Props) {
  const [opcoes, setOpcoes] = useState<string[]>(TALENTOS_PADRAO);
  const [novo, setNovo] = useState('');
  const [criando, setCriando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let ativo = true;
    buscarTalentos().then((lista) => ativo && setOpcoes(lista));
    return () => { ativo = false; };
  }, []);

  // Talentos já marcados que não estão na lista (ex.: removidos) continuam visíveis
  const todas = [...opcoes, ...value.filter((v) => !opcoes.includes(v))];

  const alternar = (t: string) => onChange(value.includes(t) ? value.filter((x) => x !== t) : [...value, t]);

  async function adicionar() {
    if (!novo.trim()) return;
    setErro('');
    setCriando(true);
    try {
      const nome = await criarTalento(novo, todas);
      if (!opcoes.includes(nome)) setOpcoes((o) => [...o, nome].sort((a, b) => a.localeCompare(b, 'pt-BR')));
      if (!value.includes(nome)) onChange([...value, nome]);
      setNovo('');
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível criar o talento.');
    } finally {
      setCriando(false);
    }
  }

  return (
    <fieldset>
      <legend className="block text-sm font-semibold text-gray-700 mb-1">{label}</legend>
      {ajuda && <p className="text-xs text-gray-500 mb-2">{ajuda}</p>}
      <div className="flex flex-wrap gap-2">
        {todas.map((t) => {
          const ativo = value.includes(t);
          return (
            <button
              key={t}
              type="button"
              aria-pressed={ativo}
              onClick={() => alternar(t)}
              className={cn(
                'px-3 py-1.5 rounded-full text-sm font-medium border transition-colors',
                ativo ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-gray-200 text-gray-700 bg-white hover:border-indigo-300'
              )}
            >
              {ativo && <CheckCircle className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />}
              {t}
            </button>
          );
        })}
      </div>

      {podeCriar && (
        <div className="mt-3 flex gap-2">
          <input
            value={novo}
            onChange={(e) => setNovo(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); adicionar(); } }}
            placeholder="Novo talento (ex.: Contação de Histórias)"
            maxLength={100}
            aria-label="Nome do novo talento"
            className="flex-1 px-3 py-2 rounded-xl border border-gray-200 bg-white text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500"
          />
          <button
            type="button"
            onClick={adicionar}
            disabled={criando || !novo.trim()}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-sm font-semibold text-indigo-600 border border-indigo-200 hover:bg-indigo-50 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" /> Criar
          </button>
        </div>
      )}
      {erro && <p className="mt-1.5 text-sm text-rose-600" role="alert">{erro}</p>}
    </fieldset>
  );
}
