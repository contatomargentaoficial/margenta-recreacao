'use client';

import type { ReactNode } from 'react';

export type SubConfig = 'servicos' | 'cadastro' | 'assinatura';
const SUBS: [SubConfig, string][] = [['servicos', 'Serviços e preços'], ['cadastro', 'Cadastro da empresa'], ['assinatura', 'Assinatura']];

/** Aba "Configuração": serviços e preços, cadastro da empresa (logo e dados) e assinatura. */
export function ConfiguracaoTab({ sub, setSub, servicos, cadastro, assinatura }: {
  sub: SubConfig; setSub: (s: SubConfig) => void; servicos: ReactNode; cadastro: ReactNode; assinatura: ReactNode;
}) {
  return (
    <div className="space-y-4" data-testid="aba-configuracao">
      <nav className="flex gap-2 overflow-x-auto" aria-label="Configuração">
        {SUBS.map(([id, rotulo]) => (
          <button key={id} type="button" onClick={() => setSub(id)} aria-pressed={sub === id} data-testid={`config-${id}`}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold ${sub === id ? 'bg-gray-900 text-white' : 'bg-white text-gray-700 border border-gray-200'}`}>{rotulo}</button>
        ))}
      </nav>
      {sub === 'servicos' && servicos}
      {sub === 'cadastro' && cadastro}
      {sub === 'assinatura' && assinatura}
    </div>
  );
}
