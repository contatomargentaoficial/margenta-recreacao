'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { BUCKET_DOC } from '@/lib/arquivos';
import { SeloVerificado } from '@/components/FotoRecreador';
import { Button } from '@/components/ui/Button';
import { rotuloDoc, type Modelo } from '@/components/DocumentosRecreador';

interface Doc { id: string; tipo: string; path: string; status: 'enviado' | 'aprovado' | 'recusado'; motivo: string | null }
interface Rec { user_id: string; nome: string; email: string; verificado: boolean; modelo: Modelo; pendentes: number; documentos: Doc[] }

/** Admin: abre cada documento (link de 60 segundos) e aprova ou recusa. 3 aprovados = selo. */
export function AdminDocumentos() {
  const [lista, setLista] = useState<Rec[] | null>(null);
  const [motivo, setMotivo] = useState<Record<string, string>>({});

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_listar_documentos');
    if (error) { toast.error('Não foi possível carregar os documentos.'); return; }
    setLista((data ?? []) as Rec[]);
  }, []);
  useEffect(() => {
    let vivo = true;
    supabase.rpc('admin_listar_documentos').then(({ data }) => { if (vivo) setLista((data ?? []) as Rec[]); });
    return () => { vivo = false; };
  }, []);

  const abrir = async (path: string) => {
    const { data, error } = await supabase.storage.from(BUCKET_DOC).createSignedUrl(path, 60);
    if (error || !data) { toast.error('Não foi possível abrir o arquivo.'); return; }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  };
  const conferir = async (d: Doc, aprovar: boolean) => {
    const { error } = await supabase.rpc('admin_conferir_documento', { p_id: d.id, p_aprovar: aprovar, p_motivo: motivo[d.id] ?? '' });
    if (error) { toast.error(error.message.includes('MOTIVO_OBRIGATORIO') ? 'Escreva o motivo da recusa.' : 'A ação falhou.'); return; }
    toast.success(aprovar ? 'Documento aprovado.' : 'Documento recusado.');
    void carregar();
  };

  if (!lista) return null;
  return (
    <section className="pt-6" data-testid="admin-documentos">
      <h2 className="mb-3 font-bold text-gray-900">Documentos dos recreadores ({lista.reduce((n, r) => n + Number(r.pendentes), 0)} para conferir)</h2>
      {lista.length === 0 && <p className="text-sm text-gray-500">Nenhum documento enviado ainda.</p>}
      <div className="space-y-3">
        {lista.map(r => (
          <div key={r.user_id} className="rounded-xl border border-gray-200 bg-white p-4">
            <p className="font-bold text-gray-900">{r.nome} {r.verificado && <SeloVerificado />}</p>
            <p className="mb-2 text-xs text-gray-500">{r.email}</p>
            <ul className="space-y-2">
              {r.documentos.map(d => (
                <li key={d.id} className="text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{rotuloDoc(d.tipo, r.modelo)}</span>
                    <span className="text-xs text-gray-500">{d.status}</span>
                    <Button size="sm" variant="outline" onClick={() => abrir(d.path)}>Abrir</Button>
                    {d.status !== 'aprovado' && <Button size="sm" variant="success" onClick={() => conferir(d, true)}>Aprovar</Button>}
                  </div>
                  {d.status !== 'recusado' && (
                    <div className="mt-1 flex gap-2">
                      <input aria-label="Motivo da recusa" placeholder="Motivo, se for recusar" maxLength={200}
                        value={motivo[d.id] ?? ''} onChange={e => setMotivo(m => ({ ...m, [d.id]: e.target.value }))}
                        className="min-w-0 flex-1 rounded-lg border border-gray-200 p-1 text-xs" />
                      <Button size="sm" variant="outline" onClick={() => conferir(d, false)}>Recusar</Button>
                    </div>
                  )}
                  {d.status === 'recusado' && d.motivo && <p className="text-xs text-rose-700">Recusado: {d.motivo}</p>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
