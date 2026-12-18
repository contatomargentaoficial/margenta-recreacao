'use client';

import Link from 'next/link';
import { TEXTO_CONSENTIMENTO_DADOS } from '@/lib/lgpd';

/** Caixa de consentimento (LGPD) sobre os dados cadastrais da empresa. Nunca vem marcada. */
export function ConsentimentoDados({ marcado, onChange, desabilitado, registro }: {
  marcado: boolean; onChange: (v: boolean) => void; desabilitado?: boolean;
  /** Quando já aceitou: "Aceito em 18/12/2026 (texto 2026-12-d1)". */
  registro?: string | null;
}) {
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50 p-3" data-testid="consentimento-dados">
      <label className="flex items-start gap-2 text-sm text-gray-700">
        <input type="checkbox" className="mt-1 accent-indigo-600" checked={marcado} disabled={desabilitado}
          onChange={e => onChange(e.target.checked)} data-testid="consentimento-caixa" />
        <span>
          {TEXTO_CONSENTIMENTO_DADOS}{' '}
          <Link href="/privacidade" target="_blank" className="underline">Política de Privacidade</Link>.
        </span>
      </label>
      {registro && <p className="mt-1 pl-6 text-xs text-gray-500" data-testid="consentimento-registro">{registro}</p>}
    </div>
  );
}
