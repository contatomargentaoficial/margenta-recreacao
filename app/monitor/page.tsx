'use client';

import { useEffect } from 'react';

/** Endereço antigo (o papel agora se chama coordenador): leva para o novo, mantendo o que vier depois do "?". */
export default function MonitorAntigo() {
  useEffect(() => { window.location.replace(`/coordenador${window.location.search}`); }, []);
  return <p className="p-6 text-sm text-gray-500">Abrindo…</p>;
}
