'use client';

import { BadgeCheck, User } from 'lucide-react';
import { urlFoto } from '@/lib/arquivos';

/** Foto redonda do recreador (ou um boneco quando ainda não enviou). */
export function Avatar({ path, nome, tamanho = 64 }: { path: string | null | undefined; nome: string; tamanho?: number }) {
  const url = urlFoto(path);
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={`Foto de ${nome}`} width={tamanho} height={tamanho} data-testid="foto-recreador"
      className="rounded-full object-cover bg-gray-100" style={{ width: tamanho, height: tamanho }} />
  ) : (
    <span className="inline-flex items-center justify-center rounded-full bg-gray-100 text-gray-400" style={{ width: tamanho, height: tamanho }} aria-hidden>
      <User style={{ width: tamanho / 2, height: tamanho / 2 }} />
    </span>
  );
}

export function SeloVerificado() {
  return (
    <span data-testid="selo-verificado" className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
      <BadgeCheck className="h-3.5 w-3.5" /> Verificado
    </span>
  );
}
