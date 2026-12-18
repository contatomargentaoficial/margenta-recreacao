'use client';

import { useEffect } from 'react';

/** Link antigo de convite do coordenador (/login/monitor?c=TOKEN): leva para o novo endereço, mantendo o token. */
export default function LoginMonitorAntigo() {
  useEffect(() => { window.location.replace(`/login/coordenador${window.location.search}`); }, []);
  return <p className="p-6 text-sm text-gray-500">Abrindo…</p>;
}
