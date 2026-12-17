'use client';

import { useCallback, useEffect, useState } from 'react';
import { ClipboardList, Copy, MessageCircle, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { supabase } from '@/lib/supabase';
import { traduzirErro } from '@/lib/api';
import { linkWhatsApp } from '@/lib/utils';

interface Convite { id: string; nome: string; token: string; usado_por: string | null }
interface Acesso { monitor_id: string; ativo: boolean }

/** Link pessoal do monitor: ele cria o acesso (só escala a equipe, sem ver valores). */
export const linkConviteMonitor = (token: string) =>
  `${typeof window !== 'undefined' ? window.location.origin : ''}/login/monitor?c=${token}`;

/** A empresa cadastra os monitores de evento (funcionários que escalam a equipe nas festas). */
export function MonitoresCadastro({ empresaId, empresa }: { empresaId: string; empresa: string }) {
  const [convites, setConvites] = useState<Convite[] | null>(null);
  const [acessos, setAcessos] = useState<Record<string, boolean>>({});
  const [nome, setNome] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [copiado, setCopiado] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const [c, a] = await Promise.all([
      supabase.from('monitor_convites').select('id,nome,token,usado_por').order('criado_em', { ascending: false }),
      supabase.from('empresa_monitores').select('monitor_id,ativo'),
    ]);
    setConvites((c.data as Convite[]) ?? []);
    setAcessos(Object.fromEntries(((a.data as Acesso[]) ?? []).map(x => [x.monitor_id, x.ativo])));
  }, []);
  useEffect(() => {
    let vivo = true;
    Promise.all([
      supabase.from('monitor_convites').select('id,nome,token,usado_por').order('criado_em', { ascending: false }),
      supabase.from('empresa_monitores').select('monitor_id,ativo'),
    ]).then(([c, a]) => {
      if (!vivo) return;
      setConvites((c.data as Convite[]) ?? []);
      setAcessos(Object.fromEntries(((a.data as Acesso[]) ?? []).map(x => [x.monitor_id, x.ativo])));
    });
    return () => { vivo = false; };
  }, []);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    const { error } = await supabase.from('monitor_convites').insert({ empresa_id: empresaId, nome: nome.trim() });
    setSalvando(false);
    if (error) { toast.error(traduzirErro(error, 'Não foi possível cadastrar. Tente de novo.')); return; }
    toast.success(`${nome.trim()} cadastrado. Mande o link para criar o acesso.`);
    setNome('');
    carregar();
  };
  const apagar = async (c: Convite) => {
    if (!confirm(`Apagar o convite de ${c.nome}? O link deixa de funcionar.`)) return;
    const { error } = await supabase.from('monitor_convites').delete().eq('id', c.id);
    if (error) toast.error(traduzirErro(error)); else carregar();
  };
  const alternar = async (c: Convite, ativo: boolean) => {
    if (!c.usado_por) return;
    const { error } = await supabase.from('empresa_monitores').update({ ativo }).eq('monitor_id', c.usado_por);
    if (error) toast.error(traduzirErro(error));
    else { toast.success(ativo ? `${c.nome} voltou a ter acesso.` : `${c.nome} perdeu o acesso.`); carregar(); }
  };
  const copiar = async (c: Convite) => {
    try { await navigator.clipboard.writeText(linkConviteMonitor(c.token)); setCopiado(c.id); } catch { toast.error('Não foi possível copiar.'); }
  };
  const texto = (c: Convite) => `Oi, ${c.nome.split(' ')[0]}! A ${empresa} liberou seu acesso de monitor de evento no app Margenta. Por ele você escala a equipe das festas. Crie seu acesso por este link:\n${linkConviteMonitor(c.token)}`;

  return (
    <section className="space-y-3 border-t border-gray-100 pt-4" data-testid="monitores-cadastro">
      <h3 className="flex items-center gap-2 text-sm font-bold text-gray-900"><ClipboardList className="w-4 h-4" /> Monitores de evento</h3>
      <p className="text-xs text-gray-600">O monitor escala a equipe das suas festas (interna e de fora). Ele não vê cachês, valores nem clientes, e tudo o que ele faz fica registrado com o nome dele.</p>
      <form onSubmit={salvar} className="flex gap-2 items-end">
        <Input id="mon-nome" label="Nome do monitor" value={nome} onChange={e => setNome(e.target.value)} required maxLength={120} />
        <Button type="submit" isLoading={salvando}>Cadastrar</Button>
      </form>
      {convites && convites.length > 0 && (
        <ul className="space-y-2" aria-label="Monitores cadastrados">
          {convites.map(c => {
            const ativo = c.usado_por ? acessos[c.usado_por] !== false : false;
            return (
              <li key={c.id} className="rounded-xl border border-gray-100 p-3 text-sm" data-testid="monitor-linha">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-gray-900">{c.nome}</p>
                    {!c.usado_por
                      ? <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-semibold">Aguardando criar o acesso</span>
                      : ativo
                        ? <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold">Acesso ativo</span>
                        : <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 text-xs font-semibold">Acesso desativado</span>}
                  </div>
                  {!c.usado_por && <button type="button" onClick={() => apagar(c)} aria-label={`Apagar convite de ${c.nome}`} className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"><Trash2 className="w-4 h-4" /></button>}
                </div>
                {!c.usado_por ? (
                  <div className="flex gap-2 mt-2">
                    <Button variant="secondary" size="sm" onClick={() => copiar(c)} aria-label={`Copiar link de ${c.nome}`}><Copy className="w-4 h-4" /> {copiado === c.id ? 'Copiado!' : 'Copiar link'}</Button>
                    <a href={linkWhatsApp(texto(c))} target="_blank" rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"><MessageCircle className="w-4 h-4" /> WhatsApp</a>
                  </div>
                ) : (
                  <Button variant="secondary" size="sm" className="mt-2" onClick={() => alternar(c, !ativo)} aria-label={`${ativo ? 'Desativar' : 'Reativar'} acesso de ${c.nome}`}>{ativo ? 'Desativar acesso' : 'Reativar acesso'}</Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
