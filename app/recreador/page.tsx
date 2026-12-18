'use client';

import { FotoEDocumentos } from '@/components/DocumentosRecreador';
import { Estrelas } from '@/components/PerfilRecreador';
import Link from 'next/link';
import { useState, useEffect, useCallback } from 'react';
import { useAtualizacao, useEstadoSalvo } from '@/lib/useAtualizacao';
import {
  formatTimeBR, formatCurrencyBR, formatDiaSemanaBR, hojeISO, linkMapa, linkWhatsApp, telefoneWhatsApp, eventoAindaVale, eventoTerminouHoje,
} from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { supabase } from '@/lib/supabase';
import { AuthGuard, useSessao } from '@/components/auth/AuthGuard';
import { sair } from '@/lib/auth';
import { TalentoPicker } from '@/components/TalentoPicker';
import { responderConvite, traduzirErro, type RespostaConvite } from '@/lib/api';
import { toast } from 'sonner';
import { SkeletonCartoes } from '@/components/ui/Skeleton';
import { ativarAvisos, estadoAvisos, avisarRecreadores, type EstadoAvisos } from '@/lib/push';
import { BellRing } from 'lucide-react';
import { MeusDados } from '@/components/MeusDados';
import { CaixaAvisos } from '@/components/CaixaAvisos';
import { EmpresasOndeTrabalhei } from '@/components/EmpresasOndeTrabalhei';
import { AReceber } from '@/components/AReceber';
import { AutorizarCpfEquipe } from '@/components/AutorizarCpfEquipe';
import { MinhaDisponibilidade, type DiasMarcados } from '@/components/MinhaDisponibilidade';
import {
  Calendar, Clock, MapPin, Wallet, Building2, Info, Phone, AlertTriangle, RefreshCw,
} from 'lucide-react';

/** Uma linha de meus_convites(): convite + tudo que o recreador precisa para decidir. */
interface Convite {
  convite_id: string;
  status: 'pendente' | 'confirmado' | 'recusado' | 'desistiu' | 'removido' | 'expirado';
  aviso: string | null;
  evento_id: string;
  titulo: string;
  empresa_nome: string | null;
  data_evento: string;
  hora_inicio: string;
  hora_fim: string;
  localizacao: string;
  /** null = cachê "a combinar" com a empresa. */
  valor_cache: number | null;
  talentos: string[];
  observacoes: string | null;
  pagamento_info: string | null;
  contato_local: string | null;
  evento_status: string;
  vagas_restantes: number;
  talento: string | null;
  opcoes: { talento: string; cache: number | null; a_combinar?: boolean; restantes: number }[];
}

interface Cadastro {
  id?: string;
  telefone: string;
  pix_chave: string | null;
  especialidades: string[];
  status: string;
  disponivel_rede: boolean;
  tem_empresa: boolean;
  equipe_fechada?: boolean;
}

async function buscarDados() {
  const [conv, cad] = await Promise.all([
    supabase.rpc('meus_convites'),
    supabase.rpc('meu_cadastro').maybeSingle(),
  ]);
  return { conv, cad };
}

/** Cachê da vaga; sem valor = a empresa combina com você (geralmente no dia da festa). */
const formatCacheOuCombinar = (v: number | null) => (v === null ? 'A combinar' : formatCurrencyBR(v));

export default function RecreadorPage() {
  return (
    <AuthGuard tipo="recreador">
      <AppRecreador />
    </AuthGuard>
  );
}

function AppRecreador() {
  const { user, perfil } = useSessao();
  const [activeTab, setActiveTab] = useEstadoSalvo<'convites' | 'agenda' | 'receber' | 'empresas' | 'perfil'>('recreador.aba', 'convites');
  const [convites, setConvites] = useState<Convite[]>([]);
  const [cadastro, setCadastro] = useState<Cadastro | null>(null);
  const [loading, setLoading] = useState(true);
  const [erroCarga, setErroCarga] = useState('');
  const [dias, setDias] = useState<DiasMarcados>({});
  const [souCoordenador, setSouCoordenador] = useState(false);

  const aplicar = useCallback((r: Awaited<ReturnType<typeof buscarDados>>) => {
    if (r.conv.error || r.cad.error) {
      setErroCarga('Não foi possível carregar. Verifique a internet e toque em atualizar.');
    } else {
      setErroCarga('');
      setConvites((r.conv.data as Convite[]) ?? []);
      setCadastro((r.cad.data as Cadastro) ?? null);
    }
    setLoading(false);
  }, []);

  const carregar = useCallback(async (silencioso = false) => {
    if (!silencioso) setLoading(true);
    aplicar(await buscarDados());
  }, [aplicar]);

  useEffect(() => {
    let vivo = true;
    supabase.from('disponibilidade_recreador').select('dia,status').gte('dia', hojeISO()).then(({ data }) => {
      if (vivo && data) setDias(Object.fromEntries((data as { dia: string; status: 'disponivel' | 'indisponivel' }[]).map(d => [d.dia, d.status])));
    });
    supabase.rpc('coordenador_meu').then(({ data }) => { if (vivo) setSouCoordenador(Array.isArray(data) && data.length > 0); });
    buscarDados().then(r => { if (vivo) aplicar(r); });
    // Ao voltar para o app (ex.: depois de abrir o WhatsApp), busca convites novos
    const aoVoltar = () => {
      if (document.visibilityState === 'visible') buscarDados().then(r => { if (vivo) aplicar(r); });
    };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => { vivo = false; document.removeEventListener('visibilitychange', aoVoltar); };
  }, [aplicar]);
  // Convites novos e respostas da empresa aparecem sozinhos, sem recarregar.
  useAtualizacao(async () => aplicar(await buscarDados()));

  const futuro = (c: Convite) => eventoAindaVale(c.data_evento, c.hora_inicio, c.hora_fim);
  const ativo = (c: Convite) => c.evento_status !== 'cancelado';
  // convite de festa que já acabou (inclusive hoje) some; só a agenda de quem confirmou guarda o dia
  const acabou = (c: Convite) => eventoTerminouHoje(c.data_evento, c.hora_inicio, c.hora_fim);
  // 'expirado' = a vaga encheu para outra pessoa: aparece como "Vagas preenchidas", sem botão, e volta a pendente se a vaga reabrir
  const pendentes = convites.filter(c => (c.status === 'pendente' || c.status === 'expirado') && futuro(c) && !acabou(c) && ativo(c));
  const confirmados = convites.filter(c => c.status === 'confirmado' && futuro(c) && ativo(c));
  const recusados = convites.filter(c => (c.status === 'recusado' || c.status === 'desistiu') && futuro(c) && !acabou(c) && ativo(c));
  // Avisos de evento cancelado (tirar da escala tem aviso próprio, em CaixaAvisos)
  const avisos = convites.filter(c => futuro(c) && c.aviso && c.evento_status === 'cancelado');
  const ganhosConfirmados = confirmados.reduce((s, c) => s + (c.valor_cache === null ? 0 : Number(c.valor_cache)), 0);
  const confirmadosACombinar = confirmados.filter(c => c.valor_cache === null).length;

  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      <header className="bg-indigo-600 text-white sticky top-0 z-40 p-4 safe-top">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="font-bold text-lg">Margenta Recreação</h1>
            <p className="text-xs text-indigo-100">Olá, {perfil.nome.split(' ')[0]}!</p>
          </div>
          {souCoordenador && <Link href="/coordenador" data-testid="abrir-coordenador" className="ml-auto mr-1 rounded-lg bg-white/15 px-3 py-2 text-xs font-semibold hover:bg-white/25">Painel de coordenador</Link>}
          <button onClick={() => carregar()} className="p-2 rounded-lg hover:bg-white/10" aria-label="Atualizar" title="Atualizar">
            <RefreshCw className="w-5 h-5" />
          </button>
        </div>

        <div className="flex mt-4 border-t border-indigo-500/30 pt-2">
          <Aba ativa={activeTab === 'convites'} onClick={() => setActiveTab('convites')}>Convites ({pendentes.filter(c => !semLugarNoConvite(c)).length})</Aba>
          <Aba ativa={activeTab === 'agenda'} onClick={() => setActiveTab('agenda')}>Agenda ({confirmados.length})</Aba>
          <Aba ativa={activeTab === 'receber'} onClick={() => setActiveTab('receber')}>A receber</Aba>
          <Aba ativa={activeTab === 'empresas'} onClick={() => setActiveTab('empresas')}>Empresas</Aba>
          <Aba ativa={activeTab === 'perfil'} onClick={() => setActiveTab('perfil')}>Perfil</Aba>
        </div>
      </header>

      <main className="p-4 space-y-4">
        {erroCarga && <p className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700" role="alert">{erroCarga}</p>}
        {cadastro?.status === 'indisponivel' && (
          <p className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-800">
            Você pausou os convites. Para voltar a receber, vá em Perfil.
          </p>
        )}

        <AutorizarCpfEquipe />

        {loading ? <SkeletonCartoes quantidade={2} /> : (
          <>
            {activeTab === 'convites' && (
              <div className="space-y-4">
                <CartaoAvisos compacto />
                <CaixaAvisos aoMudar={() => carregar(true)} />
                {avisos.map(c => (
                  <div key={c.convite_id} className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-800">
                    <p className="font-bold">{c.titulo} · {formatDiaSemanaBR(c.data_evento)}</p>
                    <p>{c.aviso}</p>
                  </div>
                ))}
                {pendentes.map(c => <CartaoConvite key={c.convite_id} c={c} indisponivel={dias[c.data_evento] === 'indisponivel'} meusTalentos={cadastro?.especialidades ?? []} aoMudar={() => carregar(true)} />)}
                {pendentes.length === 0 && cadastro && (
                  <SemConvites cadastro={cadastro} userId={user.id} irPerfil={() => setActiveTab('perfil')} aoMudar={() => carregar(true)} />
                )}

                {recusados.length > 0 && (
                  <details className="rounded-xl bg-white border border-gray-200 p-3">
                    <summary className="text-sm font-semibold text-gray-700 cursor-pointer">Recusados ou desistidos ({recusados.length})</summary>
                    <div className="mt-3 space-y-3">
                      {recusados.map(c => <CartaoConvite key={c.convite_id} c={c} indisponivel={dias[c.data_evento] === 'indisponivel'} meusTalentos={cadastro?.especialidades ?? []} aoMudar={() => carregar(true)} />)}
                    </div>
                  </details>
                )}
              </div>
            )}

            {activeTab === 'agenda' && (
              <div className="space-y-3">
                {cadastro?.id && (
                  <MinhaDisponibilidade dias={dias} aoMudar={setDias} profissionalId={cadastro.id}
                    festas={confirmados.map(c => ({ evento_id: c.evento_id, titulo: c.titulo, data_evento: c.data_evento }))} />
                )}
                {confirmados.length > 0 && (
                  <p className="text-sm text-gray-600">A receber nos próximos eventos: <strong className="text-gray-900">{formatCurrencyBR(ganhosConfirmados)}</strong>{confirmadosACombinar > 0 && <span> + {confirmadosACombinar} a combinar com a empresa</span>}</p>
                )}
                {confirmados.map(c => <CartaoConvite key={c.convite_id} c={c} indisponivel={dias[c.data_evento] === 'indisponivel'} meusTalentos={cadastro?.especialidades ?? []} aoMudar={() => carregar(true)} />)}
                {confirmados.length === 0 && <p className="text-center text-sm text-gray-500 py-10">Nenhum evento confirmado ainda.</p>}
              </div>
            )}

            {activeTab === 'receber' && <AReceber />}
            {activeTab === 'empresas' && <EmpresasOndeTrabalhei />}

            {activeTab === 'perfil' && cadastro && (
              <Perfil cadastro={cadastro} nome={perfil.nome} email={user.email ?? ''} userId={user.id} aoSalvar={() => carregar(true)} />
            )}
          </>
        )}
      </main>
    </div>
  );
}

/** Estado vazio da primeira tela: explica por que não há eventos e o que fazer. */
function SemConvites({ cadastro, userId, irPerfil, aoMudar }: {
  cadastro: Cadastro; userId: string; irPerfil: () => void; aoMudar: () => void;
}) {
  const [ativando, setAtivando] = useState(false);
  const ativarRede = async () => {
    setAtivando(true);
    const { error } = await supabase.from('profissionais').update({ disponivel_rede: true }).eq('user_id', userId);
    setAtivando(false);
    if (error) toast.error('Não foi possível ativar. Tente de novo.');
    else { toast.success('Pronto! Os eventos abertos para você aparecem aqui.'); aoMudar(); }
  };
  const caixa = 'rounded-xl bg-white border border-gray-200 p-4 text-sm text-gray-700 space-y-3 text-center';
  if (cadastro.status === 'indisponivel') {
    return <div className={caixa}><p>Seus convites estão pausados. Reative em Perfil para ver os eventos.</p>
      <button onClick={irPerfil} className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white">Ir para o Perfil</button></div>;
  }
  if (!cadastro.especialidades?.length) {
    return <div className={caixa}><p>Marque seus talentos para ver os eventos que combinam com você.</p>
      <button onClick={irPerfil} className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white">Marcar talentos</button></div>;
  }
  if (!cadastro.disponivel_rede && !cadastro.tem_empresa) {
    return <div className={caixa}><p>Você ainda não aparece para as empresas, por isso não há eventos aqui. Ative para ver os eventos abertos dos seus talentos. Seu WhatsApp e seu PIX só aparecem depois que você aceita um evento.</p>
      <button onClick={ativarRede} disabled={ativando} className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white disabled:opacity-60">{ativando ? 'Ativando…' : 'Ver eventos abertos'}</button></div>;
  }
  return <p className="text-center text-sm text-gray-500 py-10">Nenhum evento aberto para os seus talentos agora. Quando uma empresa criar um, ele aparece aqui.</p>;
}

function Aba({ ativa, onClick, children }: { ativa: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={`flex-1 py-2 text-xs font-medium ${ativa ? 'text-white border-b-2 border-white' : 'text-indigo-200'}`}>
      {children}
    </button>
  );
}

/** Sem lugar para este recreador: nenhuma vaga dele (ou do evento) sobrou. */
function semLugarNoConvite(c: Convite): boolean {
  const opcoes = c.opcoes ?? [];
  return c.status !== 'confirmado' && opcoes.length > 1 ? !opcoes.some(o => o.restantes > 0) : c.vagas_restantes <= 0;
}

/** Cartão do convite: mostra tudo que pesa na decisão e as ações possíveis em cada situação. */
function CartaoConvite({ c, meusTalentos, aoMudar, indisponivel = false }: { c: Convite; meusTalentos: string[]; aoMudar: () => void; indisponivel?: boolean }) {
  const [enviando, setEnviando] = useState<RespostaConvite | null>(null);
  const [confirmar, setConfirmar] = useState<'recusado' | 'desistiu' | null>(null);
  const [erro, setErro] = useState('');
  // Vaga escolhida (quando a pessoa serve para mais de uma): começa na padrão, se ainda tiver lugar
  const opcoes = c.opcoes ?? [];
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const padrao = opcoes.find(o => o.talento === c.talento && o.restantes > 0) ?? opcoes.find(o => o.restantes > 0) ?? opcoes[0];
  const vaga = opcoes.find(o => o.talento === escolhida && o.restantes > 0) ?? padrao;
  const variasVagas = c.status !== 'confirmado' && opcoes.length > 1;
  const semLugar = semLugarNoConvite(c);

  const responder = async (resposta: RespostaConvite) => {
    setErro('');
    setEnviando(resposta);
    try {
      await responderConvite(c.convite_id, resposta, resposta === 'confirmado' && variasVagas ? vaga?.talento : undefined);
      toast.success(
        resposta === 'confirmado' ? `Confirmado! "${c.titulo}" está na sua agenda.`
          : resposta === 'recusado' ? 'Convite recusado.'
          : 'Pronto. A empresa vê que você não vai mais.'
      );
      setConfirmar(null);
      // Desistiu: a empresa e os convidados da vaga recebem o aviso (o texto já foi gravado pelo banco)
      if (resposta === 'desistiu') void avisarRecreadores(c.evento_id, 'avisos');
      aoMudar();
    } catch (err) {
      setErro(traduzirErro(err));
      aoMudar();
    } finally {
      setEnviando(null);
    }
  };

  const zap = telefoneWhatsApp(c.contato_local);

  return (
    <Card className={`p-4 space-y-3 ${c.status === 'pendente' ? 'border-amber-200' : c.status === 'confirmado' ? 'border-emerald-200' : ''}`}>
      {indisponivel && c.status !== 'confirmado' && (
        <p className="flex gap-2 rounded-lg bg-rose-50 p-2 text-xs font-medium text-rose-800"><AlertTriangle className="w-4 h-4 shrink-0" /> Você marcou este dia como indisponível.</p>
      )}
      {c.aviso && c.status === 'pendente' && (
        <p className="flex gap-2 rounded-lg bg-amber-50 p-2 text-xs font-medium text-amber-800"><AlertTriangle className="w-4 h-4 shrink-0" /> {c.aviso}</p>
      )}
      <div>
        <h3 className="font-bold text-gray-900">{c.titulo}</h3>
        <p className="flex items-center gap-1.5 text-sm text-gray-600"><Building2 className="w-4 h-4" /> {c.empresa_nome ?? 'Empresa'}</p>
      </div>

      <div className="space-y-1.5 text-sm text-gray-700">
        <p className="flex items-center gap-2"><Calendar className="w-4 h-4 text-indigo-500" /> <span className="capitalize">{formatDiaSemanaBR(c.data_evento)}</span></p>
        <p className="flex items-center gap-2"><Clock className="w-4 h-4 text-indigo-500" /> {formatTimeBR(c.hora_inicio)} às {formatTimeBR(c.hora_fim)}</p>
        <p className="flex items-start gap-2">
          <MapPin className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
          <span>{c.localizacao} · <a href={linkMapa(c.localizacao)} target="_blank" rel="noopener noreferrer" className="font-semibold text-indigo-600 underline">ver no mapa</a></span>
        </p>
        <p className="flex items-center gap-2"><Wallet className="w-4 h-4 text-indigo-500" /> <strong className="text-gray-900">{formatCacheOuCombinar(variasVagas && vaga ? vaga.cache : c.valor_cache)}</strong>
          {c.pagamento_info && <span className="text-gray-600">· {c.pagamento_info}</span>}
        </p>
        {c.observacoes && <p className="flex items-start gap-2"><Info className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" /> {c.observacoes}</p>}
        {c.status === 'confirmado' && c.contato_local && (
          <p className="flex items-start gap-2"><Phone className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
            <span>No dia, procurar: {c.contato_local}
              {zap && <> · <a href={linkWhatsApp(`Oi! Sou recreador(a) escalado(a) para "${c.titulo}".`, c.contato_local)} target="_blank" rel="noopener noreferrer" className="font-semibold text-emerald-700 underline">WhatsApp</a></>}
            </span>
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {c.talentos.map(t => (
          <span key={t} className={`px-2 py-0.5 rounded-full text-xs font-semibold ${meusTalentos.includes(t) ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600'}`}>{t}</span>
        ))}
        {c.talento && !variasVagas && (
          <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
            {c.status === 'confirmado' ? `Sua vaga: ${c.talento}` : `Vaga de ${c.talento}`}
          </span>
        )}
        {c.status !== 'confirmado' && !variasVagas && (
          <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-600">
            {c.vagas_restantes > 0 ? `${c.vagas_restantes} vaga${c.vagas_restantes > 1 ? 's' : ''} restante${c.vagas_restantes > 1 ? 's' : ''}` : 'Vagas preenchidas'}
          </span>
        )}
      </div>

      {variasVagas && (
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-semibold text-gray-800 mb-1">Você serve para mais de uma vaga. Com qual quer ir?</legend>
          {opcoes.map(o => (
            <label key={o.talento} className={`flex items-center gap-3 rounded-xl border p-3 text-sm ${o.restantes <= 0 ? 'opacity-50' : 'cursor-pointer'} ${vaga?.talento === o.talento ? 'border-indigo-500 bg-indigo-50' : 'border-gray-200'}`}>
              <input type="radio" name={`vaga-${c.convite_id}`} className="h-4 w-4 accent-indigo-600" checked={vaga?.talento === o.talento}
                disabled={o.restantes <= 0} onChange={() => setEscolhida(o.talento)} />
              <span className="flex-1 font-semibold text-gray-900">{o.talento}</span>
              <span className="font-bold text-gray-900">{formatCacheOuCombinar(o.cache)}</span>
              <span className="text-xs text-gray-600">{o.restantes > 0 ? `${o.restantes} vaga${o.restantes > 1 ? 's' : ''}` : 'preenchida'}</span>
            </label>
          ))}
        </fieldset>
      )}

      {erro && <p className="text-sm font-medium text-rose-600" role="alert">{erro}</p>}

      {/* Confirmação para ações que não dá para desfazer sozinho */}
      {confirmar ? (
        <div className="rounded-lg bg-gray-50 p-3 space-y-2">
          <p className="text-sm font-semibold text-gray-800">
            {confirmar === 'recusado' ? 'Recusar este convite?' : 'Avisar a empresa que você não vai mais?'}
          </p>
          {confirmar === 'desistiu' && <p className="text-xs text-gray-600">Sua vaga volta a ficar aberta para outra pessoa.</p>}
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" className="flex-1" onClick={() => setConfirmar(null)}>Voltar</Button>
            <Button variant="danger" size="sm" className="flex-1" isLoading={enviando === confirmar} onClick={() => responder(confirmar)}>
              {confirmar === 'recusado' ? 'Sim, recusar' : 'Sim, não vou'}
            </Button>
          </div>
        </div>
      ) : (c.status === 'pendente' || c.status === 'expirado') ? (
        <div className="flex gap-2">
          <Button variant="secondary" size="md" className="flex-1" onClick={() => setConfirmar('recusado')}>Recusar</Button>
          <Button variant="success" size="md" className="flex-[2]" isLoading={enviando === 'confirmado'} disabled={semLugar} onClick={() => responder('confirmado')}>{variasVagas && vaga ? `Aceitar como ${vaga.talento}` : 'Aceitar'}</Button>
        </div>
      ) : c.status === 'recusado' || c.status === 'desistiu' ? (
        <Button variant="outline" size="sm" className="w-full" isLoading={enviando === 'confirmado'} disabled={semLugar} onClick={() => responder('confirmado')}>Mudei de ideia, quero ir</Button>
      ) : c.status === 'confirmado' ? (
        <Button variant="ghost" size="sm" className="w-full text-rose-600" onClick={() => setConfirmar('desistiu')}>Não vou mais poder ir</Button>
      ) : null}
    </Card>
  );
}

function Perfil({ cadastro, nome, email, userId, aoSalvar }: { cadastro: Cadastro; nome: string; email: string; userId: string; aoSalvar: () => void }) {
  const [talentos, setTalentos] = useState(cadastro.especialidades ?? []);
  const [telefone, setTelefone] = useState(cadastro.telefone ?? '');
  const [pix, setPix] = useState(cadastro.pix_chave ?? '');
  const fechada = !!cadastro.equipe_fechada;
  const [rede, setRede] = useState(fechada ? false : cadastro.disponivel_rede);
  const [pausado, setPausado] = useState(cadastro.status === 'indisponivel');
  const [apresentacao, setApresentacao] = useState('');
  const [aval, setAval] = useState<{ liberado: boolean; eventos: number; minimo: number; total: number | null; media: number | null } | null>(null);
  useEffect(() => {
    let vivo = true;
    supabase.from('profissionais').select('apresentacao').eq('user_id', userId).maybeSingle()
      .then(({ data }) => { if (vivo) setApresentacao((data?.apresentacao as string | null) ?? ''); });
    supabase.rpc('minhas_avaliacoes').then(({ data }) => { if (vivo) setAval(data as typeof aval); });
    return () => { vivo = false; };
  }, [userId]);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState('');

  const salvar = async () => {
    setMsg('');
    if (talentos.length === 0) { setMsg('Escolha pelo menos um talento.'); return; }
    if (!telefoneWhatsApp(telefone)) { setMsg('Informe um WhatsApp com DDD, para a empresa falar com você.'); return; }
    setSalvando(true);
    const { error } = await supabase.from('profissionais').update({
      especialidades: talentos,
      telefone,
      pix_chave: pix || null,
      apresentacao: apresentacao.trim() || null,
      ...(fechada ? {} : { disponivel_rede: rede }),
      status: pausado ? 'indisponivel' : 'ativo',
    }).eq('user_id', userId);
    setSalvando(false);
    if (error) toast.error('Não foi possível salvar. Tente de novo.');
    else { toast.success('Dados salvos!'); aoSalvar(); }
  };

  return (
    <Card className="p-5 space-y-4">
      <div>
        <p className="font-bold text-gray-900">{nome}</p>
        <p className="text-sm text-gray-500">{email}</p>
      </div>
      <FotoEDocumentos userId={userId} nome={nome} />
      <Input id="telefone" label="WhatsApp" type="tel" value={telefone} onChange={e => setTelefone(e.target.value)} placeholder="(11) 98888-0000" />
      <Input id="pix" label="Chave PIX (para receber o cachê)" value={pix} onChange={e => setPix(e.target.value)} />
      <p className="text-xs text-gray-500">Para empresas da rede, seu WhatsApp e seu PIX só aparecem depois que você aceita um evento delas (o PIX serve para te pagarem o cachê). Empresas de que você faz parte da equipe veem seu WhatsApp.</p>
      <div>
        <label htmlFor="apresentacao" className="text-sm font-semibold text-gray-700">Minha apresentação (as empresas leem)</label>
        <textarea id="apresentacao" value={apresentacao} onChange={e => setApresentacao(e.target.value)} maxLength={300} rows={4}
          placeholder="Conte em poucas palavras quem você é e como é o seu trabalho. É a sua propaganda para as empresas."
          className="mt-1 w-full rounded-xl border border-gray-200 bg-white p-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500" />
        <p className="text-right text-xs text-gray-400">{apresentacao.length}/300</p>
      </div>
      <TalentoPicker label="Meus talentos" ajuda="Toque para marcar ou desmarcar." value={talentos} onChange={setTalentos} />

      {fechada ? (
        <p className="rounded-lg bg-indigo-50 p-3 text-sm text-indigo-800" data-testid="perfil-equipe-fechada">
          Você faz parte de uma equipe fechada. Seu perfil aparece só para a empresa da sua equipe, e não para outras empresas da rede.
        </p>
      ) : (
        <label className="flex items-start gap-3 text-sm text-gray-700">
          <input type="checkbox" className="mt-1" checked={rede} onChange={e => setRede(e.target.checked)} />
          <span>Aparecer para todas as empresas da rede Margenta (mais convites)</span>
        </label>
      )}
      {!rede && !cadastro.tem_empresa && (
        <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
          Hoje nenhuma empresa consegue te convidar. Marque a opção acima ou peça o link da equipe a uma empresa.
        </p>
      )}
      {aval && (
        <div data-testid="minha-media">
          <p className="text-sm font-semibold text-gray-700 mb-1">Minha média de estrelas</p>
          {!aval.liberado ? (
            <p className="text-xs text-gray-500">Sua média aparece aqui depois de {aval.minimo} eventos confirmados. Você já tem {aval.eventos}.</p>
          ) : aval.media == null ? (
            <p className="text-xs text-gray-500">Nenhuma empresa deu estrelas ainda.</p>
          ) : (
            <p className="flex items-center gap-2 text-sm text-gray-700">
              <Estrelas nota={Number(aval.media)} />
              <span className="font-semibold">{Number(aval.media).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</span>
              <span className="text-gray-500">({aval.total} {aval.total === 1 ? 'avaliação' : 'avaliações'})</span>
            </p>
          )}
        </div>
      )}
      <MinhasEquipes />
      <CartaoAvisos />
      <label className="flex items-start gap-3 text-sm text-gray-700">
        <input type="checkbox" className="mt-1" checked={pausado} onChange={e => setPausado(e.target.checked)} />
        <span>Pausar convites (férias, doença, agenda cheia)</span>
      </label>

      {msg && <p className="text-sm text-indigo-700" role="status">{msg}</p>}
      <Button className="w-full" onClick={salvar} isLoading={salvando}>Salvar</Button>
      <Button variant="secondary" className="w-full" onClick={sair}>Sair da conta</Button>
      <MeusDados tipo="recreador" />
    </Card>
  );
}

/** Empresas de que o recreador faz parte, com o aceite dos dados e a opção de retirar o consentimento e sair. */
function MinhasEquipes() {
  type Equipe = { empresa_id: string; empresa_nome: string; fechada?: boolean; aceite?: string | null };
  const [equipes, setEquipes] = useState<Equipe[] | null>(null);

  const buscar = async (): Promise<Equipe[]> => {
    const [eq, ac] = await Promise.all([supabase.rpc('minhas_equipes'), supabase.rpc('meus_aceites_equipe')]);
    const aceites = new Map(((ac.data as { empresa_id: string; consentimento_em: string | null }[] | null) ?? []).map(a => [a.empresa_id, a.consentimento_em]));
    return ((eq.data as Equipe[] | null) ?? []).map(e => ({ ...e, aceite: aceites.get(e.empresa_id) ?? null }));
  };
  useEffect(() => {
    let vivo = true;
    buscar().then(l => { if (vivo) setEquipes(l); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- busca só ao abrir
  }, []);

  const sairDa = async (e: Equipe) => {
    const texto = e.aceite
      ? `Retirar sua autorização e sair da equipe ${e.empresa_nome}? Você deixa de receber os convites dela e seu CPF e o cadastro que ela guardou com seus dados são apagados.`
      : `Sair da equipe ${e.empresa_nome}? Você deixa de receber os convites dela.`;
    if (!confirm(texto)) return;
    const { error } = e.aceite
      ? await supabase.rpc('retirar_consentimento_equipe', { p_empresa: e.empresa_id })
      : await supabase.rpc('sair_da_equipe', { p_empresa: e.empresa_id });
    if (error) { toast.error('Não foi possível sair. Tente de novo.'); return; }
    toast.success(`Você saiu da equipe ${e.empresa_nome}.`);
    setEquipes(await buscar());
  };

  if (!equipes || equipes.length === 0) return null;
  return (
    <div>
      <p className="text-sm font-semibold text-gray-700 mb-2">Equipes de que você faz parte</p>
      <ul className="space-y-2">
        {equipes.map(e => (
          <li key={e.empresa_id} className="flex items-center justify-between gap-2 rounded-lg border border-gray-100 p-2 text-sm" data-testid="minha-equipe">
            <span className="min-w-0">
              <span className="font-medium text-gray-900">{e.empresa_nome}{e.fechada && <span className="ml-2 text-xs font-normal text-indigo-600">· equipe fechada</span>}</span>
              <span className="block text-xs text-gray-500">{e.aceite ? `Você autorizou o uso dos seus dados (inclusive o CPF) em ${new Date(e.aceite).toLocaleDateString('pt-BR')}.` : 'Sem autorização do CPF para esta empresa. Use o aviso no topo da tela para informar e autorizar.'}</span>
            </span>
            <button onClick={() => sairDa(e)} className="shrink-0 text-xs font-semibold text-rose-600">{e.aceite ? 'Retirar consentimento e sair' : 'Sair'}</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Convida a ligar os avisos no celular. `compacto` some quando já está ligado ou não dá para ligar. */
function CartaoAvisos({ compacto = false }: { compacto?: boolean }) {
  const [estado, setEstado] = useState<EstadoAvisos | null>(null);
  const [ligando, setLigando] = useState(false);

  useEffect(() => {
    let vivo = true;
    estadoAvisos().then(e => { if (vivo) setEstado(e); });
    return () => { vivo = false; };
  }, []);

  const ligar = async () => {
    setLigando(true);
    try {
      const e = await ativarAvisos();
      setEstado(e);
      if (e === 'ligado') toast.success('Avisos ligados! Você vai saber na hora quando surgir vaga.');
      else if (e === 'negado') toast.error('O celular bloqueou os avisos. Libere nas configurações do navegador.');
    } catch {
      toast.error('Não foi possível ligar os avisos. Tente de novo.');
    } finally {
      setLigando(false);
    }
  };

  if (!estado || estado === 'indisponivel') return null;
  if (compacto && estado === 'ligado') return null;
  if (compacto && estado === 'negado') return null;

  return (
    <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-900 space-y-2">
      <p className="flex items-center gap-2 font-semibold"><BellRing className="w-4 h-4" />
        {estado === 'ligado' ? 'Avisos no celular ligados' : 'Saiba na hora quando surgir vaga'}
      </p>
      {estado === 'desligado' && (
        <>
          <p className="text-xs">Quem responde primeiro fica com a vaga. Ligue os avisos para não perder.</p>
          <Button size="sm" className="w-full" onClick={ligar} isLoading={ligando}>Ligar avisos</Button>
        </>
      )}
      {estado === 'precisa_instalar' && (
        <p className="text-xs">No iPhone: toque em Compartilhar e depois em “Adicionar à Tela de Início”. Abra o app por lá e ligue os avisos.</p>
      )}
      {estado === 'negado' && (
        <p className="text-xs">Os avisos estão bloqueados neste navegador. Libere em Configurações do site e volte aqui.</p>
      )}
    </div>
  );
}
