'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAtualizacao } from '@/lib/useAtualizacao';
import { formatTimeBR, formatCurrencyBR, formatDiaSemanaBR, hojeISO, linkWhatsApp, telefoneWhatsApp, eventoAindaVale } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { supabase } from '@/lib/supabase';
import { AuthGuard, useSessao } from '@/components/auth/AuthGuard';
import { sair } from '@/lib/auth';
import { FuncoesEvento, novaFuncao, type Funcao } from '@/components/FuncoesEvento';
import { definirVagasEvento, dispararConvitesParaEvento, traduzirErro, type VagaTalento } from '@/lib/api';
import { PlanoBanner, ModalPagamentoPix, precisaAviso, statusEfetivo, useAssinatura, podeCriarEvento, mensagemLimitePlano } from '@/components/PlanoBanner';
import { toast } from 'sonner';
import { CaixaAvisos } from '@/components/CaixaAvisos';
import { NotificacoesSino } from '@/components/NotificacoesSino';
import { Skeleton, SkeletonCartoes } from '@/components/ui/Skeleton';
import { useLockScroll } from '@/lib/useLockScroll';
import { avisarRecreadores } from '@/lib/push';
import { NomeRecreador } from '@/components/PerfilRecreador';
import { HistoricoRecreadores } from '@/components/HistoricoRecreadores';
import Link from 'next/link';
import { VendaPlano } from '@/components/VendaPlano';
import { pedirVendaPlano } from '@/lib/planos';
import {
  Plus, Calendar, Clock, MapPin, DollarSign, UserPlus, Users,
  CheckCircle, XCircle, AlertCircle, Edit, Ban,
  RefreshCw, X, LogOut, ShieldCheck, MessageCircle, Copy, Star, History,
} from 'lucide-react';
import { Sobreposicao } from '@/components/ui/Sobreposicao';
import { EquipeCadastro } from '@/components/EquipeCadastro';
import { CoordenadoresCadastro } from '@/components/CoordenadoresCadastro';

interface Evento {
  id: string;
  titulo: string;
  cliente: string;
  data_evento: string;
  hora_inicio: string;
  hora_fim: string;
  localizacao: string;
  valor_cache: number;
  perfil_exigido: string;
  talentos_exigidos?: string[];
  evento_vagas?: { talento: string; vagas: number; ordem: number; cache: number | null; a_combinar?: boolean }[];
  vagas_totais: number;
  vagas_confirmadas: number;
  status: string;
  observacoes?: string | null;
  contato_local?: string | null;
  pagamento_info?: string | null;
  abrir_rede_em?: string | null;
  rede_aberta_em?: string | null;
  rede_disparada?: boolean;
}

interface FormData {
  titulo: string;
  cliente: string;
  data_evento: string;
  hora_inicio: string;
  hora_fim: string;
  localizacao: string;
  observacoes: string;
  contato_local: string;
  pagamento_info: string;
}

const FORM_VAZIO: FormData = {
  titulo: '', cliente: '', data_evento: '', hora_inicio: '', hora_fim: '', localizacao: '',
  observacoes: '', contato_local: '', pagamento_info: '',
};

/** Custo previsto do evento: soma de vagas x cachê de cada função. */
function custoEvento(e: Pick<Evento, 'evento_vagas' | 'valor_cache' | 'vagas_totais'>) {
  return e.evento_vagas?.length
    ? e.evento_vagas.reduce((a, v) => (v.a_combinar ? a : a + v.vagas * Number(v.cache ?? e.valor_cache)), 0)
    : Number(e.valor_cache) * e.vagas_totais;
}

/** "R$ 120,00" ou "R$ 120,00 a R$ 200,00" quando as funções pagam valores diferentes. */
function faixaCache(e: Pick<Evento, 'evento_vagas' | 'valor_cache'>) {
  const vs = e.evento_vagas ?? [];
  if (vs.length === 0) return Number(e.valor_cache) > 0 ? formatCurrencyBR(e.valor_cache) : 'A combinar';
  const cs = vs.filter(v => !v.a_combinar).map(v => Number(v.cache ?? e.valor_cache));
  if (cs.length === 0) return 'A combinar';
  const [min, max] = [Math.min(...cs), Math.max(...cs)];
  const faixa = min === max ? formatCurrencyBR(min) : `${formatCurrencyBR(min)} a ${formatCurrencyBR(max)}`;
  return cs.length < vs.length ? `${faixa} (e a combinar)` : faixa;
}

/**
 * Texto pronto para a empresa mandar no grupo de WhatsApp da equipe.
 * Não leva valores (R$): a empresa repassa esta mensagem à própria equipe e o cachê só aparece no app, para quem aceita a vaga.
 */
function textoDivulgacao(e: Pick<Evento, 'titulo' | 'data_evento' | 'hora_inicio' | 'hora_fim' | 'localizacao' | 'talentos_exigidos' | 'perfil_exigido' | 'evento_vagas'>, empresa: string) {
  const funcoes = e.evento_vagas?.length
    ? [...e.evento_vagas].sort((a, b) => a.ordem - b.ordem).map(v => `${v.vagas}× ${v.talento}`).join('\n👥 ')
    : (e.talentos_exigidos?.length ? e.talentos_exigidos : [e.perfil_exigido]).join('\n👥 ');
  const origem = typeof window !== 'undefined' ? window.location.origin : '';
  return `🎈 Vaga de recreação — ${empresa}\n${e.titulo}\n📅 ${formatDiaSemanaBR(e.data_evento)}, ${formatTimeBR(e.hora_inicio)} às ${formatTimeBR(e.hora_fim)}\n📍 ${e.localizacao}\n👥 ${funcoes}\n\nAceite pelo app (quem confirmar primeiro fica com a vaga):\n${origem}/recreador`;
}

export default function ProprietarioPage() {
  return (
    <AuthGuard tipo="proprietario">
      <PainelProprietario />
    </AuthGuard>
  );
}

function PainelProprietario() {
  const { user, perfil } = useSessao();
  const nomeEmpresa = perfil.empresa_nome || perfil.nome;
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingEvento, setEditingEvento] = useState<Evento | null>(null);
  const [submitting, setSubmitting] = useState(false);
  /** Tabela do evento: quantidade - talento - cachê. */
  const [funcoes, setFuncoes] = useState<Funcao[]>([novaFuncao()]);
  const [erroForm, setErroForm] = useState('');
  const [aviso, setAviso] = useState<{ texto: string; evento?: Evento } | null>(null);
  const [escalaDe, setEscalaDe] = useState<Evento | null>(null);
  const [showEquipe, setShowEquipe] = useState(false);
  const [showHistorico, setShowHistorico] = useState(false);
  /** Horas só-favoritos pedidas no evento novo ('' = convida todos de uma vez). */
  const [horasFavoritos, setHorasFavoritos] = useState('');
  const [convidarRede, setConvidarRede] = useState(false);
  const [temFavoritos, setTemFavoritos] = useState(false);
  const { assinatura, recarregar: recarregarAssinatura } = useAssinatura(user.id);
  const [showAssinatura, setShowAssinatura] = useState(false);
  const [formData, setFormData] = useState<FormData>(FORM_VAZIO);
  /** Atalho do painel Margenta: só aparece para quem está na tabela admins. */
  const [ehAdmin, setEhAdmin] = useState(false);
  useEffect(() => { supabase.rpc('sou_admin').then(({ data }) => setEhAdmin(data === true)); }, []);
  useLockScroll(showModal || !!escalaDe || showEquipe || showAssinatura || showHistorico);

  useEffect(() => {
    supabase.from('empresa_recreador_notas').select('profissional_id', { count: 'exact', head: true }).eq('favorito', true)
      .then(({ count }) => setTemFavoritos((count ?? 0) > 0));
  }, [showHistorico]);

  const buscar = useCallback(() => supabase
    .from('eventos')
    .select('*, evento_vagas(talento, vagas, ordem, cache, a_combinar)')
    .eq('proprietario_id', user.id)
    .order('data_evento', { ascending: true })
    .order('hora_inicio', { ascending: true }), [user.id]);

  const carregarEventos = useCallback(async (silencioso = false) => {
    if (!silencioso) setLoading(true);
    const { data, error } = await buscar();
    if (!error && data) setEventos(data as Evento[]);
    setLoading(false);
  }, [buscar]);

  useEffect(() => {
    let vivo = true;
    const aplicar = ({ data, error }: Awaited<ReturnType<typeof buscar>>) => {
      if (!vivo) return;
      if (!error && data) setEventos(data as Evento[]);
      setLoading(false);
    };
    buscar().then(aplicar);
    // Ao voltar para a aba (ex.: depois do WhatsApp), mostra quem confirmou nesse meio tempo
    const aoVoltar = () => { if (document.visibilityState === 'visible') buscar().then(aplicar); };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => { vivo = false; document.removeEventListener('visibilitychange', aoVoltar); };
  }, [buscar]);
  // Vagas confirmadas e status das festas se atualizam sozinhos (pausa enquanto o formulário está aberto).
  useAtualizacao(() => carregarEventos(true), 15000, !showModal);

  const set = (campo: keyof FormData) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setFormData(f => ({ ...f, [campo]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErroForm('');
    if (funcoes.some(f => !f.talento)) { setErroForm('Escolha o talento de todas as linhas (ou remova a linha vazia).'); return; }
    // Na edição, só reclama se a data foi mudada para o passado
    if (formData.data_evento < hojeISO() && (!editingEvento || formData.data_evento !== editingEvento.data_evento)) {
      setErroForm('A data do evento já passou.'); return;
    }
    if (formData.hora_fim === formData.hora_inicio) { setErroForm('O horário de fim precisa ser diferente do início.'); return; }
    const vagasLista: VagaTalento[] = funcoes.map(f => (f.combinar
      ? { talento: f.talento, vagas: Math.floor(Number(f.qtd)), a_combinar: true }
      : { talento: f.talento, vagas: Math.floor(Number(f.qtd)), cache: Number(f.cache) }));
    if (vagasLista.some(v => !(v.vagas >= 1))) { setErroForm('Cada linha precisa de pelo menos 1 vaga.'); return; }
    if (vagasLista.some(v => !v.a_combinar && !((v.cache ?? 0) > 0))) { setErroForm('Informe o cachê de todas as linhas ou marque "A combinar".'); return; }
    if (new Set(vagasLista.map(v => v.talento)).size !== vagasLista.length) { setErroForm('Cada talento só pode aparecer em uma linha. Some as quantidades.'); return; }
    const talentos = vagasLista.map(v => v.talento);
    const totalVagas = vagasLista.reduce((a, v) => a + v.vagas, 0);
    // Todas "a combinar": o evento guarda 0 (a coluna não aceita vazio); o banco recalcula ao gravar as vagas
    const maiorCache = Math.max(0, ...vagasLista.map(v => v.cache ?? 0));

    const payload = {
      titulo: formData.titulo.trim(),
      cliente: formData.cliente.trim(),
      data_evento: formData.data_evento,
      hora_inicio: formData.hora_inicio,
      hora_fim: formData.hora_fim,
      localizacao: formData.localizacao.trim(),
      observacoes: formData.observacoes.trim() || null,
      contato_local: formData.contato_local.trim() || null,
      pagamento_info: formData.pagamento_info.trim() || null,
    };

    // Mudança que pesa na decisão de quem já confirmou: avisa antes de salvar
    const o = editingEvento;
    const muda = !!o && (o.data_evento !== payload.data_evento || formatTimeBR(o.hora_inicio) !== formatTimeBR(payload.hora_inicio)
      || formatTimeBR(o.hora_fim) !== formatTimeBR(payload.hora_fim) || o.localizacao !== payload.localizacao
      || vagasLista.some(v => { const antes = o.evento_vagas?.find(x => x.talento === v.talento); return !!antes && !antes.a_combinar && !v.a_combinar && Number(antes.cache ?? o.valor_cache) !== v.cache; }));
    if (o && o.vagas_confirmadas > 0) {
      if (muda && !confirm(`Você mudou data, horário, local ou cachê. ${o.vagas_confirmadas} recreador(es) confirmado(s) vão precisar aceitar de novo. Continuar?`)) return;
    }

    setSubmitting(true);
    try {
      let eventoId: string;
      if (editingEvento) {
        const { error } = await supabase.from('eventos').update(payload).eq('id', editingEvento.id).eq('proprietario_id', user.id);
        if (error) throw error;
        eventoId = editingEvento.id;
      } else {
        const { data, error } = await supabase
          .from('eventos')
          // talentos e vagas entram de verdade em definirVagasEvento, logo abaixo
          .insert([{ ...payload, valor_cache: maiorCache, perfil_exigido: talentos.join(', '), talentos_exigidos: talentos, vagas_totais: totalVagas, proprietario_id: user.id }])
          .select('id')
          .single();
        if (error) throw error;
        eventoId = data.id;
      }
      // Vagas por talento: o banco confere que ninguém confirmado fica sem vaga
      try {
        await definirVagasEvento(eventoId, vagasLista);
      } catch (errVagas) {
        if (!editingEvento) toast.error('Evento criado, mas as vagas por talento não foram salvas. Toque em Editar e Salvar de novo.');
        throw errVagas;
      }
      // Convida quem tem algum dos talentos (na edição, só quem ainda não foi convidado)
      // O evento já está salvo: se convidar falhar, avisa sem dizer que "não salvou"
      let novos = 0;
      try {
        // A rede só é convidada se a empresa mandar (caixinha) ou se já tinha sido convidada antes (edição)
        const convidarAgora = editingEvento ? editingEvento.rede_disparada !== false : convidarRede;
        if (convidarAgora) novos = await dispararConvitesParaEvento(eventoId, !editingEvento && horasFavoritos ? Number(horasFavoritos) : undefined);
      } catch {
        toast.error('Evento salvo, mas os convites não foram enviados. Toque em Editar e Salvar para tentar de novo.');
      }
      // Aviso no celular (não trava a tela)
      if (muda) void avisarRecreadores(eventoId, 'mudou');
      else if (novos > 0) void avisarRecreadores(eventoId, 'convite');
      const salvo = { ...payload, id: eventoId, valor_cache: maiorCache, vagas_totais: totalVagas,
        evento_vagas: vagasLista.map((v, i) => ({ ...v, cache: v.cache ?? null, ordem: i + 1 })) } as unknown as Evento;
      setAviso({
        evento: salvo,
        texto: novos > 0
          ? `${novos} recreador${novos > 1 ? 'es' : ''} convidado${novos > 1 ? 's' : ''} para "${payload.titulo}". Avise sua equipe no WhatsApp para responderem mais rápido.`
          : editingEvento
            ? `Evento "${payload.titulo}" salvo.`
            : convidarRede
              ? `Evento "${payload.titulo}" criado, mas ainda não há recreadores com esses talentos. Convide sua equipe para o app.`
              : `Evento "${payload.titulo}" criado. Em "Quem vai" você escala alguém da equipe ou convida a rede quando quiser.`,
      });
      carregarEventos(true);
      if (!editingEvento) recarregarAssinatura();
      setShowModal(false);
    } catch (err) {
      console.error(err);
      if (String((err as { message?: string })?.message).includes('PLANO_LIMITE_TESTE')) pedirVendaPlano();
      setErroForm(mensagemLimitePlano(err) ?? traduzirErro(err, 'Não foi possível salvar o evento. Tente novamente.'));
    } finally {
      setSubmitting(false);
    }
  };

  const abrirNovo = () => {
    if (!podeCriarEvento(assinatura)) { if (assinatura && statusEfetivo(assinatura) === 'teste') pedirVendaPlano(); else setShowAssinatura(true); return; }
    setEditingEvento(null);
    setHorasFavoritos('');
    setFormData(FORM_VAZIO);
    setFuncoes([novaFuncao()]);
    setErroForm('');
    setShowModal(true);
  };

  const handleEdit = (evento: Evento) => {
    setEditingEvento(evento);
    setErroForm('');
    const vs = [...(evento.evento_vagas ?? [])].sort((a, b) => a.ordem - b.ordem);
    const nomes = evento.talentos_exigidos?.length ? evento.talentos_exigidos : evento.perfil_exigido ? [evento.perfil_exigido] : [];
    setFuncoes(vs.length
      ? vs.map(v => novaFuncao({ qtd: String(v.vagas), talento: v.talento, cache: v.a_combinar ? '' : String(v.cache ?? evento.valor_cache), combinar: !!v.a_combinar }))
      : nomes.map(t => novaFuncao({ talento: t, cache: Number(evento.valor_cache) > 0 ? String(evento.valor_cache) : '', combinar: !(Number(evento.valor_cache) > 0) })));
    setFormData({
      titulo: evento.titulo,
      cliente: evento.cliente,
      data_evento: evento.data_evento,
      hora_inicio: formatTimeBR(evento.hora_inicio),
      hora_fim: formatTimeBR(evento.hora_fim),
      localizacao: evento.localizacao,
      observacoes: evento.observacoes ?? '',
      contato_local: evento.contato_local ?? '',
      pagamento_info: evento.pagamento_info ?? '',
    });
    setShowModal(true);
  };

  const handleCancelar = async (evento: Evento) => {
    const quem = evento.vagas_confirmadas > 0 ? ` Os ${evento.vagas_confirmadas} confirmado(s) verão o aviso no app; avise também pelo WhatsApp.` : '';
    if (!confirm(`Cancelar "${evento.titulo}"?${quem}`)) return;
    const { error } = await supabase.from('eventos').update({ status: 'cancelado' }).eq('id', evento.id).eq('proprietario_id', user.id);
    if (error) {
      toast.error(traduzirErro(error, 'Não foi possível cancelar. Tente de novo.'));
    } else {
      toast.success(`Evento "${evento.titulo}" cancelado.`);
      void avisarRecreadores(evento.id, 'cancelado');
    }
    carregarEventos(true);
  };

  const abrirRede = async (evento: Evento) => {
    const { data, error } = await supabase.rpc('abrir_rede_evento', { p_evento: evento.id });
    if (error) { toast.error(traduzirErro(error)); return; }
    toast.success(`Evento aberto para todos${data ? `: ${data} convite${data > 1 ? 's' : ''} novo${data > 1 ? 's' : ''}` : ''}.`);
    if (data > 0) void avisarRecreadores(evento.id, 'convite');
    carregarEventos(true);
  };

  const vale = (e: Evento) => eventoAindaVale(e.data_evento, e.hora_inicio, e.hora_fim);
  const proximos = eventos.filter(e => vale(e) && e.status !== 'cancelado');
  const passadosOuCancelados = eventos.filter(e => !vale(e) || e.status === 'cancelado').reverse();
  const vagasFaltando = proximos.reduce((acc, e) => acc + Math.max(e.vagas_totais - e.vagas_confirmadas, 0), 0);

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-indigo-600 text-white py-4 safe-top sticky top-0 z-40 shadow-lg">
        <div className="container-app px-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center font-bold">M</div>
            <div>
              <h1 className="font-bold text-lg">Margenta Recreação</h1>
              <p className="text-xs text-indigo-100">{nomeEmpresa}</p>
            </div>
            <NotificacoesSino empresaId={user.id} />
          </div>
          <div className="flex gap-2">
            {ehAdmin && (
              <Link href="/admin" className="inline-flex items-center rounded-md px-3 py-1.5 text-sm font-medium text-white hover:bg-white/10" title="Painel Margenta">
                <ShieldCheck className="w-4 h-4 sm:mr-1" /><span className="hidden sm:inline">Admin</span>
              </Link>
            )}
            <Link href="/proprietario/crm" className="inline-flex items-center rounded-md px-3 py-1.5 text-sm font-medium text-white hover:bg-white/10" title="Meus clientes">
              <Users className="w-4 h-4 sm:mr-1" /><span className="hidden sm:inline">Clientes</span>
            </Link>
            <Button variant="ghost" size="sm" onClick={() => carregarEventos()} className="text-white hover:bg-white/10" aria-label="Atualizar" title="Atualizar"><RefreshCw className="w-4 h-4" /></Button>
            <Button variant="ghost" size="sm" onClick={sair} className="text-white hover:bg-white/10" aria-label="Sair" title="Sair"><LogOut className="w-4 h-4 sm:mr-1" /><span className="hidden sm:inline">Sair</span></Button>
            <Button size="sm" onClick={abrirNovo} className="bg-white text-indigo-600 hover:bg-indigo-50"><Plus className="w-4 h-4 mr-1" /> Novo</Button>
          </div>
        </div>
      </header>

      <main className="container-app px-4 py-6">
        {precisaAviso(assinatura) && <PlanoBanner assinatura={assinatura} abrirPagamento={() => setShowAssinatura(true)} linkAssinatura="/proprietario/crm?aba=assinatura" />}
        <div className="mb-6 empty:hidden"><CaixaAvisos aoMudar={() => carregarEventos(true)} /></div>
        {showAssinatura && (
          <ModalPagamentoPix empresaId={user.id} valor={assinatura?.valor ?? 150}
            onClose={() => setShowAssinatura(false)} onInformado={recarregarAssinatura} />
        )}
        {aviso && (
          <div className="mb-6 rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-800 space-y-3" role="status">
            <div className="flex items-start justify-between gap-3">
              <span className="flex items-center gap-2"><CheckCircle className="w-5 h-5 shrink-0" /> {aviso.texto}</span>
              <button onClick={() => setAviso(null)} aria-label="Fechar aviso"><X className="w-4 h-4" /></button>
            </div>
            {aviso.evento && (
              <a href={linkWhatsApp(textoDivulgacao(aviso.evento, nomeEmpresa))} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700">
                <MessageCircle className="w-4 h-4" /> Avisar no WhatsApp
              </a>
            )}
          </div>
        )}

        <button onClick={() => setShowEquipe(true)} className="mb-6 w-full flex items-center gap-3 rounded-xl border-2 border-dashed border-indigo-200 bg-white p-4 text-left hover:border-indigo-400">
          <UserPlus className="w-6 h-6 text-indigo-600 shrink-0" />
          <span>
            <span className="block font-bold text-gray-900">Convidar minha equipe</span>
            <span className="block text-sm text-gray-500">Mande um link no WhatsApp. Quem se cadastrar por ele entra na sua equipe.</span>
          </span>
        </button>

        <button onClick={() => setShowHistorico(true)} className="mb-6 w-full flex items-center gap-3 rounded-xl border-2 border-dashed border-amber-200 bg-white p-4 text-left hover:border-amber-400">
          <History className="w-6 h-6 text-amber-600 shrink-0" />
          <span>
            <span className="block font-bold text-gray-900">Já trabalharam comigo</span>
            <span className="block text-sm text-gray-500">Seu histórico de recreadores: favoritos, notas privadas e convite direto.</span>
          </span>
        </button>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <StatCard title="Próximos" value={proximos.length} icon={Calendar} color="bg-indigo-500" />
          <StatCard title="Completos" value={proximos.filter(e => e.status === 'preenchido').length} icon={CheckCircle} color="bg-emerald-500" />
          <StatCard title="Vagas faltando" value={vagasFaltando} icon={AlertCircle} color="bg-rose-500" />
          <StatCard title="Cachês previstos" value={formatCurrencyBR(proximos.reduce((acc, e) => acc + custoEvento(e), 0))} icon={DollarSign} color="bg-amber-500" />
        </div>

        <div className="grid gap-4 xl:grid-cols-2 items-start">
          {loading ? <SkeletonCartoes /> :
            proximos.length === 0 ? <div className="text-center py-16 text-gray-500 xl:col-span-2">Nenhum evento futuro. Toque em “Novo” para criar.</div> :
            proximos.map(e => (
              <CartaoEvento key={e.id} e={e} empresa={nomeEmpresa}
                onEscala={() => setEscalaDe(e)} onEditar={() => handleEdit(e)} onCancelar={() => handleCancelar(e)} onAbrirRede={() => abrirRede(e)} />
            ))
          }
          {!loading && passadosOuCancelados.length > 0 && (
            <details className="rounded-xl bg-white border border-gray-200 p-4 xl:col-span-2">
              <summary className="font-semibold text-gray-700 cursor-pointer">Passados e cancelados ({passadosOuCancelados.length})</summary>
              <div className="mt-4 space-y-3">
                {passadosOuCancelados.map(e => (
                  <div key={e.id} className="flex items-center justify-between gap-3 border-b border-gray-100 pb-3 text-sm">
                    <div>
                      <p className="font-semibold text-gray-900">{e.titulo} {e.status === 'cancelado' && <span className="text-rose-600">(cancelado)</span>}</p>
                      <p className="text-gray-500">{formatDiaSemanaBR(e.data_evento)} · {e.vagas_confirmadas}/{e.vagas_totais} confirmados</p>
                    </div>
                    <div className="flex gap-1">
                      <Button variant="ghost" size="sm" onClick={() => setEscalaDe(e)} title="Ver escala"><Users className="w-4 h-4" /></Button>
                    </div>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
        <VendaPlano empresaId={user.id} />
      </main>

      {escalaDe && <ModalEscala evento={escalaDe} onClose={() => { setEscalaDe(null); carregarEventos(true); }} />}
      {showHistorico && (
        <HistoricoRecreadores
          eventosAbertos={proximos.filter(e => e.vagas_confirmadas < e.vagas_totais).map(e => ({ id: e.id, titulo: e.titulo, data_evento: e.data_evento }))}
          onClose={() => setShowHistorico(false)} />
      )}
      {showEquipe && <ModalEquipe empresaId={user.id} empresa={nomeEmpresa} onClose={() => setShowEquipe(false)} />}

      {showModal && (
        <Sobreposicao onClose={() => setShowModal(false)} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
          <Card className="w-full max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto">
            <CardHeader className="flex flex-row items-center justify-between">
              <h2 className="text-xl font-bold text-gray-900">{editingEvento ? 'Editar' : 'Novo'} Evento</h2>
              <button onClick={() => setShowModal(false)} aria-label="Fechar" className="rounded-lg p-1 text-indigo-600 hover:bg-indigo-50"><X className="w-6 h-6" /></button>
            </CardHeader>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <Input id="titulo" label="Título (o recreador vê)" placeholder="Ex.: Aniversário 5 anos, tema dinossauro" value={formData.titulo} onChange={set('titulo')} required />
              <Input id="cliente" label="Cliente (só você vê)" value={formData.cliente} onChange={set('cliente')} required />
 <div className="grid grid-cols-1 gap-4">
                <Input id="data" label="Data" type="date" min={editingEvento && editingEvento.data_evento < hojeISO() ? undefined : hojeISO()} value={formData.data_evento} onChange={set('data_evento')} required />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Input id="inicio" label="Início" type="time" value={formData.hora_inicio} onChange={set('hora_inicio')} required />
                <Input id="fim" label="Fim" type="time" value={formData.hora_fim} onChange={set('hora_fim')} required />
              </div>
              <Input id="local" label="Endereço" placeholder="Rua, número, bairro, cidade" value={formData.localizacao} onChange={set('localizacao')} required />
              <Input id="pagamento" label="Pagamento do cachê" placeholder="Ex.: PIX até 2 dias depois" value={formData.pagamento_info} onChange={set('pagamento_info')} />
              <Input id="contato" label="Contato no dia (aparece para quem confirmar)" placeholder="Ex.: Carla (11) 98888-0000" value={formData.contato_local} onChange={set('contato_local')} />
              <div>
                <label htmlFor="obs" className="block text-sm font-semibold text-gray-700 mb-1.5">Instruções para o recreador</label>
                <textarea id="obs" rows={3} value={formData.observacoes} onChange={set('observacoes')}
                  placeholder="Ex.: chegar 30 min antes, camiseta branca, estacionamento na rua de trás"
                  className="w-full px-4 py-3 rounded-xl border border-gray-200 bg-white text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500" />
              </div>
              <FuncoesEvento value={funcoes} onChange={setFuncoes} />
              {!editingEvento && (
                <label className="flex items-start gap-2 rounded-xl bg-indigo-50 border border-indigo-100 p-3 text-sm text-indigo-900">
                  <input id="convidar-rede" type="checkbox" className="mt-0.5" checked={convidarRede} onChange={e => setConvidarRede(e.target.checked)} />
                  <span><b>Convidar a rede de recreadores agora</b><br /><span className="text-xs">Sem marcar, ninguém é convidado sozinho: você escala quem é da equipe ou convida a rede depois, em &quot;Quem vai&quot;.</span></span>
                </label>
              )}
              {!editingEvento && convidarRede && temFavoritos && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900 space-y-2">
                  <label htmlFor="favoritos-primeiro" className="flex items-center gap-2 font-semibold"><Star className="w-4 h-4" /> Oferecer primeiro aos meus favoritos</label>
                  <select id="favoritos-primeiro" value={horasFavoritos} onChange={e => setHorasFavoritos(e.target.value)}
                    className="w-full rounded-xl border border-amber-200 bg-white p-2 text-gray-900">
                    <option value="">Não, convidar todos de uma vez</option>
                    <option value="6">Sim, por 6 horas</option>
                    <option value="24">Sim, por 24 horas</option>
                    <option value="48">Sim, por 48 horas</option>
                  </select>
                  <p className="text-xs text-amber-800">Depois desse prazo o evento abre sozinho para o resto da equipe e da rede.</p>
                </div>
              )}
              {erroForm && <p className="text-sm font-medium text-rose-600" role="alert">{erroForm}</p>}
              <Button type="submit" className="w-full py-4 mt-4" isLoading={submitting}>{editingEvento ? 'Salvar' : convidarRede ? 'Criar e convidar' : 'Criar evento'}</Button>
            </form>
          </Card>
        </Sobreposicao>
      )}
    </div>
  );
}

function CartaoEvento({ e, empresa, onEscala, onEditar, onCancelar, onAbrirRede }: {
  e: Evento; empresa: string; onEscala: () => void; onEditar: () => void; onCancelar: () => void; onAbrirRede: () => void;
}) {
  const soFavoritos = !!e.abrir_rede_em && !e.rede_aberta_em && new Date(e.abrir_rede_em) > new Date();
  const faltam = Math.max(e.vagas_totais - e.vagas_confirmadas, 0);
  const status = faltam === 0
    ? { label: 'Completo', color: 'bg-emerald-100 text-emerald-800', Icon: CheckCircle }
    : e.vagas_confirmadas > 0
      ? { label: `${e.vagas_confirmadas}/${e.vagas_totais} · faltam ${faltam}`, color: 'bg-amber-100 text-amber-800', Icon: AlertCircle }
      : { label: `0/${e.vagas_totais} · ninguém ainda`, color: 'bg-rose-100 text-rose-800', Icon: XCircle };

  return (
    <Card className="hover:shadow-md transition-shadow">
      <div className="p-5">
        <div className="flex justify-between items-start gap-3 mb-4">
          <div>
            <h3 className="font-bold text-lg text-gray-900">{e.titulo}</h3>
            <p className="text-sm text-gray-500">{e.cliente}</p>
          </div>
          <span className={`px-2.5 py-1 rounded-full text-xs font-bold flex items-center gap-1 whitespace-nowrap ${status.color}`}>
            <status.Icon className="w-3 h-3" /> {status.label}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3 text-sm text-gray-600 mb-4">
          <div className="flex items-center gap-2"><Calendar className="w-4 h-4 text-indigo-500" /> <span className="capitalize">{formatDiaSemanaBR(e.data_evento)}</span></div>
          <div className="flex items-center gap-2"><Clock className="w-4 h-4 text-indigo-500" /> {formatTimeBR(e.hora_inicio)} - {formatTimeBR(e.hora_fim)}</div>
          <div className="flex items-center gap-2"><MapPin className="w-4 h-4 text-indigo-500" /> <span className="truncate">{e.localizacao}</span></div>
          <div className="flex items-center gap-2"><DollarSign className="w-4 h-4 text-indigo-500" /> {faixaCache(e)}</div>
        </div>
        <div className="flex flex-wrap gap-1.5 mb-4">
          {(e.evento_vagas?.length
            ? [...e.evento_vagas].sort((a, b) => a.ordem - b.ordem).map(v => ({ t: `${v.talento} · ${v.a_combinar ? 'a combinar' : formatCurrencyBR(v.cache ?? e.valor_cache)}`, n: v.vagas }))
            : (e.talentos_exigidos?.length ? e.talentos_exigidos : [e.perfil_exigido]).map(t => ({ t, n: 0 }))
          ).map(({ t, n }) => (
            <span key={t} className="px-2 py-0.5 rounded-full bg-indigo-50 text-xs font-semibold text-indigo-700">{n > 0 ? `${n}× ${t}` : t}</span>
          ))}
        </div>
        {soFavoritos && (
          <p className="mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900">
            <Star className="w-4 h-4" /> Só favoritos até {new Date(e.abrir_rede_em as string).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}.
            <button onClick={onAbrirRede} className="font-semibold underline">Abrir para todos agora</button>
          </p>
        )}
        <div className="flex flex-wrap gap-2 pt-4 border-t border-gray-100">
          <Button size="sm" onClick={onEscala}><Users className="w-4 h-4" /> Quem vai</Button>
          {faltam > 0 && (
            <a href={linkWhatsApp(textoDivulgacao(e, empresa))} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50">
              <MessageCircle className="w-4 h-4" /> Divulgar
            </a>
          )}
          <Button variant="ghost" size="sm" onClick={onEditar} title="Editar"><Edit className="w-4 h-4" /> Editar</Button>
          <Button variant="ghost" size="sm" onClick={onCancelar} className="text-rose-600" title="Cancelar evento"><Ban className="w-4 h-4" /> Cancelar</Button>
        </div>
      </div>
    </Card>
  );
}

interface LinhaEscala {
  convite_id: string;
  status: string;
  respondido_em: string | null;
  aviso: string | null;
  nome: string;
  especialidades: string[];
  telefone: string | null;
  da_minha_equipe: boolean;
  pix_chave: string | null;
  talento: string | null;
  profissional_id: string;
}

const ROTULO: Record<string, { t: string; c: string }> = {
  confirmado: { t: 'Confirmado', c: 'bg-emerald-100 text-emerald-800' },
  pendente: { t: 'Aguardando aceite', c: 'bg-amber-100 text-amber-800' },
  recusado: { t: 'Recusou', c: 'bg-gray-100 text-gray-600' },
  desistiu: { t: 'Desistiu', c: 'bg-rose-100 text-rose-800' },
  removido: { t: 'Removido', c: 'bg-gray-100 text-gray-500' },
  expirado: { t: 'Vaga já preenchida', c: 'bg-gray-100 text-gray-500' },
};

interface CandidatoEquipe { profissional_id: string; nome: string; especialidades: string[]; interna: boolean; disponibilidade: string | null; convite_status: string | null }

/** Quem foi convidado, quem confirmou (com WhatsApp) e quem saiu. Permite tirar alguém da escala. */
function ModalEscala({ evento, onClose }: { evento: Evento; onClose: () => void }) {
  const [linhas, setLinhas] = useState<LinhaEscala[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [dispDia, setDispDia] = useState<Record<string, string>>({});
  // Quem escalou/tirou cada pessoa (ações do coordenador ficam registradas)
  const [autores, setAutores] = useState<Record<string, { acao: string; por_nome: string; externo: boolean }>>({});

  useEffect(() => {
    let vivo = true;
    supabase.from('escala_historico').select('profissional_id,acao,por_nome,externo,em').eq('evento_id', evento.id).order('em', { ascending: true })
      .then(({ data }) => {
        if (!vivo || !data) return;
        const m: Record<string, { acao: string; por_nome: string; externo: boolean }> = {};
        for (const h of data as { profissional_id: string; acao: string; por_nome: string; externo: boolean }[]) m[h.profissional_id] = { acao: h.acao, por_nome: h.por_nome, externo: h.externo };
        setAutores(m);
      });
    return () => { vivo = false; };
  }, [evento.id]);

  useEffect(() => {
    let vivo = true;
    supabase.rpc('disponibilidade_do_dia', { p_dia: evento.data_evento }).then(({ data }) => {
      if (vivo && data) setDispDia(Object.fromEntries((data as { profissional_id: string; status: string }[]).map(d => [d.profissional_id, d.status])));
    });
    return () => { vivo = false; };
  }, [evento.data_evento]);

  const aplicar = useCallback(({ data, error }: { data: unknown; error: unknown }) => {
    if (error) setErro(traduzirErro(error)); else { setErro(''); setLinhas(((data as LinhaEscala[]) ?? []).filter(l => l.status !== 'expirado')); }
    setCarregando(false);
  }, []);

  const [cands, setCands] = useState<CandidatoEquipe[]>([]);
  const [escolha, setEscolha] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [redeOk, setRedeOk] = useState(evento.rede_disparada !== false);

  const carregar = useCallback(async () => {
    const [esc, c] = await Promise.all([supabase.rpc('escala_do_evento', { p_evento: evento.id }), supabase.rpc('empresa_candidatos', { p_evento: evento.id })]);
    aplicar(esc);
    setCands((c.data as CandidatoEquipe[]) ?? []);
  }, [evento.id, aplicar]);

  useEffect(() => {
    let vivo = true;
    Promise.all([supabase.rpc('escala_do_evento', { p_evento: evento.id }), supabase.rpc('empresa_candidatos', { p_evento: evento.id })])
      .then(([r, c]) => { if (vivo) { aplicar(r); setCands((c.data as CandidatoEquipe[]) ?? []); } });
    return () => { vivo = false; };
  }, [evento.id, aplicar]);
  // Resposta do recreador ao convite aparece na escala sem fechar e abrir de novo.
  useAtualizacao(() => { if (!ocupado) return carregar(); });

  const remover = async (l: LinhaEscala) => {
    if (!confirm(`Tirar ${l.nome} da escala? A vaga volta a ficar aberta e a pessoa vê o aviso no app.`)) return;
    const { error } = await supabase.rpc('empresa_remover_convite', { p_convite: l.convite_id });
    if (error) {
      toast.error(traduzirErro(error));
    } else {
      toast.success(`${l.nome} removido da escala.`);
      void avisarRecreadores(evento.id, 'avisos');
      carregar();
    }
  };

  const vagaDe = (c: CandidatoEquipe): string | undefined => {
    if (escolha[c.profissional_id]) return escolha[c.profissional_id];
    const abertas = vagasEvento.find(v => linhas.filter(l => l.talento === v.talento && l.status === 'confirmado').length < v.vagas);
    return (abertas ?? vagasEvento[0])?.talento;
  };
  const escalarEquipe = async (c: CandidatoEquipe) => {
    setOcupado(c.profissional_id);
    const { data, error } = await supabase.rpc('empresa_escalar', { p_evento: evento.id, p_prof: c.profissional_id, p_talento: vagaDe(c) ?? null });
    setOcupado(null);
    if (error) { toast.error(traduzirErro(error)); return; }
    toast.success(data === 'ja_na_escala' ? `${c.nome} já está na escala.` : `${c.nome} foi escalado e precisa aceitar no app.`);
    if (data === 'convidado') void avisarRecreadores(evento.id, 'convite');
    carregar();
  };
  const convidarARede = async () => {
    setOcupado('rede');
    const { data, error } = await supabase.rpc('convidar_evento', { p_evento: evento.id });
    setOcupado(null);
    if (error) { toast.error(traduzirErro(error)); return; }
    setRedeOk(true);
    toast.success(data > 0 ? `${data} recreador${data > 1 ? 'es' : ''} da rede convidado${data > 1 ? 's' : ''}.` : 'Rede convidada; ainda não há recreadores com esses talentos.');
    if (data > 0) void avisarRecreadores(evento.id, 'convite');
    carregar();
  };

  const chamarDeNovo = async (l: LinhaEscala) => {
    const { error } = await supabase.rpc('empresa_reconvidar', { p_convite: l.convite_id });
    if (error) toast.error(traduzirErro(error));
    else { toast.success(`${l.nome} foi chamado de novo.`); carregar(); }
  };

  const copiarPix = async (l: LinhaEscala) => {
    try { await navigator.clipboard.writeText(l.pix_chave ?? ''); toast.success(`PIX de ${l.nome} copiado.`); }
    catch { toast.error('Não foi possível copiar. Selecione o PIX e copie.'); }
  };

  const confirmados = linhas.filter(l => l.status === 'confirmado');
  const vagasEvento = [...(evento.evento_vagas ?? [])].sort((a, b) => a.ordem - b.ordem);
  const grupos = [
    ...vagasEvento.map(v => ({ talento: v.talento, vagas: v.vagas as number | null })),
    ...Array.from(new Set(linhas.map(l => l.talento ?? 'Sem talento definido')))
      .filter(t => !vagasEvento.some(v => v.talento === t)).map(t => ({ talento: t, vagas: null })),
  ];
  const msgEquipe = `Oi! Sobre "${evento.titulo}" (${formatDiaSemanaBR(evento.data_evento)}, ${formatTimeBR(evento.hora_inicio)}): `;

  return (
    <Sobreposicao onClose={onClose} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
      <Card className="w-full max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto">
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Quem vai</h2>
            <p className="text-sm text-gray-500">{evento.titulo} · {confirmados.length}/{evento.vagas_totais} confirmados</p>
          </div>
          <button onClick={onClose} aria-label="Fechar" className="rounded-lg p-1 text-indigo-600 hover:bg-indigo-50"><X className="w-6 h-6" /></button>
        </CardHeader>
        <div className="p-6 space-y-3">
          {erro && <p className="text-sm text-rose-600" role="alert">{erro}</p>}
          {carregando ? <div className="space-y-2"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></div> :
            linhas.length === 0 ? <p className="text-sm text-gray-500">Ninguém foi convidado ainda. Convide sua equipe ou divulgue no WhatsApp.</p> :
            grupos.map(g => {
              const doGrupo = linhas.filter(l => (l.talento ?? 'Sem talento definido') === g.talento);
              const conf = doGrupo.filter(l => l.status === 'confirmado').length;
              return (
              <section key={g.talento} aria-label={`Vaga de ${g.talento}`} className="space-y-2">
                <h3 className="flex items-center justify-between text-sm font-bold text-gray-800 pt-2">
                  <span>{g.talento}</span>
                  <span className={conf === g.vagas ? 'text-emerald-700' : 'text-amber-700'}>{g.vagas ? `${conf}/${g.vagas} confirmados` : `${conf} confirmados`}</span>
                </h3>
                {doGrupo.length === 0 && <p className="text-xs text-gray-500">Ninguém convidado para esta vaga ainda.</p>}
                {doGrupo.map(l => (
              <div key={l.convite_id} className="flex items-center justify-between gap-3 rounded-xl border border-gray-100 p-3">
                <div className="min-w-0">
                  <p className="truncate"><NomeRecreador id={l.profissional_id} nome={l.nome} /> {l.da_minha_equipe && <span className="text-xs font-normal text-indigo-600">· sua equipe</span>}</p>
                  <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-xs font-semibold ${ROTULO[l.status]?.c ?? ''}`}>{ROTULO[l.status]?.t ?? l.status}</span>
                  {l.aviso && l.status === 'pendente' && !l.aviso.startsWith('A empresa') && <p className="text-xs text-amber-700 mt-1">Aguardando novo aceite (evento mudou)</p>}
                  {autores[l.profissional_id] && <p className="text-xs text-gray-500 mt-1" data-testid="escala-autor">{autores[l.profissional_id].acao === 'removeu' ? 'Tirado da escala' : autores[l.profissional_id].acao === 'auto_escalou' ? 'Entrou na escala sozinho' : 'Escalado'} por {autores[l.profissional_id].por_nome}{autores[l.profissional_id].externo && ' · de fora da equipe'}</p>}
                  {l.status !== 'confirmado' && dispDia[l.profissional_id] === 'indisponivel' && <p className="text-xs text-rose-700 mt-1" data-testid="disp-indisponivel">Marcou indisponível neste dia</p>}
                  {l.status !== 'confirmado' && dispDia[l.profissional_id] === 'disponivel' && <p className="text-xs text-sky-700 mt-1" data-testid="disp-disponivel">Marcou disponível neste dia</p>}
                </div>
                <div className="flex gap-1 shrink-0">
                  {telefoneWhatsApp(l.telefone) && (
                    <a href={linkWhatsApp(msgEquipe, l.telefone)} target="_blank" rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700">
                      <MessageCircle className="w-4 h-4" /> WhatsApp
                    </a>
                  )}
                  {l.pix_chave && (
                    <Button variant="secondary" size="sm" onClick={() => copiarPix(l)} title={`PIX: ${l.pix_chave}`}><Copy className="w-4 h-4" /> PIX</Button>
                  )}
                  {(l.status === 'confirmado' || l.status === 'pendente') && evento.status !== 'cancelado' && (
                    <Button variant="ghost" size="sm" className="text-rose-600" onClick={() => remover(l)} title="Tirar da escala"><X className="w-4 h-4" /></Button>
                  )}
                  {(l.status === 'removido' || l.status === 'desistiu') && evento.status !== 'cancelado' && (
                    <Button variant="ghost" size="sm" onClick={() => chamarDeNovo(l)} title="Chamar de novo">Chamar de novo</Button>
                  )}
                </div>
              </div>
                ))}
              </section>
              );
            })}
          {evento.status !== 'cancelado' && (
            <section aria-label="Escalar da equipe" className="space-y-2 border-t border-gray-100 pt-3" data-testid="escalar-equipe">
              <h3 className="text-sm font-bold text-gray-900">Escalar da sua equipe</h3>
              {cands.filter(c => !c.convite_status || ['removido', 'desistiu', 'recusado', 'expirado'].includes(c.convite_status)).length === 0
                ? <p className="text-xs text-gray-500">Todo mundo da equipe já está na escala, ou ainda não há ninguém na equipe com conta no app.</p>
                : cands.filter(c => !c.convite_status || ['removido', 'desistiu', 'recusado', 'expirado'].includes(c.convite_status)).map(c => (
                  <div key={c.profissional_id} className="flex items-center justify-between gap-2 rounded-xl border border-gray-100 p-3" data-testid="equipe-candidato">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-gray-900">{c.nome}</p>
                      {vagasEvento.length > 0 && (
                        <select aria-label={`Vaga de ${c.nome}`} value={vagaDe(c) ?? ''} onChange={e => setEscolha(x => ({ ...x, [c.profissional_id]: e.target.value }))}
                          className="mt-1 rounded-lg border border-gray-200 px-2 py-1 text-xs">
                          {vagasEvento.map(v => <option key={v.talento} value={v.talento}>{v.talento}</option>)}
                        </select>
                      )}
                      {c.disponibilidade === 'indisponivel' && <p className="text-xs font-semibold text-rose-700">Marcou indisponível neste dia</p>}
                    </div>
                    <Button size="sm" isLoading={ocupado === c.profissional_id} onClick={() => escalarEquipe(c)} aria-label={`Escalar ${c.nome}`}>Escalar</Button>
                  </div>
                ))}
              {!redeOk && (
                <div className="rounded-xl bg-indigo-50 border border-indigo-100 p-3 text-sm text-indigo-900 space-y-2">
                  <p>A rede de recreadores ainda não foi convidada para esta festa.</p>
                  <Button size="sm" variant="secondary" isLoading={ocupado === 'rede'} onClick={convidarARede} data-testid="convidar-rede">Convidar a rede agora</Button>
                </div>
              )}
            </section>
          )}
          <p className="text-xs text-gray-500 pt-2">O WhatsApp de quem é da rede aparece quando a pessoa confirma; o PIX, só de quem confirmou. Se alguém tirar da escala ou desistir, a vaga reabre e os outros convidados podem aceitar.</p>
        </div>
      </Card>
    </Sobreposicao>
  );
}

/** Link de cadastro da equipe: quem entra por ele fica ligado à empresa (privado por padrão). */
function ModalEquipe({ empresaId, empresa, onClose }: { empresaId: string; empresa: string; onClose: () => void }) {
  const [copiado, setCopiado] = useState(false);
  const link = `${typeof window !== 'undefined' ? window.location.origin : ''}/login/recreador?empresa=${empresaId}`;
  const texto = `Oi! A ${empresa} agora escala a equipe pelo app Margenta (grátis para recreador). Cadastre-se por este link para receber nossos convites com data, local e cachê:\n${link}`;

  const copiar = async () => {
    try { await navigator.clipboard.writeText(link); setCopiado(true); } catch { setCopiado(false); }
  };

  // Equipe fechada: quem está nela não aparece para outras empresas
  const [fechada, setFechada] = useState<boolean | null>(null);
  const [salvandoFechada, setSalvandoFechada] = useState(false);
  useEffect(() => {
    let vivo = true;
    supabase.rpc('minha_equipe_fechada').then(({ data }) => { if (vivo) setFechada(data === true); });
    return () => { vivo = false; };
  }, []);
  const mudarFechada = async (valor: boolean) => {
    setSalvandoFechada(true);
    const { error } = await supabase.rpc('definir_equipe_fechada', { p_fechada: valor });
    setSalvandoFechada(false);
    if (error) { toast.error(traduzirErro(error, 'Não foi possível mudar. Tente de novo.')); return; }
    setFechada(valor);
    toast.success(valor ? 'Equipe fechada: ninguém da sua equipe aparece para outras empresas.' : 'Equipe aberta: cada recreador volta a escolher se aparece para a rede.');
  };

  return (
    <Sobreposicao onClose={onClose} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
      <Card className="w-full max-w-md shadow-2xl max-h-[90vh] overflow-y-auto">
        <CardHeader className="flex flex-row items-center justify-between">
          <h2 className="text-xl font-bold text-gray-900">Convidar minha equipe</h2>
          <button onClick={onClose} aria-label="Fechar" className="rounded-lg p-1 text-indigo-600 hover:bg-indigo-50"><X className="w-6 h-6" /></button>
        </CardHeader>
        <div className="p-6 space-y-4">
          <p className="text-sm text-gray-600">Mande este link para seus recreadores. Quem se cadastrar por ele fica na sua equipe: só a sua empresa vê, a não ser que a pessoa escolha também entrar na rede (com a equipe fechada, ela não tem essa escolha).</p>
          <label className="flex items-start gap-3 rounded-xl border-2 border-gray-200 p-3 text-sm text-gray-700">
            <input type="checkbox" className="mt-1 accent-indigo-600" data-testid="equipe-fechada" checked={fechada === true}
              disabled={fechada === null || salvandoFechada} onChange={e => mudarFechada(e.target.checked)} />
            <span>
              <span className="block font-semibold text-gray-900">Equipe fechada (só da minha empresa)</span>
              <span className="block text-xs text-gray-600 mt-0.5">Quem está na sua equipe não aparece para outras empresas e não vê a pergunta sobre a rede. Só vale para quem não está em equipes de outras empresas.</span>
            </span>
          </label>
          <p className="break-all rounded-lg bg-gray-50 p-3 text-xs text-gray-700">{link}</p>
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={copiar}><Copy className="w-4 h-4" /> {copiado ? 'Copiado!' : 'Copiar link'}</Button>
            <a href={linkWhatsApp(texto)} target="_blank" rel="noopener noreferrer"
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 font-semibold text-white hover:bg-emerald-700">
              <MessageCircle className="w-4 h-4" /> WhatsApp
            </a>
          </div>
          <EquipeCadastro empresaId={empresaId} empresa={empresa} />
          <CoordenadoresCadastro />
        </div>
      </Card>
    </Sobreposicao>
  );
}

function StatCard({ title, value, icon: Icon, color }: { title: string; value: React.ReactNode; icon: React.ElementType; color: string }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-3">
        <div className={`p-2 rounded-lg ${color} text-white`}><Icon className="w-5 h-5" /></div>
        <div>
          <p className="text-xs text-gray-500 font-medium uppercase tracking-wider">{title}</p>
          <p className="text-xl font-bold text-gray-900">{value}</p>
        </div>
      </div>
    </Card>
  );
}
