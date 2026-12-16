'use client';

import { useEffect, useState } from 'react';
import { Star, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { traduzirErro } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Avatar, SeloVerificado } from '@/components/FotoRecreador';
import { Skeleton } from '@/components/ui/Skeleton';
import { Sobreposicao } from '@/components/ui/Sobreposicao';

export interface Avaliacao { empresa: string; nota: number; comentario: string | null; data: string; minha?: boolean }
interface Perfil {
  id: string; nome: string; especialidades: string[]; apresentacao: string | null; foto: string | null; verificado: boolean;
  total: number; media: number | null; pode_avaliar: boolean;
  minha_avaliacao: { nota: number; comentario: string | null } | null;
  avaliacoes: Avaliacao[];
}

export function Estrelas({ nota }: { nota: number }) {
  return (
    <span className="inline-flex" role="img" aria-label={`${nota} de 5 estrelas`}>
      {[1, 2, 3, 4, 5].map(i => (
        <Star key={i} className={`h-4 w-4 ${i <= Math.round(nota) ? 'fill-amber-400 text-amber-400' : 'text-gray-300'}`} />
      ))}
    </span>
  );
}

export function ListaAvaliacoes({ itens }: { itens: Avaliacao[] }) {
  if (itens.length === 0) return <p className="text-sm text-gray-500">Ainda sem avaliações.</p>;
  return (
    <ul className="space-y-2">
      {itens.map((a, i) => (
        <li key={i} className="rounded-lg border border-gray-100 p-3 text-sm" data-testid="avaliacao">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-gray-900">{a.empresa}{a.minha && <span className="text-xs font-normal text-indigo-600"> · sua avaliação</span>}</span>
            <Estrelas nota={a.nota} />
          </div>
          {a.comentario && <p className="mt-1 text-gray-700">{a.comentario}</p>}
        </li>
      ))}
    </ul>
  );
}

/** Nome do recreador como link: abre a apresentação, os talentos e as avaliações dele. */
export function NomeRecreador({ id, nome, className = '' }: { id: string; nome: string; className?: string }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} data-testid="link-perfil-recreador"
        className={`text-left font-semibold text-indigo-700 underline decoration-indigo-200 underline-offset-2 hover:decoration-indigo-600 ${className}`}>
        {nome}
      </button>
      {aberto && <PerfilRecreadorModal id={id} onClose={() => setAberto(false)} />}
    </>
  );
}

export function PerfilRecreadorModal({ id, onClose }: { id: string; onClose: () => void }) {
  const [p, setP] = useState<Perfil | null>(null);
  const [erro, setErro] = useState('');
  const [nota, setNota] = useState(0);
  const [comentario, setComentario] = useState('');
  const [salvando, setSalvando] = useState(false);

  const aplicar = (d: Perfil) => { setP(d); setNota(d.minha_avaliacao?.nota ?? 0); setComentario(d.minha_avaliacao?.comentario ?? ''); };
  const carregar = async () => {
    const { data, error } = await supabase.rpc('perfil_recreador', { p_prof: id });
    if (error) setErro(traduzirErro(error)); else aplicar(data as Perfil);
  };
  useEffect(() => {
    let vivo = true;
    supabase.rpc('perfil_recreador', { p_prof: id }).then(({ data, error }) => {
      if (!vivo) return;
      if (error) setErro(traduzirErro(error)); else aplicar(data as Perfil);
    });
    return () => { vivo = false; };
  }, [id]);

  const enviar = async () => {
    if (nota < 1) { toast.error('Escolha de 1 a 5 estrelas.'); return; }
    setSalvando(true);
    const { error } = await supabase.rpc('avaliar_recreador', { p_prof: id, p_nota: nota, p_comentario: comentario });
    setSalvando(false);
    if (error) { toast.error(traduzirErro(error)); return; }
    toast.success('Avaliação salva.');
    carregar();
  };
  const remover = async () => {
    const { error } = await supabase.rpc('remover_avaliacao', { p_prof: id });
    if (error) { toast.error(traduzirErro(error)); return; }
    toast.success('Avaliação removida.');
    carregar();
  };

  return (
    <Sobreposicao onClose={onClose} className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Perfil do recreador">
      <Card className="w-full max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto">
        <CardHeader className="flex flex-row items-center justify-between">
          <h2 className="text-lg font-bold text-gray-900">{p?.nome ?? 'Perfil'}</h2>
          <button onClick={onClose} aria-label="Fechar" className="p-1 text-gray-400 hover:text-gray-700"><X className="h-5 w-5" /></button>
        </CardHeader>
        <div className="p-5 space-y-4">
          {erro && <p className="text-sm text-rose-700" role="alert">{erro}</p>}
          {!p && !erro && <Skeleton className="h-24 w-full" />}
          {p && (
            <>
              <div className="flex items-center gap-3">
                <Avatar path={p.foto} nome={p.nome} tamanho={72} />
                {p.verificado && <SeloVerificado />}
              </div>
              <div className="flex flex-wrap gap-1">
                {p.especialidades.map(t => <span key={t} className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">{t}</span>)}
              </div>
              <section>
                <h3 className="text-sm font-bold text-gray-800 mb-1">Apresentação</h3>
                <p className="text-sm text-gray-700 whitespace-pre-line" data-testid="apresentacao">{p.apresentacao || 'Ainda não escreveu uma apresentação.'}</p>
              </section>
              <section>
                <h3 className="flex items-center gap-2 text-sm font-bold text-gray-800 mb-2">
                  Avaliações
                  {p.media != null && <><Estrelas nota={p.media} /><span className="font-normal text-gray-600" data-testid="media">{p.media} ({p.total})</span></>}
                </h3>
                <ListaAvaliacoes itens={p.avaliacoes} />
              </section>
              {p.pode_avaliar ? (
                <section className="space-y-2 border-t border-gray-100 pt-3">
                  <h3 className="text-sm font-bold text-gray-800">{p.minha_avaliacao ? 'Editar minha avaliação' : 'Avaliar este recreador'}</h3>
                  <div className="flex gap-1" role="radiogroup" aria-label="Nota">
                    {[1, 2, 3, 4, 5].map(i => (
                      <button key={i} type="button" role="radio" aria-checked={nota === i} aria-label={`${i} estrela${i > 1 ? 's' : ''}`} onClick={() => setNota(i)}>
                        <Star className={`h-7 w-7 ${i <= nota ? 'fill-amber-400 text-amber-400' : 'text-gray-300'}`} />
                      </button>
                    ))}
                  </div>
                  <textarea value={comentario} onChange={e => setComentario(e.target.value)} maxLength={500} rows={3} aria-label="Comentário"
                    placeholder="Como foi trabalhar com essa pessoa? (público para as empresas e para ela)"
                    className="w-full rounded-xl border border-gray-200 bg-white p-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500" />
                  <div className="flex gap-2">
                    <Button size="sm" onClick={enviar} isLoading={salvando}>Salvar avaliação</Button>
                    {p.minha_avaliacao && <Button size="sm" variant="secondary" onClick={remover}>Remover</Button>}
                  </div>
                </section>
              ) : (
                <p className="text-xs text-gray-500">Você poderá avaliar depois que esta pessoa trabalhar em um evento seu.</p>
              )}
            </>
          )}
        </div>
      </Card>
    </Sobreposicao>
  );
}
