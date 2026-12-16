'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';

/**
 * Fundo escuro das telas suspensas (modais). Clicar fora ou apertar Esc fecha a tela.
 * Se a pessoa digitou ou mudou algo, pergunta antes de fechar para não perder o que fez.
 */
export function Sobreposicao({ onClose, className, children, ...resto }: {
  onClose: () => void; className: string; children: React.ReactNode;
  role?: string; 'aria-modal'?: boolean | 'true'; 'aria-label'?: string; 'aria-labelledby'?: string;
}) {
  const sujo = useRef(false);
  const [perguntando, setPerguntando] = useState(false);
  const pedirFechar = () => { if (sujo.current) setPerguntando(true); else onClose(); };
  const pedirRef = useRef(pedirFechar);
  pedirRef.current = pedirFechar;

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') pedirRef.current(); };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, []);

  const marcarSujo = (e: React.SyntheticEvent) => {
    const t = e.target as HTMLInputElement;
    if (t.type === 'file' || t.type === 'search') return;
    sujo.current = true;
  };

  return (
    <div className={className} {...resto} onMouseDown={e => { if (e.target === e.currentTarget) pedirFechar(); }}
      onInputCapture={marcarSujo} onChangeCapture={marcarSujo}>
      {children}
      {perguntando && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4" role="alertdialog" aria-modal="true" aria-label="Descartar alterações?" data-testid="confirmar-fechar">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
            <h3 className="text-lg font-bold text-gray-900">Fechar sem salvar?</h3>
            <p className="mt-1 text-sm text-gray-600">Você mudou algo nesta tela. Se fechar agora, essas mudanças se perdem.</p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row-reverse">
              <Button type="button" onClick={() => setPerguntando(false)} data-testid="continuar-editando">Continuar editando</Button>
              <Button type="button" variant="outline" onClick={onClose} data-testid="descartar-e-fechar">Fechar sem salvar</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
