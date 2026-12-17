'use client';

import { X } from 'lucide-react';
import { Card, CardHeader } from '@/components/ui/Card';
import { Sobreposicao } from '@/components/ui/Sobreposicao';
import { useLockScroll } from '@/lib/useLockScroll';

export function Modal({ titulo, onClose, children, largo = false }: { titulo: string; onClose: () => void; children: React.ReactNode; /** Janela larga, para telas com muitos campos (ficha do cliente). */ largo?: boolean }) {
  useLockScroll(true);
  return (
    <Sobreposicao onClose={onClose} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={titulo}>
      <Card className={`w-full ${largo ? 'max-w-3xl' : 'max-w-lg'} shadow-2xl max-h-[90vh] overflow-y-auto`}>
        <CardHeader className="flex flex-row items-center justify-between">
          <h2 className="text-xl font-bold text-gray-900">{titulo}</h2>
          <button onClick={onClose} aria-label="Fechar" className="rounded-lg p-1 text-indigo-600 hover:bg-indigo-50"><X className="w-6 h-6" /></button>
        </CardHeader>
        <div className="p-6 space-y-4">{children}</div>
      </Card>
    </Sobreposicao>
  );
}

export const campoClasse = 'w-full px-4 py-3 rounded-xl border border-gray-200 bg-white text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500';
