'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, FileCheck2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { BUCKET_DOC, BUCKET_FOTO, extDe, reduzirFoto, subir } from '@/lib/arquivos';
import { traduzirErro } from '@/lib/api';
import { Avatar, SeloVerificado } from '@/components/FotoRecreador';
import { Button } from '@/components/ui/Button';

export type Modelo = 'cnh' | 'rg';
/** CNH: frente e verso (já traz o CPF). RG: frente, verso e o CPF em foto separada. */
export const TIPOS_DOC = [
  { tipo: 'doc_frente', rotulo: 'Documento (frente)' },
  { tipo: 'doc_verso', rotulo: 'Documento (verso)' },
  { tipo: 'cpf', rotulo: 'CPF (documento ou cartão)' },
] as const;
export const tiposDoModelo = (m: Modelo | null | undefined) => (m === 'cnh' ? TIPOS_DOC.filter(t => t.tipo !== 'cpf') : TIPOS_DOC);
export const rotuloDoc = (tipo: string, m: Modelo | null | undefined) => {
  const nome = m === 'cnh' ? 'CNH' : m === 'rg' ? 'RG' : 'Documento';
  return tipo === 'cpf' ? 'CPF (documento ou cartão)' : `${nome} (${tipo === 'doc_frente' ? 'frente' : 'verso'})`;
};

interface Estado { foto: string | null; verificado: boolean; modelo: Modelo | null; documentos: { tipo: string; status: 'enviado' | 'aprovado' | 'recusado'; motivo: string | null }[] }
const ROTULO = { enviado: 'Em análise', aprovado: 'Aprovado', recusado: 'Recusado' } as const;
const COR = { enviado: 'text-amber-700', aprovado: 'text-emerald-700', recusado: 'text-rose-700' } as const;

/** Foto e documentos do próprio recreador. Documento só o dono e a equipe Margenta abrem. */
export function FotoEDocumentos({ userId, nome }: { userId: string; nome: string }) {
  const [e, setE] = useState<Estado | null>(null);
  const [ocupado, setOcupado] = useState('');
  const fotoRef = useRef<HTMLInputElement>(null);

  const carregar = useCallback(async () => {
    const { data } = await supabase.rpc('meus_documentos');
    setE(data as Estado);
  }, []);
  useEffect(() => {
    let vivo = true;
    supabase.rpc('meus_documentos').then(({ data }) => { if (vivo) setE(data as Estado); });
    return () => { vivo = false; };
  }, []);

  const trocarFoto = async (f: File | undefined) => {
    if (!f) return;
    setOcupado('foto');
    try {
      const antiga = e?.foto;
      const path = await subir(BUCKET_FOTO, userId, await reduzirFoto(f), 'jpg');
      const { error } = await supabase.rpc('salvar_foto', { p_path: path });
      if (error) throw new Error(traduzirErro(error));
      if (antiga) await supabase.storage.from(BUCKET_FOTO).remove([antiga]);
      toast.success('Foto atualizada!');
      await carregar();
    } catch (err) { toast.error((err as Error).message); }
    setOcupado('');
  };

  const escolher = async (m: Modelo) => {
    const { error } = await supabase.rpc('definir_modelo_documento', { p_modelo: m });
    if (error) toast.error(traduzirErro(error)); else await carregar();
  };

  const enviarDoc = async (tipo: string, f: File | undefined) => {
    if (!f) return;
    if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(f.type)) { toast.error('Envie JPG, PNG, WebP ou PDF.'); return; }
    if (f.size > 5 * 1024 * 1024) { toast.error('O arquivo passa de 5 MB.'); return; }
    setOcupado(tipo);
    try {
      const path = await subir(BUCKET_DOC, userId, f, extDe(f.type));
      const { error } = await supabase.rpc('enviar_documento', { p_tipo: tipo, p_path: path });
      if (error) throw new Error(traduzirErro(error));
      toast.success('Documento enviado para conferência.');
      await carregar();
    } catch (err) { toast.error((err as Error).message); }
    setOcupado('');
  };

  return (
    <section className="space-y-3 rounded-xl border border-gray-100 p-3" aria-label="Foto e documentos">
      <div className="flex items-center gap-3">
        <Avatar path={e?.foto} nome={nome} tamanho={72} />
        <div className="space-y-1">
          <input ref={fotoRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" data-testid="input-foto"
            onChange={ev => { void trocarFoto(ev.target.files?.[0]); ev.target.value = ''; }} />
          <Button size="sm" variant="secondary" onClick={() => fotoRef.current?.click()} isLoading={ocupado === 'foto'}>
            <Camera className="mr-1 h-4 w-4" /> {e?.foto ? 'Trocar foto' : 'Enviar foto'}
          </Button>
          <p className="text-xs text-gray-500">As empresas veem sua foto no seu perfil.</p>
        </div>
      </div>

      <div>
        <p className="flex items-center gap-2 text-sm font-semibold text-gray-700"><FileCheck2 className="h-4 w-4" /> Meus documentos {e?.verificado && <SeloVerificado />}</p>
        <p className="mb-2 text-xs text-gray-500">Para ganhar o selo <b>Verificado</b>. Só você e a equipe Margenta veem os arquivos; as empresas veem apenas o selo.</p>
        {!e?.modelo ? (
          <div className="flex gap-2" role="group" aria-label="Qual documento você vai enviar?">
            <Button size="sm" variant="secondary" data-testid="modelo-cnh" onClick={() => escolher('cnh')}>Tenho CNH</Button>
            <Button size="sm" variant="secondary" data-testid="modelo-rg" onClick={() => escolher('rg')}>Vou enviar o RG</Button>
          </div>
        ) : (
        <>
        <p className="mb-2 text-xs text-gray-600">
          {e.modelo === 'cnh' ? 'Com a CNH você não precisa enviar o CPF.' : 'Com o RG, envie também o CPF.'}{' '}
          <button type="button" className="font-semibold text-indigo-700 underline" data-testid="trocar-modelo"
            onClick={() => escolher(e.modelo === 'cnh' ? 'rg' : 'cnh')}>{e.modelo === 'cnh' ? 'Usar RG' : 'Usar CNH'}</button>
        </p>
        <ul className="space-y-2">
          {tiposDoModelo(e.modelo).map(t => {
            const d = e?.documentos.find(x => x.tipo === t.tipo);
            return (
              <li key={t.tipo} className="flex items-center justify-between gap-2 text-sm" data-testid={`doc-${t.tipo}`}>
                <span className="text-gray-800">{rotuloDoc(t.tipo, e.modelo)}
                  {d && <span className={`ml-2 text-xs font-semibold ${COR[d.status]}`}>{ROTULO[d.status]}</span>}
                  {d?.status === 'recusado' && d.motivo && <span className="block text-xs text-rose-700">{d.motivo}</span>}
                </span>
                <label className="cursor-pointer rounded-lg border border-gray-200 px-2 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50">
                  {ocupado === t.tipo ? 'Enviando…' : d ? 'Reenviar' : 'Enviar'}
                  <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" data-testid={`input-${t.tipo}`}
                    disabled={!!ocupado} onChange={ev => { void enviarDoc(t.tipo, ev.target.files?.[0]); ev.target.value = ''; }} />
                </label>
              </li>
            );
          })}
        </ul>
        </>
        )}
      </div>
    </section>
  );
}
