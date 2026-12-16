'use client';

import { useCallback, useEffect, useState } from 'react';
import { Star, StarHalf, X, MessageCircle, Send } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { traduzirErro } from '@/lib/api';
import { avisarRecreadores } from '@/lib/push';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Estrelas, NomeRecreador } from '@/components/PerfilRecreador';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatDiaSemanaBR, linkWhatsApp, telefoneWhatsApp } from '@/lib/utils';
import { Sobreposicao } from '@/components/ui/Sobreposicao';

export interface EventoAberto { id: string; titulo: string; data_evento: string }

interface Linha {
  profissional_id: string;
  nome: string;
  especialidades: string[];
  telefone: string | null;
  eventos: number;
  ultimo_evento: string | null;
  ultimo_titulo: string | null;
  favorito: boolean;
  nota: string | null;
  da_minha_equipe: boolean;
  convidavel: boolean;
}

/** Estrelas do recreador: média de todas as empresas e a avaliação desta empresa. */
interface Avaliacao { media: number | null; total: number; minha: number | null; comentario: string | null; pode: boolean }

async function buscarAvaliacao(prof: string): Promise<Avaliacao | null> {
  const { data, error } = await supabase.rpc('perfil_recreador', { p_prof: prof });
  if (error || !data) return null;
  return {
    media: data.media == null ? null : Number(data.media), total: Number(data.total ?? 0),
    minha: data.minha_avaliacao?.nota ?? null, comentario: data.minha_avaliacao?.comentario ?? null,
    pode: !!data.pode_avaliar,
  };
}

/** "Já trabalharam comigo": quem confirmou eventos da empresa, com favorito, estrelas e convite direto. */
export function HistoricoRecreadores({ eventosAbertos, onClose }: { eventosAbertos: EventoAberto[]; onClose: () => void }) {
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [erro, setErro] = useState('');
  const [soFavoritos, setSoFavoritos] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null); // recreador com painel de estrelas/convite aberto
  const [avaliacoes, setAvaliacoes] = useState<Record<string, Avaliacao | null>>({});

  // Média de estrelas de cada um (a lista é pequena: uma chamada por recreador, em paralelo)
  useEffect(() => {
    if (!linhas?.length) return;
    let vivo = true;
    Promise.all(linhas.map(async l => [l.profissional_id, await buscarAvaliacao(l.profissional_id)] as const))
      .then(pares => { if (vivo) setAvaliacoes(Object.fromEntries(pares)); });
    return () => { vivo = false; };
  }, [linhas]);
  const atualizarAvaliacao = async (prof: string) => {
    const a = await buscarAvaliacao(prof);
    setAvaliacoes(m => ({ ...m, [prof]: a }));
  };

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.rpc('meu_historico_recreadores');
    if (error) setErro(traduzirErro(error)); else { setErro(''); setLinhas((data as Linha[]) ?? []); }
  }, []);
  useEffect(() => {
    let vivo = true;
    supabase.rpc('meu_historico_recreadores').then(({ data, error }) => {
      if (!vivo) return;
      if (error) setErro(traduzirErro(error)); else setLinhas((data as Linha[]) ?? []);
    });
    return () => { vivo = false; };
  }, []);

  const favoritar = async (l: Linha) => {
    const { error } = await supabase.rpc('definir_favorito', { p_prof: l.profissional_id, p_favorito: !l.favorito });
    if (error) toast.error(traduzirErro(error)); else carregar();
  };

  const lista = (linhas ?? []).filter(l => !soFavoritos || l.favorito);

  return (
    <Sobreposicao onClose={onClose} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
      <Card className="w-full max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto">
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Já trabalharam comigo</h2>
            <p className="text-sm text-gray-500">Quem já confirmou um evento seu</p>
          </div>
          <button onClick={onClose} aria-label="Fechar" className="rounded-lg p-1 text-indigo-600 hover:bg-indigo-50"><X className="w-6 h-6" /></button>
        </CardHeader>
        <div className="p-6 space-y-3">
          {erro && <p className="text-sm text-rose-600" role="alert">{erro}</p>}
          {linhas === null ? <div className="space-y-2"><Skeleton className="h-16" /><Skeleton className="h-16" /></div> :
            linhas.length === 0 ? <p className="text-sm text-gray-500">Ninguém ainda. Quando um recreador confirmar um evento seu, ele aparece aqui.</p> : (
            <>
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={soFavoritos} onChange={e => setSoFavoritos(e.target.checked)} /> Mostrar só favoritos
              </label>
              {lista.length === 0 && <p className="text-sm text-gray-500">Nenhum favorito ainda. Toque na estrela de quem você sempre quer chamar.</p>}
              {lista.map(l => (
                <div key={l.profissional_id} className="rounded-xl border border-gray-100 p-3" data-testid="linha-historico">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate"><NomeRecreador id={l.profissional_id} nome={l.nome} /></p>
                      <p className="text-xs text-gray-500 truncate">{l.especialidades.join(', ')}</p>
                      <p className="text-xs text-gray-600 mt-1">
                        {l.eventos} evento{l.eventos > 1 ? 's' : ''}
                        {l.ultimo_evento && <> · último: {formatDiaSemanaBR(l.ultimo_evento)}{l.ultimo_titulo ? ` (${l.ultimo_titulo})` : ''}</>}
                      </p>
                      <MediaEstrelas a={avaliacoes[l.profissional_id]} />
                      {!l.convidavel && <p className="text-xs text-amber-700 mt-1">Saiu da sua equipe e fechou o perfil: não dá para convidar.</p>}
                    </div>
                    <button onClick={() => favoritar(l)} aria-pressed={l.favorito} aria-label={l.favorito ? `Tirar ${l.nome} dos favoritos` : `Favoritar ${l.nome}`}
                      className="p-1 shrink-0"><Star className={`w-6 h-6 ${l.favorito ? 'fill-amber-400 text-amber-500' : 'text-gray-300'}`} /></button>
                  </div>
                  <div className="flex flex-wrap gap-2 mt-3">
                    <Button size="sm" variant="secondary" onClick={() => setAberto(aberto === l.profissional_id ? null : l.profissional_id)}>
                      <StarHalf className="w-4 h-4" /> Dar estrelas / Convidar
                    </Button>
                    {telefoneWhatsApp(l.telefone) && (
                      <a href={linkWhatsApp('Oi! ', l.telefone)} target="_blank" rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700">
                        <MessageCircle className="w-4 h-4" /> WhatsApp
                      </a>
                    )}
                  </div>
                  {aberto === l.profissional_id && <PainelRecreador l={l} eventosAbertos={eventosAbertos} avaliacao={avaliacoes[l.profissional_id]}
                    aoAvaliar={() => atualizarAvaliacao(l.profissional_id)} />}
                </div>
              ))}
              <p className="text-xs text-gray-500 pt-2">Os favoritos são só seus. As estrelas formam a média do recreador, que só as empresas veem; ele só vê a própria média depois de 10 eventos confirmados.</p>
            </>
          )}
        </div>
      </Card>
    </Sobreposicao>
  );
}

function MediaEstrelas({ a }: { a: Avaliacao | null | undefined }) {
  if (!a) return null;
  if (a.total === 0 || a.media == null) return <p className="text-xs text-gray-500 mt-1">Sem estrelas ainda</p>;
  return (
    <p className="mt-1 flex items-center gap-1 text-xs text-gray-700" data-testid="media-estrelas">
      <Estrelas nota={a.media} />
      <span className="font-semibold">{a.media.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</span>
      <span className="text-gray-500">({a.total} {a.total === 1 ? 'avaliação' : 'avaliações'})</span>
    </p>
  );
}

function PainelRecreador({ l, eventosAbertos, avaliacao, aoAvaliar }: {
  l: Linha; eventosAbertos: EventoAberto[]; avaliacao: Avaliacao | null | undefined; aoAvaliar: () => void;
}) {
  const [salvando, setSalvando] = useState<number | null>(null);
  const [disponiveis, setDisponiveis] = useState<EventoAberto[] | null>(null);
  const [evento, setEvento] = useState('');
  const [enviando, setEnviando] = useState(false);

  // Só oferece eventos em que ele ainda não está: confirmado ou com convite esperando resposta
  const carregarEventos = useCallback(async () => {
    if (eventosAbertos.length === 0) { setDisponiveis([]); return; }
    const { data, error } = await supabase.from('convites_escala').select('evento_id')
      .eq('profissional_id', l.profissional_id)
      .in('evento_id', eventosAbertos.map(e => e.id))
      .in('status', ['confirmado', 'pendente']);
    if (error) { toast.error(traduzirErro(error)); setDisponiveis(eventosAbertos); return; }
    const ocupados = new Set((data ?? []).map(c => c.evento_id as string));
    const livres = eventosAbertos.filter(e => !ocupados.has(e.id));
    setDisponiveis(livres);
    setEvento(atual => (livres.some(e => e.id === atual) ? atual : livres[0]?.id ?? ''));
  }, [eventosAbertos, l.profissional_id]);
  useEffect(() => {
    let vivo = true;
    (async () => { if (vivo) await carregarEventos(); })();
    return () => { vivo = false; };
  }, [carregarEventos]);

  const darEstrelas = async (n: number) => {
    setSalvando(n);
    // mantém o comentário antigo, se houver: aqui só mudam as estrelas
    const { error } = await supabase.rpc('avaliar_recreador', { p_prof: l.profissional_id, p_nota: n, p_comentario: avaliacao?.comentario ?? '' });
    setSalvando(null);
    if (error) { toast.error(traduzirErro(error)); return; }
    toast.success(`${n} ${n === 1 ? 'estrela' : 'estrelas'} para ${l.nome}.`);
    aoAvaliar();
  };

  const convidar = async () => {
    if (!evento) return;
    setEnviando(true);
    const { data, error } = await supabase.rpc('convidar_recreador', { p_evento: evento, p_prof: l.profissional_id });
    setEnviando(false);
    if (error) { toast.error(traduzirErro(error)); return; }
    if (data === 'ja_convidado') { toast.info(`${l.nome} já tinha sido convidado para este evento.`); carregarEventos(); return; }
    toast.success(`${l.nome} foi convidado.`);
    void avisarRecreadores(evento, 'convite');
    carregarEventos();
  };

  const minha = avaliacao?.minha ?? 0;
  return (
    <div className="mt-3 space-y-3 border-t border-gray-100 pt-3">
      <div>
        <p className="text-xs font-semibold text-gray-700">Sua avaliação</p>
        {avaliacao === undefined ? <Skeleton className="h-8 w-40 mt-1" /> :
          avaliacao && !avaliacao.pode && !avaliacao.minha ? (
            <p className="text-xs text-gray-500 mt-1">Você dá as estrelas depois que o primeiro evento com {l.nome} acontecer.</p>
          ) : (
            <div className="mt-1 flex items-center gap-1" role="radiogroup" aria-label={`Estrelas para ${l.nome}`}>
              {[1, 2, 3, 4, 5].map(n => (
                <button key={n} type="button" role="radio" aria-checked={minha === n} aria-label={`${n} ${n === 1 ? 'estrela' : 'estrelas'}`}
                  disabled={salvando !== null || !avaliacao?.pode} onClick={() => darEstrelas(n)} className="p-0.5 disabled:opacity-60">
                  <Star className={`h-7 w-7 ${n <= (salvando ?? minha) ? 'fill-amber-400 text-amber-400' : 'text-gray-300'}`} />
                </button>
              ))}
              {minha > 0 && <span className="ml-1 text-xs text-gray-600">{minha} de 5</span>}
            </div>
          )}
        {l.nota && (
          <p className="mt-2 rounded-lg bg-gray-50 p-2 text-xs text-gray-600" data-testid="nota-antiga">
            <span className="font-semibold">Sua anotação antiga (só você vê):</span> {l.nota}
          </p>
        )}
      </div>
      {l.convidavel && (
        <div>
          <label htmlFor={`ev-${l.profissional_id}`} className="text-xs font-semibold text-gray-700">Convidar para um evento aberto</label>
          {disponiveis === null ? <Skeleton className="h-9 mt-1" /> :
            eventosAbertos.length === 0 ? <p className="text-xs text-gray-500 mt-1">Você não tem evento aberto com vaga agora.</p> :
            disponiveis.length === 0 ? <p className="text-xs text-gray-500 mt-1" data-testid="sem-evento-para-convidar">{l.nome} já está confirmado ou convidado em todos os seus eventos abertos.</p> : (
            <div className="mt-1 flex gap-2">
              <select id={`ev-${l.profissional_id}`} value={evento} onChange={e => setEvento(e.target.value)}
                className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-white p-2 text-sm text-gray-900">
                {disponiveis.map(ev => <option key={ev.id} value={ev.id}>{ev.titulo} · {formatDiaSemanaBR(ev.data_evento)}</option>)}
              </select>
              <Button size="sm" onClick={convidar} isLoading={enviando}><Send className="w-4 h-4" /> Convidar</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
