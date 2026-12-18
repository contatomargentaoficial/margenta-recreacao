'use client';

import { AcompanhamentoEscala } from '@/components/AcompanhamentoEscala';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarDays, Download, Lock, LogOut } from 'lucide-react';
import { sair } from '@/lib/auth';
import { AuthGuard, useSessao } from '@/components/auth/AuthGuard';
import { supabase } from '@/lib/supabase';
import { CLIENTE_COLUNAS, FILHO_COLUNAS, NEGOCIO_COLUNAS, type Cliente, type EventoEscala, type Filho, type Negocio } from '@/lib/crm';
import { ClientesTab } from '@/components/crm/ClientesTab';
import { EquipeLista } from '@/components/crm/EquipeLista';
import { AgendaTab } from '@/components/crm/AgendaTab';
import { NotificacoesSino } from '@/components/NotificacoesSino';
import { Funil } from '@/components/crm/Funil';
import { EquipeTab } from '@/components/crm/EquipeTab';
import { FinanceiroTab, type SubFinanceiro } from '@/components/crm/FinanceiroTab';
import { RESUMO_COLUNAS, type ResumoOrcamento } from '@/lib/orcamento';
import { PARCELA_COLUNAS, type Parcela, type PixEmpresa } from '@/lib/parcelas';
import { CHECKLIST_COLUNAS, type ItemChecklist } from '@/lib/checklist';
import { MARCA_COLUNAS, type Marca } from '@/lib/marca';
import { MarcaCard } from '@/components/crm/MarcaCard';
import { CompletarCadastroEmpresa } from '@/components/CompletarCadastroEmpresa';
import { MeusDados } from '@/components/MeusDados';
import { VendaPlano } from '@/components/VendaPlano';
import { ServicosTab } from '@/components/crm/ServicosTab';
import { CaptacaoTab } from '@/components/crm/CaptacaoTab';
import { VitrineTab } from '@/components/crm/VitrineTab';
import { ExportarDados } from '@/components/crm/ExportarDados';
import { FORM_COLUNAS, type Formulario } from '@/lib/formularios';
import { juntarLembretes } from '@/lib/notificacoes';
import { normalizarLinhas, type LinhaAguardando, type LinhaCache } from '@/lib/equipe';
import { statusEfetivo, useAssinatura } from '@/components/PlanoBanner';
import { AssinaturaTab } from '@/components/AssinaturaTab';
import { ConfiguracaoTab, type SubConfig } from '@/components/crm/ConfiguracaoTab';
import { useAtualizacao } from '@/lib/useAtualizacao';
import { abaParaEndereco } from '@/lib/atualizar';

type Aba = 'agenda' | 'funil' | 'captacao' | 'clientes' | 'equipe' | 'escalas' | 'financeiro' | 'vitrine' | 'configuracao';

/** Aba de abertura: Agenda. O endereço aceita ?aba=funil, ?aba=servicos, ?aba=cadastro, ?aba=assinatura etc. */
function abaDoEndereco(): { aba: Aba; sub: SubConfig; fin: SubFinanceiro } {
  const p = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('aba');
  if (p === 'servicos' || p === 'cadastro' || p === 'assinatura') return { aba: 'configuracao', sub: p, fin: 'resumo' };
  // O Painel agora é uma parte do Financeiro; o endereço antigo (?aba=painel) continua funcionando.
  if (p === 'painel') return { aba: 'financeiro', sub: 'servicos', fin: 'painel' };
  const abas: Aba[] = ['agenda', 'funil', 'captacao', 'clientes', 'equipe', 'escalas', 'financeiro', 'vitrine', 'configuracao'];
  return { aba: abas.find(a => a === p) ?? 'agenda', sub: 'servicos', fin: 'resumo' };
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
  // Guarda a aba no endereço: atualizar a página (F5) continua na mesma aba, e o link pode ser copiado.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (aba === 'agenda' && !url.searchParams.has('aba')) return; // abertura padrão: endereço limpo
    url.searchParams.set('aba', abaParaEndereco(aba, sub, aba === 'financeiro' ? inicio.fin : 'resumo'));
    if (aba !== 'funil') url.searchParams.delete('negocio');
    window.history.replaceState(window.history.state, '', url);
  }, [aba, sub, inicio.fin]);
  const abrirAssinatura = () => { setSub('assinatura'); setAba('configuracao'); };
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [negocios, setNegocios] = useState<Negocio[]>([]);
  const [filhos, setFilhos] = useState<Filho[]>([]);
  const [eventos, setEventos] = useState<EventoEscala[]>([]);
  const [caches, setCaches] = useState<LinhaCache[]>([]);
  const [aguardando, setAguardando] = useState<LinhaAguardando[]>([]);
  const [resumos, setResumos] = useState<ResumoOrcamento[]>([]);
  const [parcelas, setParcelas] = useState<Parcela[]>([]);
  const [pix, setPix] = useState<PixEmpresa | null>(null);
  const [checklist, setChecklist] = useState<ItemChecklist[]>([]);
  const [marca, setMarca] = useState<Marca | null>(null);
  const [formularios, setFormularios] = useState<Formulario[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [exportando, setExportando] = useState(false);
  // Festa a destacar no funil (vem do sininho ou do endereço ?negocio=).
  const [destacar, setDestacar] = useState<string | null>(() => (typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('negocio')));
  const { assinatura } = useAssinatura(user.id);
  // Mesma regra do banco (crm_pode_editar): atrasada ou cancelada = só leitura.
  const somenteLeitura = !!assinatura && ['atrasada', 'cancelada'].includes(statusEfetivo(assinatura));

  const buscar = useCallback(async () => {
    const [c, n, e, q, r, pa, px, ck, mk, fi, fm, ag] = await Promise.all([
      supabase.from('crm_clientes').select(CLIENTE_COLUNAS).order('nome').limit(5000),
      supabase.from('crm_negocios').select(NEGOCIO_COLUNAS).limit(10000),
      supabase.from('eventos').select('id, titulo, data_evento, vagas_totais, vagas_confirmadas, status, evento_vagas(talento, vagas, cache)').eq('proprietario_id', user.id).order('data_evento'),
      supabase.rpc('equipe_a_pagar'),
      supabase.from('crm_orcamentos').select(RESUMO_COLUNAS).limit(10000),
      supabase.from('crm_parcelas').select(PARCELA_COLUNAS).limit(20000),
      supabase.from('crm_pix').select('chave, nome, cidade').maybeSingle(),
      supabase.from('crm_checklist').select(CHECKLIST_COLUNAS).limit(20000),
      supabase.from('crm_marca').select(MARCA_COLUNAS).maybeSingle(),
      supabase.from('crm_filhos').select(FILHO_COLUNAS).limit(20000),
      supabase.from('crm_formularios').select(FORM_COLUNAS).limit(20000),
      supabase.rpc('equipe_aguardando'),
    ]);
    return {
      clientes: (c.data as Cliente[]) ?? [],
      negocios: ((n.data as Negocio[]) ?? []).map(x => ({ ...x, valor: Number(x.valor), sinal_valor: Number(x.sinal_valor) })),
      eventos: (e.data as EventoEscala[]) ?? [],
      caches: normalizarLinhas(q.data),
      aguardando: (ag.data as LinhaAguardando[] | null) ?? [],
      resumos: (r.data as ResumoOrcamento[]) ?? [],
      parcelas: ((pa.data as Parcela[]) ?? []).map(x => ({ ...x, valor: Number(x.valor) })),
      pix: (px.data as PixEmpresa | null) ?? null,
      checklist: (ck.data as ItemChecklist[]) ?? [],
      marca: (mk.data as Marca | null) ?? null,
      filhos: (fi.data as Filho[]) ?? [],
      formularios: (fm.data as Formulario[]) ?? [],
    };
  }, [user.id]);

  const aplicar = useCallback((d: Awaited<ReturnType<typeof buscar>>) => {
    setClientes(d.clientes); setNegocios(d.negocios); setEventos(d.eventos); setCaches(d.caches); setAguardando(d.aguardando); setResumos(d.resumos); setParcelas(d.parcelas); setPix(d.pix); setChecklist(d.checklist); setMarca(d.marca); setFilhos(d.filhos); setFormularios(d.formularios); setCarregando(false);
  }, []);
  const carregar = useCallback(async () => aplicar(await buscar()), [aplicar, buscar]);

  useEffect(() => {
    let vivo = true;
    buscar().then(d => { if (vivo) aplicar(d); });
    return () => { vivo = false; };
  }, [buscar, aplicar]);

  // Atualização leve: escala (quem aceitou/recusou), festas e pedidos novos aparecem sem recarregar a página.
  const atualizarRapido = useCallback(async () => {
    const [n, e, q, ag, fm] = await Promise.all([
      supabase.from('crm_negocios').select(NEGOCIO_COLUNAS).limit(10000),
      supabase.from('eventos').select('id, titulo, data_evento, vagas_totais, vagas_confirmadas, status, evento_vagas(talento, vagas, cache)').eq('proprietario_id', user.id).order('data_evento'),
      supabase.rpc('equipe_a_pagar'),
      supabase.rpc('equipe_aguardando'),
      supabase.from('crm_formularios').select(FORM_COLUNAS).limit(20000),
    ]);
    if (n.error || e.error || q.error || ag.error || fm.error) return;
    setNegocios(((n.data as Negocio[]) ?? []).map(x => ({ ...x, valor: Number(x.valor), sinal_valor: Number(x.sinal_valor) })));
    setEventos((e.data as EventoEscala[]) ?? []);
    setCaches(normalizarLinhas(q.data));
    setAguardando((ag.data as LinhaAguardando[] | null) ?? []);
    setFormularios((fm.data as Formulario[]) ?? []);
  }, [user.id]);
  useAtualizacao(atualizarRapido, 15000, !carregando);
  // Ao voltar para a aba, recarrega tudo (clientes, orçamentos, parcelas...).
  useEffect(() => {
    const voltou = () => { if (document.visibilityState === 'visible') void carregar(); };
    document.addEventListener('visibilitychange', voltou);
    return () => document.removeEventListener('visibilitychange', voltou);
  }, [carregar]);

  const lembretes = useMemo(() => juntarLembretes(clientes, negocios, resumos, parcelas, checklist, caches, formularios), [clientes, negocios, caches, resumos, parcelas, checklist, formularios]);
  const novos = negocios.filter(n => n.pedido_novo).length;
  const abas: [Aba, string][] = [['agenda', 'Agenda'], ['funil', `Funil${novos ? ` (${novos} novo${novos > 1 ? 's' : ''})` : ''}`], ['captacao', 'Captação'], ['clientes', 'Clientes'], ['equipe', 'Equipe'], ['escalas', 'Escalas'], ['financeiro', 'Financeiro'], ['vitrine', 'Vitrine'], ['configuracao', 'Configuração']];

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-indigo-600 text-white py-4 safe-top sticky top-0 z-40 shadow-lg">
        <div className="container-app flex items-center gap-3">
          <div>
            <h1 className="font-bold text-lg">Clientes e festas</h1>
            <p className="text-xs text-indigo-100">{empresa}</p>
          </div>
          <NotificacoesSino empresaId={user.id} lembretes={lembretes}
            abrir={d => { setAba(d.aba); setDestacar(d.negocioId ?? null); }} />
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
            <button key={id} onClick={() => setAba(id)} aria-pressed={aba === id}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${aba === id ? 'bg-indigo-600 text-white' : 'bg-white text-gray-700 border border-gray-200'}`}>{rotulo}</button>
          ))}
        </nav>
        {carregando ? <p className="text-gray-500">Carregando…</p> : (
          <>
            {aba === 'funil' && <Funil empresaId={user.id} empresa={empresa} clientes={clientes} negocios={negocios} eventos={eventos} resumos={resumos} parcelas={parcelas} pix={pix} checklist={checklist} marca={marca} formularios={formularios} filhos={filhos} recarregar={carregar} somenteLeitura={somenteLeitura} destacar={destacar} />}
            {aba === 'captacao' && <CaptacaoTab empresaId={user.id} empresa={empresa} clientes={clientes} negocios={negocios} somenteLeitura={somenteLeitura} />}
            {aba === 'configuracao' && <ConfiguracaoTab sub={sub} setSub={setSub}
              servicos={<ServicosTab empresaId={user.id} somenteLeitura={somenteLeitura} />}
              cadastro={<div className="space-y-4"><MarcaCard key={`${marca?.logo_path ?? marca?.cor ?? 'sem'}-${pix?.chave ?? 'sem'}`} empresaId={user.id} empresa={empresa} marca={marca} pix={pix} somenteLeitura={somenteLeitura} onSalvo={carregar} /><div className="max-w-md"><MeusDados tipo="proprietario" /></div></div>}
              assinatura={<AssinaturaTab empresaId={user.id} />} />}
            {aba === 'clientes' && <ClientesTab empresaId={user.id} empresa={empresa} clientes={clientes} negocios={negocios} eventos={eventos} filhos={filhos} resumos={resumos} recarregar={carregar} somenteLeitura={somenteLeitura} />}
            {aba === 'agenda' && <AgendaTab clientes={clientes} negocios={negocios} eventos={eventos} abrir={d => { setAba(d.aba); setDestacar(d.negocioId ?? null); }} />}
            {aba === 'equipe' && <EquipeTab linhas={caches} aguardando={aguardando} somenteLeitura={somenteLeitura} recarregar={carregar} />}
            {aba === 'escalas' && <div className="space-y-4"><AcompanhamentoEscala fonte="empresa" /><EquipeLista /></div>}
            {aba === 'financeiro' && <FinanceiroTab subInicial={inicio.fin} empresaId={user.id} negocios={negocios} clientes={clientes} caches={caches} somenteLeitura={somenteLeitura} />}
            {aba === 'vitrine' && <VitrineTab />}
          </>
        )}
      </main>
      <CompletarCadastroEmpresa userId={user.id} onSalvo={carregar} />
      <VendaPlano empresaId={user.id} />
      {exportando && <ExportarDados empresa={empresa} clientes={clientes} negocios={negocios} caches={caches} onClose={() => setExportando(false)} />}
    </div>
  );
}
