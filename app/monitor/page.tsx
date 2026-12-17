'use client';

import { useCallback, useEffect, useState } from 'react';
import { Calendar, Clock, MapPin, Users, X, UserPlus, Phone, LogOut } from 'lucide-react';
import { toast } from 'sonner';
import { AuthGuard, useSessao } from '@/components/auth/AuthGuard';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { AcompanhamentoEscala } from '@/components/AcompanhamentoEscala';
import { MeusDados } from '@/components/MeusDados';
import { supabase } from '@/lib/supabase';
import { sair } from '@/lib/auth';
import { traduzirErro } from '@/lib/api';
import { avisarRecreadores } from '@/lib/push';
import { formatCurrencyBR, formatDiaSemanaBR, formatTimeBR, linkWhatsApp, telefoneWhatsApp } from '@/lib/utils';

interface Festa { id: string; titulo: string; data_evento: string; hora_inicio: string; hora_fim: string; localizacao: string; status: string; vagas_totais: number; vagas_confirmadas: number; observacoes: string | null; contato_local: string | null }
interface Vaga { talento: string; vagas: number; confirmados: number; pendentes: number; cache: number | null; a_combinar: boolean }
interface Linha { convite_id: string; profissional_id: string; nome: string; talento: string | null; status: string; interna: boolean; telefone: string | null; aviso: string | null; escalado_por: string | null }
interface Candidato { profissional_id: string; nome: string; especialidades: string[]; interna: boolean; disponibilidade: string | null; convite_status: string | null }

const ROTULO: Record<string, { t: string; c: string }> = {
  confirmado: { t: 'Confirmado', c: 'bg-emerald-100 text-emerald-800' },
  pendente: { t: 'Sem resposta', c: 'bg-amber-100 text-amber-800' },
  recusado: { t: 'Recusou', c: 'bg-gray-100 text-gray-600' },
  desistiu: { t: 'Desistiu', c: 'bg-rose-100 text-rose-800' },
  removido: { t: 'Removido', c: 'bg-gray-100 text-gray-500' },
};

export default function MonitorPage() {
  return <AuthGuard tipo="monitor"><AppMonitor /></AuthGuard>;
}

function AppMonitor() {
  const { perfil } = useSessao();
  const [empresa, setEmpresa] = useState<string>('');
  const [festas, setFestas] = useState<Festa[] | null>(null);
  const [erro, setErro] = useState('');
  const [aberta, setAberta] = useState<Festa | null>(null);
  const [perfilAberto, setPerfilAberto] = useState(false);
  const [visao, setVisao] = useState<'festas' | 'acompanhamento'>('festas');

  const carregar = useCallback(async () => {
    const [m, f] = await Promise.all([supabase.rpc('monitor_meu'), supabase.rpc('monitor_festas')]);
    if (f.error) { setErro(traduzirErro(f.error, 'Não foi possível carregar as festas. Tente de novo.')); setFestas([]); return; }
    setErro('');
    setEmpresa(((m.data as { empresa_nome: string }[] | null)?.[0]?.empresa_nome) ?? '');
    setFestas((f.data as Festa[]) ?? []);
  }, []);
  useEffect(() => {
    let vivo = true;
    Promise.all([supabase.rpc('monitor_meu'), supabase.rpc('monitor_festas')]).then(([m, f]) => {
      if (!vivo) return;
      if (f.error) { setErro(traduzirErro(f.error, 'Não foi possível carregar as festas. Tente de novo.')); setFestas([]); return; }
      setEmpresa(((m.data as { empresa_nome: string }[] | null)?.[0]?.empresa_nome) ?? '');
      setFestas((f.data as Festa[]) ?? []);
    });
    return () => { vivo = false; };
  }, []);

  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      <header className="bg-indigo-600 text-white sticky top-0 z-40 p-4 safe-top">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="font-bold text-lg">Monitor de evento</h1>
            <p className="text-xs text-indigo-100">Olá, {perfil.nome.split(' ')[0]}!{empresa && ` · ${empresa}`}</p>
          </div>
          <button onClick={() => setPerfilAberto(v => !v)} className="p-2 rounded-lg hover:bg-white/10 text-xs font-semibold">{perfilAberto ? 'Festas' : 'Minha conta'}</button>
        </div>
      </header>
      <main className={`p-4 space-y-3 mx-auto ${visao === 'acompanhamento' && !perfilAberto ? 'max-w-6xl' : 'max-w-2xl'}`}>
        {!perfilAberto && (
          <div className="inline-flex rounded-full bg-white border border-gray-200 p-0.5 text-xs font-semibold" role="group" aria-label="Visão">
            {([['festas', 'Festas'], ['acompanhamento', 'Acompanhamento']] as const).map(([id, r]) => (
              <button key={id} onClick={() => setVisao(id)} aria-pressed={visao === id} className={`rounded-full px-3 py-1.5 ${visao === id ? 'bg-indigo-600 text-white' : 'text-gray-600'}`}>{r}</button>
            ))}
          </div>
        )}
        {erro && <p className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700" role="alert">{erro}</p>}
        {perfilAberto ? (
          <div className="space-y-3">
            <MeusDados tipo="monitor" />
            <Button variant="secondary" className="w-full" onClick={sair}><LogOut className="w-4 h-4" /> Sair da conta</Button>
          </div>
        ) : visao === 'acompanhamento' ? <AcompanhamentoEscala fonte="monitor" />
          : festas === null ? <p className="text-sm text-gray-500">Carregando…</p>
          : festas.length === 0 ? <p className="text-center text-sm text-gray-500 py-10" data-testid="monitor-sem-festas">Nenhuma festa marcada pela empresa por enquanto.</p>
          : festas.map(f => (
            <Card key={f.id} className="p-4 space-y-2" data-testid="monitor-festa">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-bold text-gray-900">{f.titulo}</h2>
                  {f.status === 'cancelado' && <span className="text-xs font-semibold text-rose-700">Cancelada</span>}
                </div>
                <span className="shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">{f.vagas_confirmadas}/{f.vagas_totais}</span>
              </div>
              <p className="flex items-center gap-2 text-sm text-gray-700"><Calendar className="w-4 h-4 text-indigo-500" /> <span className="capitalize">{formatDiaSemanaBR(f.data_evento)}</span></p>
              <p className="flex items-center gap-2 text-sm text-gray-700"><Clock className="w-4 h-4 text-indigo-500" /> {formatTimeBR(f.hora_inicio)} às {formatTimeBR(f.hora_fim)}</p>
              <p className="flex items-start gap-2 text-sm text-gray-700"><MapPin className="w-4 h-4 text-indigo-500 mt-0.5 shrink-0" /> {f.localizacao}</p>
              {f.status !== 'cancelado' && <Button size="sm" onClick={() => setAberta(f)}><Users className="w-4 h-4" /> Escalar equipe</Button>}
            </Card>
          ))}
      </main>
      {aberta && <ModalEscalar festa={aberta} onClose={() => { setAberta(null); carregar(); }} />}
    </div>
  );
}

function ModalEscalar({ festa, onClose }: { festa: Festa; onClose: () => void }) {
  const [vagas, setVagas] = useState<Vaga[]>([]);
  const [escala, setEscala] = useState<Linha[]>([]);
  const [cands, setCands] = useState<Candidato[]>([]);
  const [fonte, setFonte] = useState<'interna' | 'externa'>('interna');
  const [ocupado, setOcupado] = useState<string | null>(null);

  const buscar = useCallback(async () => {
    const [v, e, c] = await Promise.all([
      supabase.rpc('monitor_vagas', { p_evento: festa.id }),
      supabase.rpc('monitor_escala', { p_evento: festa.id }),
      supabase.rpc('monitor_candidatos', { p_evento: festa.id }),
    ]);
    if (v.error || e.error || c.error) { toast.error(traduzirErro(v.error ?? e.error ?? c.error)); return; }
    setVagas((v.data as Vaga[]) ?? []); setEscala((e.data as Linha[]) ?? []); setCands((c.data as Candidato[]) ?? []);
  }, [festa.id]);
  useEffect(() => {
    let vivo = true;
    Promise.all([
      supabase.rpc('monitor_vagas', { p_evento: festa.id }),
      supabase.rpc('monitor_escala', { p_evento: festa.id }),
      supabase.rpc('monitor_candidatos', { p_evento: festa.id }),
    ]).then(([v, e, c]) => {
      if (!vivo) return;
      if (v.error || e.error || c.error) { toast.error(traduzirErro(v.error ?? e.error ?? c.error)); return; }
      setVagas((v.data as Vaga[]) ?? []); setEscala((e.data as Linha[]) ?? []); setCands((c.data as Candidato[]) ?? []);
    });
    return () => { vivo = false; };
  }, [festa.id]);

  const escalar = async (c: Candidato) => {
    if (!c.interna && !confirm(`${c.nome} é de fora da sua equipe. Você aprova convidar essa pessoa? A empresa vê que foi você.`)) return;
    setOcupado(c.profissional_id);
    const { data, error } = await supabase.rpc('monitor_escalar', { p_evento: festa.id, p_prof: c.profissional_id });
    setOcupado(null);
    if (error) { toast.error(traduzirErro(error)); return; }
    toast.success(data === 'ja_na_escala' ? `${c.nome} já está na escala.` : `${c.nome} foi convidado.`);
    if (data === 'convidado') void avisarRecreadores(festa.id, 'convite');
    buscar();
  };
  const remover = async (l: Linha) => {
    if (!confirm(`Tirar ${l.nome} da escala? A pessoa vê o aviso no app.`)) return;
    const { error } = await supabase.rpc('monitor_remover', { p_convite: l.convite_id });
    if (error) toast.error(traduzirErro(error)); else { toast.success(`${l.nome} saiu da escala.`); void avisarRecreadores(festa.id, 'avisos'); buscar(); }
  };

  const lista = cands.filter(c => (fonte === 'interna') === c.interna);
  const msg = `Oi! Sobre "${festa.titulo}" (${formatDiaSemanaBR(festa.data_evento)}, ${formatTimeBR(festa.hora_inicio)}): `;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-gray-900/60 backdrop-blur-sm" role="dialog" aria-label={`Escalar ${festa.titulo}`}>
      <Card className="w-full max-w-lg shadow-2xl max-h-[92vh] overflow-y-auto rounded-b-none sm:rounded-b-2xl">
        <div className="flex items-center justify-between p-4 border-b border-gray-100 sticky top-0 bg-white">
          <div><h2 className="text-lg font-bold text-gray-900">Escalar equipe</h2><p className="text-sm text-gray-500">{festa.titulo}</p></div>
          <button onClick={onClose} aria-label="Fechar" className="rounded-lg p-1 text-indigo-600 hover:bg-indigo-50"><X className="w-6 h-6" /></button>
        </div>
        <div className="p-4 space-y-4">
          <section aria-label="Vagas" className="space-y-1">
            {vagas.map(v => (
              <div key={v.talento} className="text-sm" data-testid="monitor-vaga">
                <p className="flex justify-between"><span className="font-semibold text-gray-800">{v.talento}</span>
                  <span className={v.confirmados >= v.vagas ? 'text-emerald-700' : 'text-amber-700'}>{v.confirmados}/{v.vagas} confirmados{v.pendentes > 0 && ` · ${v.pendentes} aguardando`}</span></p>
                <p className="text-xs text-gray-500">Cachê do recreador: {v.cache === null || v.a_combinar ? 'a combinar com a empresa' : formatCurrencyBR(Number(v.cache))}</p>
              </div>
            ))}
          </section>

          <section aria-label="Escala" className="space-y-2">
            <h3 className="text-sm font-bold text-gray-900">Na escala</h3>
            {escala.length === 0 && <p className="text-xs text-gray-500">Ninguém convidado ainda.</p>}
            {escala.map(l => (
              <div key={l.convite_id} className="flex items-center justify-between gap-2 rounded-xl border border-gray-100 p-3" data-testid="monitor-escala-linha">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-gray-900">{l.nome} <span className="text-xs font-normal text-gray-500">· {l.talento}{!l.interna && ' · de fora'}</span></p>
                  <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-xs font-semibold ${ROTULO[l.status]?.c ?? ''}`}>{ROTULO[l.status]?.t ?? l.status}</span>
                  {l.escalado_por && <p className="text-xs text-gray-500 mt-1">Escalado por {l.escalado_por}</p>}
                </div>
                <div className="flex gap-1 shrink-0">
                  {telefoneWhatsApp(l.telefone) && <a href={linkWhatsApp(msg, l.telefone)} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp de ${l.nome}`} className="rounded-lg bg-emerald-600 p-2 text-white"><Phone className="w-4 h-4" /></a>}
                  {(l.status === 'pendente' || l.status === 'confirmado') && <Button variant="ghost" size="sm" className="text-rose-600" onClick={() => remover(l)} aria-label={`Tirar ${l.nome} da escala`}><X className="w-4 h-4" /></Button>}
                </div>
              </div>
            ))}
          </section>

          <section aria-label="Quem escalar" className="space-y-2">
            <div className="flex rounded-xl bg-gray-100 p-1 text-sm font-semibold">
              {(['interna', 'externa'] as const).map(f => (
                <button key={f} type="button" onClick={() => setFonte(f)} data-testid={`fonte-${f}`}
                  className={`flex-1 rounded-lg py-2 ${fonte === f ? 'bg-white text-indigo-700 shadow' : 'text-gray-600'}`}>{f === 'interna' ? 'Equipe interna' : 'Equipe externa'}</button>
              ))}
            </div>
            {lista.length === 0 && <p className="text-xs text-gray-500">{fonte === 'interna' ? 'Ninguém da equipe da empresa combina com as vagas.' : 'Ninguém da rede combina com as vagas agora.'}</p>}
            {lista.map(c => (
              <div key={c.profissional_id} className="flex items-center justify-between gap-2 rounded-xl border border-gray-100 p-3" data-testid="monitor-candidato">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-gray-900">{c.nome}</p>
                  <p className="truncate text-xs text-gray-500">{c.especialidades.join(', ')}</p>
                  {c.disponibilidade === 'indisponivel' && <p className="text-xs font-semibold text-rose-700">Marcou indisponível neste dia</p>}
                  {c.disponibilidade === 'disponivel' && <p className="text-xs font-semibold text-sky-700">Marcou disponível neste dia</p>}
                </div>
                {c.convite_status && c.convite_status !== 'removido' && c.convite_status !== 'desistiu' && c.convite_status !== 'recusado'
                  ? <span className={`shrink-0 px-2 py-0.5 rounded-full text-xs font-semibold ${ROTULO[c.convite_status]?.c ?? ''}`}>{ROTULO[c.convite_status]?.t}</span>
                  : <Button size="sm" isLoading={ocupado === c.profissional_id} onClick={() => escalar(c)} aria-label={`Escalar ${c.nome}`}><UserPlus className="w-4 h-4" /> {c.convite_status ? 'Chamar' : 'Escalar'}</Button>}
              </div>
            ))}
          </section>
        </div>
      </Card>
    </div>
  );
}
