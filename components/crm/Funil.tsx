'use client';

import { useEffect, useMemo, useState } from 'react';
import { useEstadoSalvo } from '@/lib/useAtualizacao';
import { toast } from 'sonner';
import { CalendarDays, Clock, MapPin, MessageCircle, Plus, Receipt, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { formatCurrencyBR, formatDateBR, hojeISO, linkWhatsApp, telefoneWhatsApp } from '@/lib/utils';
import { ETAPAS, ORIGENS, rotuloFicha, STATUS, aReceber, abrirEscala, escalarEquipe, podeEscalarEquipe, confirmado, diasNaEtapa, mensagemErroCrm, mensagemResposta, podeAbrirEscala, precisaFreelancer, type Cliente, type EventoEscala, type Filho, type Negocio, type StatusNegocio } from '@/lib/crm';
import { FormNegocio } from './FormNegocio';
import { FormOrcamento } from './FormOrcamento';
import type { ResumoOrcamento } from '@/lib/orcamento';
import type { Parcela, PixEmpresa } from '@/lib/parcelas';
import { FormParcelas } from './FormParcelas';
import { Modal } from './Modal';
import { FormDespesa } from './FormDespesa';
import { FormChecklist } from './FormChecklist';
import { FormFormularios } from './FormFormularios';
import { textoQuantidade } from '@/lib/formularioPerfil';
import { TIPOS_FORM, resumoForms, type Formulario } from '@/lib/formularios';
import type { Marca } from '@/lib/marca';
import { textoFeitos, type ItemChecklist } from '@/lib/checklist';
import { avisarRecreadores } from '@/lib/push';

const COR: Record<StatusNegocio, string> = {
  contato: 'bg-sky-500', orcamento: 'bg-cyan-500', negociando: 'bg-amber-500', fechado: 'bg-emerald-500', realizado: 'bg-indigo-500', perdido: 'bg-gray-400',
};

type Aberto = { negocio: Negocio | null; statusInicial?: StatusNegocio };

/** Funil de negócios (kanban): do primeiro contato até a festa realizada e paga. */
export function Funil({ empresaId, empresa, clientes, negocios, eventos, resumos, parcelas, pix, checklist, marca, formularios, filhos, recarregar, somenteLeitura, destacar }: {
  empresaId: string; empresa: string; clientes: Cliente[]; negocios: Negocio[]; eventos: EventoEscala[]; resumos: ResumoOrcamento[]; parcelas: Parcela[]; pix: PixEmpresa | null; checklist: ItemChecklist[]; marca: Marca | null; formularios: Formulario[]; filhos: Filho[]; recarregar: () => void; somenteLeitura: boolean;
  /** Festa a levar para a tela e destacar (vem do sininho). */
  destacar?: string | null;
}) {
  const hoje = hojeISO();
  const [aberto, setAberto] = useState<Aberto | null>(null);
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [sobre, setSobre] = useState<StatusNegocio | null>(null);
  const [orcando, setOrcando] = useState<Negocio | null>(null);
  const [lancandoDespesa, setLancandoDespesa] = useState<Negocio | null>(null);
  const [cobrando, setCobrando] = useState<string | null>(null);
  const [listando, setListando] = useState<string | null>(null);
  const [formando, setFormando] = useState<string | null>(null);
  const [verPerdidos, setVerPerdidos] = useEstadoSalvo('crm.funil.perdidos', false);
  const [etapaCelular, setEtapaCelular] = useEstadoSalvo<StatusNegocio>('crm.funil.etapa', 'contato');
  const cliente = useMemo(() => new Map(clientes.map(c => [c.id, c])), [clientes]);
  const resumo = useMemo(() => new Map(resumos.map(r => [r.negocio_id, r])), [resumos]);
  const evento = useMemo(() => new Map(eventos.map(e => [e.id, e])), [eventos]);
  const perdidos = negocios.filter(n => n.status === 'perdido');

  // Vindo do sininho: mostra a etapa da festa (no celular), rola até o cartão e destaca por alguns segundos.
  const [brilho, setBrilho] = useState<string | null>(null);
  useEffect(() => {
    if (!destacar) return;
    const n = negocios.find(x => x.id === destacar);
    if (!n) return;
    const mostrar = setTimeout(() => {
      if (n.status === 'perdido') setVerPerdidos(true); else setEtapaCelular(n.status);
      setBrilho(destacar);
    }, 0);
    const rolar = setTimeout(() => document.querySelector(`[data-negocio="${destacar}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 120);
    const apagar = setTimeout(() => setBrilho(b => (b === destacar ? null : b)), 5000);
    return () => { clearTimeout(mostrar); clearTimeout(rolar); clearTimeout(apagar); };
  }, [destacar, negocios, setVerPerdidos, setEtapaCelular]);

  /** Abre o cartão e tira o selo "novo pedido" (a empresa já viu). */
  const abrirCartao = (n: Negocio) => {
    setAberto({ negocio: n });
    if (n.pedido_novo && !somenteLeitura) {
      void supabase.from('crm_negocios').update({ pedido_novo: false }).eq('id', n.id).then(() => recarregar());
    }
  };

  const mover = async (n: Negocio, para: StatusNegocio) => {
    if (somenteLeitura || n.status === para) return;
    if ((para === 'fechado' || para === 'realizado') && !n.data_evento) {
      toast.message('Informe a data da festa para fechar.');
      setAberto({ negocio: { ...n, status: para } });
      return;
    }
    // Precisa de freelancers e ainda falta horário, local ou os freelancers: pede no cartão antes de fechar
    if (para === 'fechado' && n.precisa_freelancer && !n.evento_id && !podeAbrirEscala({ ...n, status: 'fechado' })) {
      toast.message('Complete horário de início e término, local e freelancers para abrir a escala.');
      setAberto({ negocio: { ...n, status: para } });
      return;
    }
    const { error } = await supabase.from('crm_negocios').update({ status: para }).eq('id', n.id);
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível mover o negócio.')); return; }
    if (para === 'fechado' && n.precisa_freelancer && !n.evento_id) await abrir({ ...n, status: 'fechado' });
    recarregar();
  };

  /** Abre a escala no painel (evento, vagas por talento e convites). */
  const abrir = async (n: Negocio) => {
    try {
      const r = await abrirEscala(n.id);
      toast.success('Escala aberta no painel. Em "Quem vai" você escala a equipe ou convida a rede quando quiser.');
      if (r.convidados > 0) void avisarRecreadores(r.eventoId, 'convite');
    } catch (err) {
      toast.error(`A escala não abriu: ${mensagemErroCrm(err as { message?: string }, 'tente de novo pelo cartão.')}`);
    }
    recarregar();
  };

  /** Escala só com a equipe da casa (festa sem freelancer). */
  const escalarCasa = async (n: Negocio) => {
    if (!podeEscalarEquipe(n)) {
      toast.message('Informe data futura, horário de início e término e o local para escalar a equipe.');
      setAberto({ negocio: n });
      return;
    }
    const qtd = Math.floor(Number(window.prompt('Quantas pessoas da equipe vão nessa festa?', '1')));
    if (!(qtd >= 1)) return;
    try {
      await escalarEquipe(n.id, qtd);
      toast.success('Escala aberta. Em "Quem vai" você escolhe quem da equipe vai (o cachê fica a combinar).');
    } catch (err) {
      toast.error(`A escala não abriu: ${mensagemErroCrm(err as { message?: string }, 'tente de novo.')}`);
    }
    recarregar();
  };

  const faltam = (n: Negocio) => {
    const e = n.evento_id ? evento.get(n.evento_id) : undefined;
    return e && e.status !== 'cancelado' ? Math.max(e.vagas_totais - e.vagas_confirmadas, 0) : 0;
  };

  const freelancersTexto = (n: Negocio) => {
    const e = n.evento_id ? evento.get(n.evento_id) : undefined;
    if (e) return `${e.vagas_confirmadas}/${e.vagas_totais} freelancers confirmados`;
    const total = n.freelancers.reduce((t, v) => t + v.vagas, 0);
    return total > 0 ? `${total} freelancer(s) previstos` : 'precisa de freelancers';
  };

  const cartao = (n: Negocio) => {
    const c = cliente.get(n.cliente_id);
    const falta = aReceber(n);
    const dias = diasNaEtapa(n);
    const passoVencido = !!n.proximo_passo_em && n.proximo_passo_em <= hoje && n.status !== 'realizado';
    const selos: { texto: string; cor: string }[] = [];
    if (n.pedido_novo) selos.push({ texto: 'novo pedido', cor: 'bg-orange-700 text-white' });
    const orc = resumo.get(n.id);
    if (orc?.resposta === 'aceito') selos.push({ texto: 'cliente aceitou o orçamento', cor: 'bg-emerald-600 text-white' });
    else if (orc?.resposta === 'ajuste') selos.push({ texto: 'cliente pediu ajuste', cor: 'bg-amber-500 text-white' });
    else if (orc && orc.abertos > 0 && ['contato', 'orcamento', 'negociando'].includes(n.status)) selos.push({ texto: 'cliente abriu o orçamento', cor: 'bg-cyan-100 text-cyan-800' });
    if (passoVencido) selos.push({ texto: n.proximo_passo_em === hoje ? 'follow-up hoje' : 'follow-up atrasado', cor: 'bg-rose-100 text-rose-800' });
    if (n.status === 'fechado' && n.sinal_valor > 0 && !n.sinal_pago) selos.push({ texto: 'sinal pendente', cor: 'bg-amber-100 text-amber-800' });
    if (n.status === 'fechado' && precisaFreelancer(n)) {
      if (!n.evento_id) selos.push({ texto: 'escala não aberta', cor: 'bg-amber-100 text-amber-800' });
      else if (faltam(n) > 0) selos.push({ texto: `faltam ${faltam(n)} freelancer(s)`, cor: 'bg-amber-100 text-amber-800' });
      else selos.push({ texto: 'equipe completa', cor: 'bg-emerald-100 text-emerald-800' });
    }
    if (confirmado(n) && n.valor === 0) selos.push({ texto: 'falta o valor', cor: 'bg-gray-100 text-gray-700' });
    if (confirmado(n) && falta > 0 && (n.status === 'realizado' || (n.data_evento && n.data_evento < hoje))) selos.push({ texto: `a receber ${formatCurrencyBR(falta)}`, cor: 'bg-rose-100 text-rose-800' });
    const forms = formularios.filter(f => f.negocio_id === n.id);
    const rf = resumoForms(forms);
    if (rf.conflitos > 0) selos.push({ texto: 'revisar respostas do formulário', cor: 'bg-amber-500 text-white' });
    if (n.status === 'realizado' && falta === 0) selos.push({ texto: 'pago', cor: 'bg-emerald-100 text-emerald-800' });
    if ((n.status === 'contato' || n.status === 'orcamento' || n.status === 'negociando') && dias >= 3 && !passoVencido) selos.push({ texto: `parado há ${dias} dias`, cor: 'bg-gray-100 text-gray-700' });
    return (
      <div key={n.id} draggable={!somenteLeitura} data-testid="cartao" data-status={n.status} data-negocio={n.id} data-destacado={brilho === n.id ? 'sim' : undefined}
        onDragStart={e => { setArrastando(n.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', n.id); }}
        onDragEnd={() => { setArrastando(null); setSobre(null); }}
        className={`relative rounded-xl border bg-white p-3 lg:p-2.5 shadow-sm ${brilho === n.id ? 'border-indigo-600 ring-4 ring-indigo-300' : 'border-gray-200'} ${arrastando === n.id ? 'opacity-50' : ''} ${somenteLeitura ? '' : 'cursor-grab'}`}>
        {!somenteLeitura && confirmado(n) && (
          <button type="button" onClick={() => setLancandoDespesa(n)} data-testid="lancar-despesa" aria-label={`Lançar despesa em ${n.titulo}`} title="Lançar despesa"
            className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-1.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50">
            <Receipt className="w-3.5 h-3.5" aria-hidden /> Despesa
          </button>
        )}
        <button onClick={() => abrirCartao(n)} className={`block w-full text-left ${!somenteLeitura && confirmado(n) ? 'pr-20' : ''}`} aria-label={`Abrir ${n.titulo}`}>
          <p className="font-semibold text-gray-900 leading-snug lg:text-sm line-clamp-2">{n.titulo}</p>
          {rotuloFicha(n) && <p className="text-xs font-medium text-indigo-700">{rotuloFicha(n)}</p>}
          <p className="text-sm lg:text-xs text-gray-600 truncate">{c?.nome ?? 'Cliente'}{c ? <span className="text-gray-400"> · {ORIGENS[c.origem]}</span> : null}</p>
          <div className="mt-1 space-y-0.5 text-xs text-gray-600">
            {n.data_evento && <p className="flex items-center gap-1"><CalendarDays className="w-3 h-3" aria-hidden />{formatDateBR(n.data_evento)}{n.horario && <><Clock className="w-3 h-3 ml-1" aria-hidden />{n.horario.slice(0, 5)}</>}</p>}
            {n.local && <p className="flex items-center gap-1 truncate"><MapPin className="w-3 h-3 shrink-0" aria-hidden />{n.local}</p>}
            {n.criancas != null && <p className="flex items-center gap-1"><Users className="w-3 h-3" aria-hidden />{textoQuantidade(n.criancas, n.segmento, n.idade)}</p>}
            {precisaFreelancer(n) && <p>🧑‍🎤 {freelancersTexto(n)}</p>}
            {n.proximo_passo && <p className="text-gray-700">➜ {n.proximo_passo}{n.proximo_passo_em ? ` (${formatDateBR(n.proximo_passo_em)})` : ''}</p>}
          </div>
          <p className="mt-1.5 font-bold text-gray-900">{formatCurrencyBR(n.valor)}</p>
        </button>
        {selos.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1">{selos.map(s => <span key={s.texto} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${s.cor}`}>{s.texto}</span>)}</div>
        )}
        {n.pedido_novo && c && telefoneWhatsApp(c.telefone) && (
          <a href={linkWhatsApp(mensagemResposta(n, c, empresa), c.telefone)} target="_blank" rel="noopener noreferrer" data-testid="responder-whatsapp"
            className="mt-2 flex w-full items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"><MessageCircle className="w-3.5 h-3.5" aria-hidden /> Responder no WhatsApp</a>
        )}
        {!somenteLeitura && c && (n.status === 'contato' || n.status === 'orcamento' || n.status === 'negociando') && (
          <button onClick={() => setOrcando(n)} data-testid="montar-orcamento"
            className="mt-2 w-full rounded-lg bg-indigo-600 px-2 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700">{n.status === 'contato' ? 'Montar orçamento' : 'Abrir orçamento'}</button>
        )}
        {c && confirmado(n) && (
          <button onClick={() => setListando(n.id)} data-testid="checklist-abrir"
            className="mt-2 w-full rounded-lg border border-indigo-600 bg-white px-2 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50">
            {(() => { const l = checklist.filter(i => i.negocio_id === n.id); return l.length ? `Checklist (${textoFeitos(l)})` : 'Checklist da festa'; })()}
          </button>
        )}
        {c && confirmado(n) && (
          <button onClick={() => setFormando(n.id)} data-testid="formularios-abrir"
            className="mt-2 w-full rounded-lg border border-pink-600 bg-white px-2 py-1.5 text-xs font-semibold text-pink-700 hover:bg-pink-50">
            {`Formulários (${rf.respondidos}/${TIPOS_FORM.length} respondidos)`}
          </button>
        )}
        {c && confirmado(n) && n.valor > 0 && (
          <button onClick={() => setCobrando(n.id)} data-testid="parcelas-abrir"
            className="mt-2 w-full rounded-lg border border-emerald-600 bg-white px-2 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50">Parcelas e cobrança</button>
        )}
        {!somenteLeitura && n.status === 'fechado' && n.precisa_freelancer && !n.evento_id && (
          <button onClick={() => (podeAbrirEscala(n) ? abrir(n) : setAberto({ negocio: n }))}
            className="mt-2 w-full rounded-lg bg-amber-500 px-2 py-1.5 text-xs font-semibold text-white hover:bg-amber-600">Abrir escala no painel</button>
        )}
        {!somenteLeitura && n.status === 'fechado' && !n.precisa_freelancer && !n.evento_id && (
          <button onClick={() => escalarCasa(n)} data-testid="escalar-equipe"
            className="mt-2 w-full rounded-lg border border-amber-500 bg-white px-2 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-50">Escalar equipe</button>
        )}
        {!somenteLeitura && (
          <select aria-label={`Etapa de ${n.titulo}`} value={n.status} onChange={e => mover(n, e.target.value as StatusNegocio)}
            className="mt-2 w-full rounded-lg border border-gray-200 bg-gray-50 px-2 py-1.5 text-xs text-gray-700">
            {[...ETAPAS, 'perdido' as StatusNegocio].map(s => <option key={s} value={s}>{STATUS[s]}</option>)}
          </select>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-gray-600">Arraste o cartão (ou use a lista no cartão) para mudar de etapa.</p>
        {!somenteLeitura && <Button size="sm" onClick={() => setAberto({ negocio: null, statusInicial: 'contato' })}><Plus className="w-4 h-4" /> Novo negócio</Button>}
      </div>

      <div role="tablist" aria-label="Etapas do funil" className="flex gap-2 overflow-x-auto sm:hidden" data-testid="funil-abas">
        {ETAPAS.map(etapa => {
          const qtd = negocios.filter(n => n.status === etapa).length;
          return (
            <button key={etapa} role="tab" aria-selected={etapaCelular === etapa} onClick={() => setEtapaCelular(etapa)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${etapaCelular === etapa ? `${COR[etapa]} text-white` : 'bg-white text-gray-700 border border-gray-200'}`}>
              {STATUS[etapa]} {qtd}
            </button>
          );
        })}
      </div>

      <div className="flex gap-3 overflow-x-auto pb-3 snap-x lg:overflow-visible" data-testid="funil">
        {ETAPAS.map(etapa => {
          const itens = negocios.filter(n => n.status === etapa);
          const total = itens.reduce((t, n) => t + n.valor, 0);
          return (
            <section key={etapa} aria-label={STATUS[etapa]} data-testid={`coluna-${etapa}`}
              onDragOver={e => { if (!somenteLeitura) { e.preventDefault(); setSobre(etapa); } }}
              onDragLeave={() => setSobre(s => (s === etapa ? null : s))}
              onDrop={e => {
                e.preventDefault(); setSobre(null);
                const n = negocios.find(x => x.id === (e.dataTransfer.getData('text/plain') || arrastando));
                if (n) mover(n, etapa);
              }}
              className={`${etapa === etapaCelular ? 'block' : 'hidden'} w-full sm:block sm:w-60 shrink-0 snap-start lg:w-auto lg:min-w-0 lg:flex-1 lg:min-h-[60vh] rounded-2xl bg-gray-100 p-2 ${sobre === etapa ? 'ring-2 ring-indigo-400' : ''}`}>
              <header className={`rounded-xl ${COR[etapa]} px-3 py-2 text-white`}>
                <p className="text-sm font-bold">{STATUS[etapa]} <span className="font-normal opacity-90">· {itens.length}</span></p>
                <p className="text-xs opacity-90" data-testid={`total-${etapa}`}>{formatCurrencyBR(total)}</p>
              </header>
              <div className="mt-2 space-y-2 min-h-16">
                {itens.map(n => cartao(n))}
                {itens.length === 0 && <p className="px-2 py-4 text-center text-xs text-gray-400">Nenhum negócio aqui</p>}
              </div>
            </section>
          );
        })}
      </div>

      {perdidos.length > 0 && (
        <div>
          <button onClick={() => setVerPerdidos(v => !v)} aria-expanded={verPerdidos} className="text-sm font-semibold text-gray-600 underline">
            {verPerdidos ? 'Esconder' : 'Ver'} perdidos ({perdidos.length})
          </button>
          {verPerdidos && <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{perdidos.map(n => (
            <div key={n.id} className="space-y-1">
              {cartao(n)}
              {n.motivo_perda && <p className="px-1 text-xs text-gray-500">Motivo: {n.motivo_perda}</p>}
            </div>
          ))}</div>}
        </div>
      )}

      {formando && (() => {
        const nf = negocios.find(x => x.id === formando);
        const cf = nf && cliente.get(nf.cliente_id);
        return nf && cf ? <FormFormularios negocio={nf} cliente={cf} empresa={empresa} formularios={formularios.filter(f => f.negocio_id === nf.id)} filhos={filhos.filter(k => k.cliente_id === cf.id)}
          somenteLeitura={somenteLeitura} onClose={() => setFormando(null)} onSalvo={recarregar} /> : null;
      })()}
      {listando && (() => {
        const nc = negocios.find(x => x.id === listando);
        const cc = nc && cliente.get(nc.cliente_id);
        return nc && cc ? <FormChecklist negocio={nc} cliente={cc} empresa={empresa} itens={checklist} somenteLeitura={somenteLeitura}
          onClose={() => setListando(null)} onSalvo={recarregar} /> : null;
      })()}

      {orcando && cliente.get(orcando.cliente_id) && (
        <FormOrcamento negocio={orcando} cliente={cliente.get(orcando.cliente_id)!} empresa={empresa} marca={marca}
          onClose={() => setOrcando(null)} onSalvo={recarregar} />
      )}

      {cobrando && (() => {
        const nc = negocios.find(x => x.id === cobrando);
        const cc = nc && cliente.get(nc.cliente_id);
        return nc && cc ? <FormParcelas negocio={nc} cliente={cc} empresa={empresa} parcelas={parcelas} pix={pix} somenteLeitura={somenteLeitura}
          onClose={() => setCobrando(null)} onSalvo={recarregar} /> : null;
      })()}

      {lancandoDespesa && (
        <Modal titulo={`Lançar despesa: ${lancandoDespesa.titulo}`} onClose={() => setLancandoDespesa(null)}>
          <p className="mb-3 text-xs text-gray-600">Entra no custo da festa e na margem. Só você vê.</p>
          <FormDespesa empresaId={empresaId} negocioId={lancandoDespesa.id} onCancelar={() => setLancandoDespesa(null)}
            onSalvo={() => { setLancandoDespesa(null); toast.success('Despesa lançada.'); recarregar(); }} />
        </Modal>
      )}

      {aberto && (
        <FormNegocio empresaId={empresaId} cliente={aberto.negocio ? cliente.get(aberto.negocio.cliente_id) ?? null : null} clientes={clientes}
          negocio={aberto.negocio} statusInicial={aberto.statusInicial} eventos={eventos.filter(e => e.status !== 'cancelado')}
          onClose={() => setAberto(null)} onSalvo={() => { setAberto(null); recarregar(); }} />
      )}
    </div>
  );
}
