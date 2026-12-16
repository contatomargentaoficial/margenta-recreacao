'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarDays, Download, Lock, LogOut } from 'lucide-react';
import { sair } from '@/lib/auth';
import { AuthGuard, useSessao } from '@/components/auth/AuthGuard';
import { supabase } from '@/lib/supabase';
import { NEGOCIO_COLUNAS, calcularLembretes, type Cliente, type EventoEscala, type Negocio } from '@/lib/crm';
import { ClientesTab } from '@/components/crm/ClientesTab';
import { AgendaTab } from '@/components/crm/AgendaTab';
import { LembretesTab } from '@/components/crm/LembretesTab';
import { Funil } from '@/components/crm/Funil';
import { Painel } from '@/components/crm/Painel';
import { EquipeTab } from '@/components/crm/EquipeTab';
import { lembretesOrcamento, RESUMO_COLUNAS, type ResumoOrcamento } from '@/lib/orcamento';
import { hojeISO } from '@/lib/utils';
import { PARCELA_COLUNAS, lembretesParcelas, type Parcela, type PixEmpresa } from '@/lib/parcelas';
import { CHECKLIST_COLUNAS, lembretesChecklist, type ItemChecklist } from '@/lib/checklist';
import { MARCA_COLUNAS, type Marca } from '@/lib/marca';
import { MarcaCard } from '@/components/crm/MarcaCard';
import { PixCard } from '@/components/crm/PixCard';
import { ServicosTab } from '@/components/crm/ServicosTab';
import { CaptacaoTab } from '@/components/crm/CaptacaoTab';
import { VitrineTab } from '@/components/crm/VitrineTab';
import { ExportarDados } from '@/components/crm/ExportarDados';
import { lembretesVisiveis, lerVistos, marcarVistos } from '@/lib/lembretesVistos';
import { lembretesCache, normalizarLinhas, type LinhaCache } from '@/lib/equipe';
import { statusEfetivo, useAssinatura } from '@/components/PlanoBanner';
import { AssinaturaTab } from '@/components/AssinaturaTab';
import { ConfiguracaoTab, type SubConfig } from '@/components/crm/ConfiguracaoTab';

type Aba = 'agenda' | 'funil' | 'captacao' | 'clientes' | 'equipe' | 'painel' | 'vitrine' | 'configuracao' | 'lembretes';

/** Aba de abertura: Agenda. O endereço aceita ?aba=funil, ?aba=servicos, ?aba=cadastro, ?aba=assinatura etc. */
function abaDoEndereco(): { aba: Aba; sub: SubConfig } {
  const p = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('aba');
  if (p === 'servicos' || p === 'cadastro' || p === 'assinatura') return { aba: 'configuracao', sub: p };
  const abas: Aba[] = ['agenda', 'funil', 'captacao', 'clientes', 'equipe', 'painel', 'vitrine', 'configuracao', 'lembretes'];
  return { aba: abas.find(a => a === p) ?? 'agenda', sub: 'servicos' };
}

export default function CrmPage() {
  return <AuthGuard tipo="proprietario"><Crm /></AuthGuard>;
}

function Crm() {
  const { user, perfil } = useSessao();
  const empresa = perfil.empresa_nome || perfil.nome;
  // O link "Ver assinatura" do painel abre direto em Configuração > Assinatura (?aba=assinatura).
  const [inicio] = useState(abaDoEndereco);
  const [aba, setAba] = useState<Aba>(inicio.aba);
  const [sub, setSub] = useState<SubConfig>(inicio.sub);
  const abrirAssinatura = () => { setSub('assinatura'); setAba('configuracao'); };
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [negocios, setNegocios] = useState<Negocio[]>([]);
  const [eventos, setEventos] = useState<EventoEscala[]>([]);
  const [caches, setCaches] = useState<LinhaCache[]>([]);
  const [resumos, setResumos] = useState<ResumoOrcamento[]>([]);
  const [parcelas, setParcelas] = useState<Parcela[]>([]);
  const [pix, setPix] = useState<PixEmpresa | null>(null);
  const [checklist, setChecklist] = useState<ItemChecklist[]>([]);
  const [marca, setMarca] = useState<Marca | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [exportando, setExportando] = useState(false);
  // Lembretes já vistos somem depois de 24 horas (guardado neste aparelho).
  const [vistos, setVistos] = useState<Record<string, number>>(() => (typeof window === 'undefined' ? {} : lerVistos(user.id)));
  const [agora] = useState(() => Date.now());
  const { assinatura } = useAssinatura(user.id);
  // Mesma regra do banco (crm_pode_editar): atrasada ou cancelada = só leitura.
  const somenteLeitura = !!assinatura && ['atrasada', 'cancelada'].includes(statusEfetivo(assinatura));

  const buscar = useCallback(async () => {
    const [c, n, e, q, r, pa, px, ck, mk] = await Promise.all([
      supabase.from('crm_clientes').select('id, nome, telefone, observacoes, origem').order('nome').limit(5000),
      supabase.from('crm_negocios').select(NEGOCIO_COLUNAS).limit(10000),
      supabase.from('eventos').select('id, titulo, data_evento, vagas_totais, vagas_confirmadas, status, evento_vagas(talento, vagas, cache)').eq('proprietario_id', user.id).order('data_evento'),
      supabase.rpc('equipe_a_pagar'),
      supabase.from('crm_orcamentos').select(RESUMO_COLUNAS).limit(10000),
      supabase.from('crm_parcelas').select(PARCELA_COLUNAS).limit(20000),
      supabase.from('crm_pix').select('chave, nome, cidade').maybeSingle(),
      supabase.from('crm_checklist').select(CHECKLIST_COLUNAS).limit(20000),
      supabase.from('crm_marca').select(MARCA_COLUNAS).maybeSingle(),
    ]);
    return {
      clientes: (c.data as Cliente[]) ?? [],
      negocios: ((n.data as Negocio[]) ?? []).map(x => ({ ...x, valor: Number(x.valor), sinal_valor: Number(x.sinal_valor) })),
      eventos: (e.data as EventoEscala[]) ?? [],
      caches: normalizarLinhas(q.data),
      resumos: (r.data as ResumoOrcamento[]) ?? [],
      parcelas: ((pa.data as Parcela[]) ?? []).map(x => ({ ...x, valor: Number(x.valor) })),
      pix: (px.data as PixEmpresa | null) ?? null,
      checklist: (ck.data as ItemChecklist[]) ?? [],
      marca: (mk.data as Marca | null) ?? null,
    };
  }, [user.id]);

  const aplicar = useCallback((d: Awaited<ReturnType<typeof buscar>>) => {
    setClientes(d.clientes); setNegocios(d.negocios); setEventos(d.eventos); setCaches(d.caches); setResumos(d.resumos); setParcelas(d.parcelas); setPix(d.pix); setChecklist(d.checklist); setMarca(d.marca); setCarregando(false);
  }, []);
  const carregar = useCallback(async () => aplicar(await buscar()), [aplicar, buscar]);

  useEffect(() => {
    let vivo = true;
    buscar().then(d => { if (vivo) aplicar(d); });
    return () => { vivo = false; };
  }, [buscar, aplicar]);

  const todosLembretes = useMemo(() => [...calcularLembretes(clientes, negocios), ...lembretesOrcamento(clientes, negocios, resumos), ...lembretesParcelas(clientes, negocios, parcelas, hojeISO()), ...lembretesChecklist(clientes, negocios, checklist, hojeISO()), ...lembretesCache(caches)].sort((a, b) => a.urgencia - b.urgencia), [clientes, negocios, caches, resumos, parcelas, checklist]);
  const lembretes = useMemo(() => lembretesVisiveis(todosLembretes, vistos, agora), [todosLembretes, vistos, agora]);
  const novos = negocios.filter(n => n.pedido_novo).length;
  const abas: [Aba, string][] = [['agenda', 'Agenda'], ['funil', `Funil${novos ? ` (${novos} novo${novos > 1 ? 's' : ''})` : ''}`], ['captacao', 'Captação'], ['clientes', 'Clientes'], ['equipe', 'Equipe'], ['painel', 'Painel'], ['vitrine', 'Vitrine'], ['configuracao', 'Configuração'], ['lembretes', `Lembretes${lembretes.length ? ` (${lembretes.length})` : ''}`]];

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-indigo-600 text-white py-4 safe-top sticky top-0 z-40 shadow-lg">
        <div className="container-app flex items-center gap-3">
          <div>
            <h1 className="font-bold text-lg">Clientes e festas</h1>
            <p className="text-xs text-indigo-100">{empresa}</p>
          </div>
          <button onClick={() => setExportando(true)} disabled={carregando} data-testid="crm-exportar" title="Baixar seus dados em planilha" className="ml-auto inline-flex items-center gap-1 rounded-md bg-white/15 px-3 py-1.5 text-sm font-medium hover:bg-white/25 disabled:opacity-50">
            <Download className="w-4 h-4" /><span>Exportar</span>
          </button>
          <Link href="/proprietario" title="Escala de eventos e recreadores" className="inline-flex items-center gap-1 rounded-md bg-white/15 px-3 py-1.5 text-sm font-medium hover:bg-white/25">
            <CalendarDays className="w-4 h-4" /><span>Eventos</span>
          </Link>
          <button onClick={sair} aria-label="Sair" title="Sair" className="inline-flex items-center rounded-md p-2 hover:bg-white/10"><LogOut className="w-4 h-4" /></button>
        </div>
      </header>
      <main className="container-app py-6 space-y-4">
        {somenteLeitura && (
          <div role="status" data-testid="crm-somente-leitura" className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <Lock className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
            <p>
              <strong>Mensalidade em atraso: seus clientes estão guardados, mas só para consulta.</strong>{' '}
              Para cadastrar, editar ou importar de novo, regularize o pagamento em Configuração, na aba{' '}
              <button type="button" onClick={abrirAssinatura} className="font-semibold underline">Assinatura</button>.
            </p>
          </div>
        )}
        <nav className="flex gap-2 overflow-x-auto" aria-label="Seções do CRM">
          {abas.map(([id, rotulo]) => (
            <button key={id} onClick={() => { if (id === 'lembretes') setVistos(v => marcarVistos(user.id, todosLembretes, v, Date.now())); setAba(id); }} aria-pressed={aba === id}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${aba === id ? 'bg-indigo-600 text-white' : 'bg-white text-gray-700 border border-gray-200'}`}>{rotulo}</button>
          ))}
        </nav>
        {carregando ? <p className="text-gray-500">Carregando…</p> : (
          <>
            {aba === 'funil' && <Funil empresaId={user.id} empresa={empresa} clientes={clientes} negocios={negocios} eventos={eventos} resumos={resumos} parcelas={parcelas} pix={pix} checklist={checklist} marca={marca} recarregar={carregar} somenteLeitura={somenteLeitura} />}
            {aba === 'captacao' && <CaptacaoTab empresaId={user.id} empresa={empresa} clientes={clientes} negocios={negocios} somenteLeitura={somenteLeitura} />}
            {aba === 'configuracao' && <ConfiguracaoTab sub={sub} setSub={setSub}
              servicos={<div className="space-y-4"><PixCard key={pix?.chave ?? 'sem'} empresaId={user.id} pix={pix} somenteLeitura={somenteLeitura} onSalvo={carregar} /><ServicosTab empresaId={user.id} somenteLeitura={somenteLeitura} /></div>}
              cadastro={<MarcaCard key={marca?.logo_path ?? marca?.cor ?? 'sem'} empresaId={user.id} empresa={empresa} marca={marca} somenteLeitura={somenteLeitura} onSalvo={carregar} />}
              assinatura={<AssinaturaTab empresaId={user.id} />} />}
            {aba === 'painel' && <Painel clientes={clientes} negocios={negocios} caches={caches} />}
            {aba === 'clientes' && <ClientesTab empresaId={user.id} empresa={empresa} clientes={clientes} negocios={negocios} eventos={eventos} recarregar={carregar} somenteLeitura={somenteLeitura} />}
            {aba === 'agenda' && <AgendaTab clientes={clientes} negocios={negocios} eventos={eventos} />}
            {aba === 'equipe' && <EquipeTab linhas={caches} somenteLeitura={somenteLeitura} recarregar={carregar} />}
            {aba === 'vitrine' && <VitrineTab />}
            {aba === 'lembretes' && <LembretesTab lembretes={lembretes} abrirCliente={() => setAba('funil')} abrirEquipe={() => setAba('equipe')} />}
          </>
        )}
      </main>
      {exportando && <ExportarDados empresa={empresa} clientes={clientes} negocios={negocios} caches={caches} onClose={() => setExportando(false)} />}
    </div>
  );
}
