'use client';

import { useCallback, useEffect, useState } from 'react';
import { Star, X, MessageCircle, Send, StickyNote } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { traduzirErro } from '@/lib/api';
import { avisarRecreadores } from '@/lib/push';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { NomeRecreador } from '@/components/PerfilRecreador';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatDiaSemanaBR, linkWhatsApp, telefoneWhatsApp } from '@/lib/utils';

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

/** "Já trabalharam comigo": quem confirmou eventos da empresa, com favorito, nota privada e convite direto. */
export function HistoricoRecreadores({ eventosAbertos, onClose }: { eventosAbertos: EventoAberto[]; onClose: () => void }) {
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [erro, setErro] = useState('');
  const [soFavoritos, setSoFavoritos] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null); // recreador com painel de nota/convite aberto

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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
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
                      {!l.convidavel && <p className="text-xs text-amber-700 mt-1">Saiu da sua equipe e fechou o perfil: não dá para convidar.</p>}
                    </div>
                    <button onClick={() => favoritar(l)} aria-pressed={l.favorito} aria-label={l.favorito ? `Tirar ${l.nome} dos favoritos` : `Favoritar ${l.nome}`}
                      className="p-1 shrink-0"><Star className={`w-6 h-6 ${l.favorito ? 'fill-amber-400 text-amber-500' : 'text-gray-300'}`} /></button>
                  </div>
                  <div className="flex flex-wrap gap-2 mt-3">
                    <Button size="sm" variant="secondary" onClick={() => setAberto(aberto === l.profissional_id ? null : l.profissional_id)}>
                      <StickyNote className="w-4 h-4" /> Nota{l.nota ? ' ●' : ''} / Convidar
                    </Button>
                    {telefoneWhatsApp(l.telefone) && (
                      <a href={linkWhatsApp('Oi! ', l.telefone)} target="_blank" rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700">
                        <MessageCircle className="w-4 h-4" /> WhatsApp
                      </a>
                    )}
                  </div>
                  {aberto === l.profissional_id && <PainelRecreador l={l} eventosAbertos={eventosAbertos} aoSalvar={carregar} />}
                </div>
              ))}
              <p className="text-xs text-gray-500 pt-2">As notas e favoritos são só seus: o recreador nunca vê.</p>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}

function PainelRecreador({ l, eventosAbertos, aoSalvar }: { l: Linha; eventosAbertos: EventoAberto[]; aoSalvar: () => void }) {
  const [nota, setNota] = useState(l.nota ?? '');
  const [salvando, setSalvando] = useState(false);
  const [evento, setEvento] = useState(eventosAbertos[0]?.id ?? '');
  const [enviando, setEnviando] = useState(false);

  const salvarNota = async () => {
    setSalvando(true);
    const { error } = await supabase.rpc('salvar_nota_recreador', { p_prof: l.profissional_id, p_nota: nota });
    setSalvando(false);
    if (error) toast.error(traduzirErro(error)); else { toast.success('Nota salva. Só você vê.'); aoSalvar(); }
  };

  const convidar = async () => {
    if (!evento) return;
    setEnviando(true);
    const { data, error } = await supabase.rpc('convidar_recreador', { p_evento: evento, p_prof: l.profissional_id });
    setEnviando(false);
    if (error) { toast.error(traduzirErro(error)); return; }
    if (data === 'ja_convidado') { toast.info(`${l.nome} já tinha sido convidado para este evento.`); return; }
    toast.success(`${l.nome} foi convidado.`);
    void avisarRecreadores(evento, 'convite');
  };

  return (
    <div className="mt-3 space-y-3 border-t border-gray-100 pt-3">
      <div>
        <label htmlFor={`nota-${l.profissional_id}`} className="text-xs font-semibold text-gray-700">Nota interna (só você vê)</label>
        <textarea id={`nota-${l.profissional_id}`} value={nota} onChange={e => setNota(e.target.value)} maxLength={1000} rows={2}
          placeholder="Ex.: ótimo com criança pequena, sempre pontual"
          className="mt-1 w-full rounded-xl border border-gray-200 p-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500" />
        <Button size="sm" onClick={salvarNota} isLoading={salvando}>Salvar nota</Button>
      </div>
      {l.convidavel && (
        <div>
          <label htmlFor={`ev-${l.profissional_id}`} className="text-xs font-semibold text-gray-700">Convidar para um evento aberto</label>
          {eventosAbertos.length === 0 ? <p className="text-xs text-gray-500 mt-1">Você não tem evento aberto com vaga agora.</p> : (
            <div className="mt-1 flex gap-2">
              <select id={`ev-${l.profissional_id}`} value={evento} onChange={e => setEvento(e.target.value)}
                className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-white p-2 text-sm text-gray-900">
                {eventosAbertos.map(ev => <option key={ev.id} value={ev.id}>{ev.titulo} · {formatDiaSemanaBR(ev.data_evento)}</option>)}
              </select>
              <Button size="sm" onClick={convidar} isLoading={enviando}><Send className="w-4 h-4" /> Convidar</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
