'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { formatCurrencyBR } from '@/lib/utils';
import { buscarTalentos } from '@/lib/talentos';
import { avisarRecreadores } from '@/lib/push';
import { perfilFesta } from '@/lib/formularioPerfil';
import { CONDICOES, ETAPAS, ORIGENS, ORIGENS_AUTOMATICAS, SEGMENTOS, SERVICOS, STATUS, abrirEscala, ehAniversario, mensagemErroCrm, type Cliente, type EventoEscala, type Negocio, type Origem, type StatusNegocio, type VagaFreelancer } from '@/lib/crm';
import { Modal, campoClasse } from './Modal';

const NOVO = '__novo__';
const todasEtapas: StatusNegocio[] = [...ETAPAS, 'perdido'];

/**
 * Cartão do negócio: dados da festa, pagamento, próximo passo e equipe.
 * Sem `cliente` (criado pelo funil), o formulário pergunta quem é o cliente (existente ou novo).
 */
export function FormNegocio({ empresaId, cliente, clientes = [], negocio, eventos, statusInicial, onClose, onSalvo }: {
  empresaId: string; cliente: Cliente | null; clientes?: Cliente[]; negocio: Negocio | null; eventos: EventoEscala[];
  statusInicial?: StatusNegocio; onClose: () => void; onSalvo: () => void;
}) {
  const [clienteId, setClienteId] = useState(cliente?.id ?? (clientes.length ? '' : NOVO));
  const [novo, setNovo] = useState({ nome: '', telefone: '', origem: 'indicacao' as Origem });
  const [f, setF] = useState({
    titulo: negocio?.titulo ?? '', descricao: negocio?.descricao ?? '', data_evento: negocio?.data_evento ?? '',
    horario: negocio?.horario?.slice(0, 5) ?? '', horario_fim: negocio?.horario_fim?.slice(0, 5) ?? '', local: negocio?.local ?? '',
    criancas: negocio?.criancas != null ? String(negocio.criancas) : '', idade: negocio?.idade ?? '',
    valor: negocio ? String(negocio.valor) : '', sinal_valor: negocio?.sinal_valor ? String(negocio.sinal_valor) : '',
    sinal_pago: negocio?.sinal_pago ?? false, saldo_pago: negocio?.saldo_pago ?? false,
    status: (negocio?.status ?? statusInicial ?? 'orcamento') as StatusNegocio,
    proximo_passo: negocio?.proximo_passo ?? '', proximo_passo_em: negocio?.proximo_passo_em ?? '',
    motivo_perda: negocio?.motivo_perda ?? '',
    segmento: negocio?.segmento ?? '', tema: negocio?.tema ?? '', homenageado: negocio?.homenageado ?? '',
    homenageado_nasc: negocio?.homenageado_nasc ?? '', condicao_pagto: negocio?.condicao_pagto ?? '',
  });
  const [servicos, setServicos] = useState<string[]>(negocio?.servicos ?? []);
  const [salvando, setSalvando] = useState(false);
  const [precisa, setPrecisa] = useState(negocio?.precisa_freelancer ?? false);
  const [vagas, setVagas] = useState<{ talento: string; qtd: string; cache: string }[]>(
    negocio?.freelancers?.length ? negocio.freelancers.map(v => ({ talento: v.talento, qtd: String(v.vagas), cache: String(v.cache) })) : [{ talento: '', qtd: '1', cache: '' }]);
  const [talentos, setTalentos] = useState<string[]>([]);
  useEffect(() => { buscarTalentos().then(setTalentos); }, []);
  const ligado = eventos.find(e => e.id === negocio?.evento_id);
  const num = (s: string) => Number(s.replace(',', '.')) || 0;
  const confirmada = f.status === 'fechado' || f.status === 'realizado';

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    const valor = num(f.valor), sinal = num(f.sinal_valor);
    if (sinal > valor) { toast.error('O sinal não pode ser maior que o valor combinado.'); return; }
    if (confirmada && !f.data_evento) { toast.error('Informe a data da festa para fechar.'); return; }
    const emEscala = !!negocio?.evento_id;   // escala já aberta: vagas e cachê mudam no painel
    let freelancers: VagaFreelancer[] = negocio?.freelancers ?? [];
    if (precisa && !emEscala) {
      freelancers = vagas.map(v => ({ talento: v.talento.trim(), vagas: Math.floor(num(v.qtd)), cache: num(v.cache) }));
      if (freelancers.some(v => !v.talento)) { toast.error('Escolha o talento de cada freelancer.'); return; }
      if (freelancers.some(v => !(v.vagas >= 1))) { toast.error('Cada linha de freelancer precisa de pelo menos 1 vaga.'); return; }
      if (freelancers.some(v => !(v.cache > 0))) { toast.error('Informe o cachê de cada freelancer.'); return; }
      if (new Set(freelancers.map(v => v.talento)).size !== freelancers.length) { toast.error('Cada talento só pode aparecer uma vez. Some as quantidades.'); return; }
    }
    if (precisa && f.status === 'fechado' && !emEscala && (!f.horario || !f.horario_fim || !f.local.trim())) {
      toast.error('Para abrir a escala de freelancers informe o horário de início e de término e o local.'); return;
    }
    if (!cliente && !clienteId) { toast.error('Escolha o cliente ou cadastre um novo.'); return; }
    if (!cliente && clienteId === NOVO && !novo.nome.trim()) { toast.error('Informe o nome do cliente.'); return; }
    setSalvando(true);

    let cid = cliente?.id ?? clienteId;
    if (!cliente && clienteId === NOVO) {
      const { data, error } = await supabase.from('crm_clientes')
        .insert({ empresa_id: empresaId, nome: novo.nome.trim(), telefone: novo.telefone.trim() || null, origem: novo.origem })
        .select('id').single();
      if (error || !data) { setSalvando(false); toast.error(mensagemErroCrm(error, 'Não foi possível cadastrar o cliente.')); return; }
      cid = data.id;
    }

    const dados = {
      titulo: f.titulo.trim(), descricao: f.descricao.trim() || null, data_evento: f.data_evento || null,
      horario: f.horario || null, horario_fim: f.horario_fim || null, local: f.local.trim() || null,
      precisa_freelancer: precisa, ...(emEscala ? {} : { freelancers: precisa ? freelancers : [] }),
      criancas: f.criancas.trim() ? Math.max(0, Math.min(1000, Math.round(num(f.criancas)))) : null, idade: f.idade.trim() || null,
      valor, sinal_valor: sinal, sinal_pago: sinal > 0 && f.sinal_pago, saldo_pago: confirmada && f.saldo_pago, status: f.status,
      proximo_passo: f.proximo_passo.trim() || null, proximo_passo_em: f.proximo_passo_em || null,
      motivo_perda: f.status === 'perdido' ? f.motivo_perda.trim() || null : null,
      segmento: f.segmento || null, servicos, condicao_pagto: f.condicao_pagto || null,
      tema: f.tema.trim() || null, homenageado: f.homenageado.trim() || null,
      homenageado_nasc: ehAniversario(f.segmento) && f.homenageado_nasc ? f.homenageado_nasc : null,
    };
    const { data: salvo, error } = negocio
      ? await supabase.from('crm_negocios').update(dados).eq('id', negocio.id).select('id, evento_id').single()
      : await supabase.from('crm_negocios').insert({ ...dados, empresa_id: empresaId, cliente_id: cid }).select('id, evento_id').single();
    if (error || !salvo) { setSalvando(false); toast.error(mensagemErroCrm(error, 'Não foi possível salvar o negócio.')); return; }

    // Festa fechada que precisa de freelancers: abre a escala no painel (evento + vagas + convites)
    if (f.status === 'fechado' && precisa && !salvo.evento_id) {
      try {
        const r = await abrirEscala(salvo.id);
        toast.success('Salvo. Escala aberta no painel. Em "Quem vai" você escala a equipe ou convida a rede quando quiser.');
        if (r.convidados > 0) void avisarRecreadores(r.eventoId, 'convite');
      } catch (err) {
        toast.error(`Festa salva, mas a escala não abriu: ${mensagemErroCrm(err as { message?: string }, 'tente de novo pelo cartão da festa.')}`);
      }
    } else {
      toast.success('Salvo.');
      const mudou = negocio?.evento_id && (negocio.data_evento !== (f.data_evento || null) || negocio.horario?.slice(0, 5) !== (f.horario || undefined) || negocio.local !== (f.local.trim() || null));
      if (mudou && negocio?.evento_id) void avisarRecreadores(negocio.evento_id, 'mudou');
    }
    setSalvando(false);
    onSalvo();
  };

  const nomeCliente = cliente?.nome ?? clientes.find(c => c.id === clienteId)?.nome;
  return (
    <Modal titulo={negocio ? `Negócio de ${nomeCliente ?? 'cliente'}` : cliente ? `Novo negócio de ${cliente.nome}` : 'Novo negócio'} onClose={onClose}>
      <form onSubmit={salvar} className="space-y-4">
        {!cliente && (
          <fieldset className="space-y-3 rounded-xl border border-gray-100 bg-gray-50 p-3">
            <legend className="px-1 text-sm font-semibold text-gray-700">Cliente</legend>
            {clientes.length > 0 && (
              <select id="neg-cliente" aria-label="Cliente" value={clienteId} onChange={e => setClienteId(e.target.value)} className={campoClasse}>
                <option value="">Escolha um cliente…</option>
                {clientes.map(c => <option key={c.id} value={c.id}>{c.nome}{c.telefone ? ` · ${c.telefone}` : ''}</option>)}
                <option value={NOVO}>+ Novo cliente</option>
              </select>
            )}
            {clienteId === NOVO && (
              <>
                <Input id="neg-novo-nome" label="Nome do cliente" value={novo.nome} onChange={e => setNovo({ ...novo, nome: e.target.value })} maxLength={120} />
                <Input id="neg-novo-tel" label="Telefone / WhatsApp" inputMode="tel" value={novo.telefone} onChange={e => setNovo({ ...novo, telefone: e.target.value })} maxLength={30} />
                <div>
                  <label htmlFor="neg-novo-origem" className="block text-sm font-semibold text-gray-700 mb-1.5">De onde veio?</label>
                  <select id="neg-novo-origem" value={novo.origem} onChange={e => setNovo({ ...novo, origem: e.target.value as Origem })} className={campoClasse}>
                    {(Object.keys(ORIGENS) as Origem[]).filter(o => !ORIGENS_AUTOMATICAS.includes(o)).map(o => <option key={o} value={o}>{ORIGENS[o]}</option>)}
                  </select>
                </div>
              </>
            )}
          </fieldset>
        )}

        <Input id="neg-titulo" label="Festa" placeholder="Ex.: Aniversário 5 anos da Maria" value={f.titulo} onChange={e => setF({ ...f, titulo: e.target.value })} maxLength={120} required />
        <div>
          <label htmlFor="neg-status" className="block text-sm font-semibold text-gray-700 mb-1.5">Etapa</label>
          <select id="neg-status" value={f.status} onChange={e => setF({ ...f, status: e.target.value as StatusNegocio })} className={campoClasse}>
            {todasEtapas.map(s => <option key={s} value={s}>{STATUS[s]}</option>)}
          </select>
        </div>
        {f.status === 'perdido' && (
          <Input id="neg-motivo" label="Por que não fechou? (opcional)" placeholder="Ex.: achou caro, escolheu outra empresa" value={f.motivo_perda} onChange={e => setF({ ...f, motivo_perda: e.target.value })} maxLength={200} />
        )}

        <fieldset className="space-y-3">
          <legend className="text-sm font-bold text-gray-900">Tipo de festa</legend>
          <div>
            <label htmlFor="neg-segmento" className="block text-sm font-semibold text-gray-700 mb-1.5">Segmento</label>
            <select id="neg-segmento" value={f.segmento} onChange={e => setF({ ...f, segmento: e.target.value })} className={campoClasse}>
              <option value="">Não informado</option>
              {[...new Set([...SEGMENTOS, ...(f.segmento ? [f.segmento] : [])])].map(x => <option key={x} value={x}>{x}</option>)}
            </select>
          </div>
          <Input id="neg-homenageado" label="Homenageado / protagonista da festa" placeholder="Ex.: Maria, os noivos, turma do 5º ano" value={f.homenageado} onChange={e => setF({ ...f, homenageado: e.target.value })} maxLength={80} />
          {ehAniversario(f.segmento) && (
            <Input id="neg-nasc" label="Data de nascimento (opcional)" type="date" value={f.homenageado_nasc} onChange={e => setF({ ...f, homenageado_nasc: e.target.value })} />
          )}
          <Input id="neg-tema" label="Tema" placeholder="Ex.: Frozen, super-heróis, havaiano" value={f.tema} onChange={e => setF({ ...f, tema: e.target.value })} maxLength={80} />
          <div role="group" aria-label="Serviços contratados">
            <p className="block text-sm font-semibold text-gray-700 mb-1.5">Serviços contratados</p>
            <div className="flex flex-wrap gap-2">
              {[...new Set([...SERVICOS, ...servicos])].map(x => {
                const marcado = servicos.includes(x);
                return (
                  <button key={x} type="button" aria-pressed={marcado} onClick={() => setServicos(marcado ? servicos.filter(y => y !== x) : servicos.length >= 10 ? servicos : [...servicos, x])}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold ${marcado ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-gray-200 bg-white text-gray-700'}`}>{x}</button>
                );
              })}
            </div>
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-sm font-bold text-gray-900">Dados da festa</legend>
          <div className="grid grid-cols-2 gap-4">
            <Input id="neg-data" label={confirmada ? 'Data da festa' : 'Data (se já souber)'} type="date" value={f.data_evento} onChange={e => setF({ ...f, data_evento: e.target.value })} />
            <Input id="neg-horario" label="Início" type="time" value={f.horario} onChange={e => setF({ ...f, horario: e.target.value })} />
          </div>
          <Input id="neg-horario-fim" label="Término" type="time" value={f.horario_fim} onChange={e => setF({ ...f, horario_fim: e.target.value })} />
          <Input id="neg-local" label="Local" placeholder="Ex.: Salão do condomínio, buffet, casa da família" value={f.local} onChange={e => setF({ ...f, local: e.target.value })} maxLength={200} />
          <div className="grid grid-cols-2 gap-4">
            <Input id="neg-criancas" label={perfilFesta(f.segmento) === 'infantil' ? 'Nº de crianças' : 'Nº de pessoas'} inputMode="numeric" value={f.criancas} onChange={e => setF({ ...f, criancas: e.target.value })} />
            <Input id="neg-idade" label="Idade" placeholder="Ex.: 5 anos" value={f.idade} onChange={e => setF({ ...f, idade: e.target.value })} maxLength={40} />
          </div>
          <div>
            <label htmlFor="neg-desc" className="block text-sm font-semibold text-gray-700 mb-1.5">O que está combinado (vai no texto do orçamento)</label>
            <textarea id="neg-desc" rows={3} value={f.descricao} onChange={e => setF({ ...f, descricao: e.target.value })} maxLength={2000}
              placeholder="Ex.: 3 horas de recreação com 2 recreadores, pintura facial e brincadeiras" className={campoClasse} />
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-sm font-bold text-gray-900">Freelancers</legend>
          <div className="flex gap-2" role="radiogroup" aria-label="Vai precisar de freelancers?">
            {[true, false].map(v => (
              <button key={String(v)} type="button" role="radio" aria-checked={precisa === v} onClick={() => setPrecisa(v)} id={v ? 'neg-precisa-sim' : 'neg-precisa-nao'}
                className={`flex-1 rounded-xl border px-3 py-2 text-sm font-semibold ${precisa === v ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-gray-200 bg-white text-gray-700'}`}>
                {v ? 'Vai precisar de freelancers' : 'Não precisa'}
              </button>
            ))}
          </div>
          {precisa && negocio?.evento_id && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-900" data-testid="escala-aberta">
              <p className="font-semibold">Escala aberta no painel de eventos</p>
              {ligado ? (
                <>
                  <p>{ligado.vagas_confirmadas} de {ligado.vagas_totais} freelancer(s) confirmado(s).</p>
                  {ligado.evento_vagas && ligado.evento_vagas.length > 0 && (
                    <ul className="mt-1 list-disc pl-5">{ligado.evento_vagas.map(v => <li key={v.talento}>{v.vagas}× {v.talento}{v.cache ? ` (${formatCurrencyBR(Number(v.cache))} cada)` : ''}</li>)}</ul>
                  )}
                </>
              ) : <p>A escala existe no painel (ou foi cancelada).</p>}
              <p className="mt-1 text-emerald-800">Para mudar quantidade ou cachê, edite o evento no painel. Data, horário e local você muda aqui ou lá: os dois lados ficam iguais.</p>
            </div>
          )}
          {precisa && !negocio?.evento_id && (
            <div className="space-y-2">
              {vagas.map((v, i) => (
                <div key={i} className="grid grid-cols-[1fr_4rem_6rem_auto] items-end gap-2" data-testid="freelancer-linha">
                  <div>
                    <label htmlFor={`neg-fl-talento-${i}`} className="block text-xs font-semibold text-gray-600 mb-1">Talento</label>
                    <select id={`neg-fl-talento-${i}`} value={v.talento} onChange={e => setVagas(vagas.map((x, j) => j === i ? { ...x, talento: e.target.value } : x))} className={campoClasse}>
                      <option value="">Escolha…</option>
                      {talentos.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor={`neg-fl-qtd-${i}`} className="block text-xs font-semibold text-gray-600 mb-1">Qtd</label>
                    <input id={`neg-fl-qtd-${i}`} inputMode="numeric" value={v.qtd} onChange={e => setVagas(vagas.map((x, j) => j === i ? { ...x, qtd: e.target.value } : x))} className={campoClasse} />
                  </div>
                  <div>
                    <label htmlFor={`neg-fl-cache-${i}`} className="block text-xs font-semibold text-gray-600 mb-1">Cachê (R$)</label>
                    <input id={`neg-fl-cache-${i}`} inputMode="decimal" value={v.cache} onChange={e => setVagas(vagas.map((x, j) => j === i ? { ...x, cache: e.target.value } : x))} className={campoClasse} />
                  </div>
                  {vagas.length > 1 && <button type="button" aria-label="Tirar esta linha" onClick={() => setVagas(vagas.filter((_, j) => j !== i))} className="mb-2 rounded-lg px-2 py-1 text-rose-600 hover:bg-rose-50">✕</button>}
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={() => setVagas([...vagas, { talento: '', qtd: '1', cache: '' }])}>+ Outro talento</Button>
              <p className="text-xs text-gray-500">
                {f.status === 'fechado'
                  ? 'Ao salvar, a escala abre no painel de eventos e quem tem o talento é convidado.'
                  : 'Guardamos o plano. Quando a festa for para "Festa fechada", a escala abre sozinha no painel e os recreadores são convidados.'}
              </p>
            </div>
          )}
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-sm font-bold text-gray-900">Pagamento</legend>
          <div className="grid grid-cols-2 gap-4">
            <Input id="neg-valor" label="Valor combinado (R$)" inputMode="decimal" value={f.valor} onChange={e => setF({ ...f, valor: e.target.value })} required />
            <Input id="neg-sinal" label="Sinal (R$)" inputMode="decimal" value={f.sinal_valor} onChange={e => setF({ ...f, sinal_valor: e.target.value })} />
          </div>
          <div>
            <label htmlFor="neg-condicao" className="block text-sm font-semibold text-gray-700 mb-1.5">Condição de pagamento</label>
            <select id="neg-condicao" value={f.condicao_pagto} onChange={e => setF({ ...f, condicao_pagto: e.target.value })} className={campoClasse}>
              <option value="">Não informada</option>
              {[...new Set([...CONDICOES, ...(f.condicao_pagto ? [f.condicao_pagto] : [])])].map(x => <option key={x} value={x}>{x}</option>)}
            </select>
          </div>
          {num(f.sinal_valor) > 0 && (
            <label className="flex items-center gap-2 text-sm font-semibold text-gray-700">
              <input id="neg-sinal-pago" type="checkbox" checked={f.sinal_pago} onChange={e => setF({ ...f, sinal_pago: e.target.checked })} className="w-4 h-4" /> Sinal já foi pago
            </label>
          )}
          {confirmada && (
            <label className="flex items-center gap-2 text-sm font-semibold text-gray-700">
              <input id="neg-saldo-pago" type="checkbox" checked={f.saldo_pago} onChange={e => setF({ ...f, saldo_pago: e.target.checked })} className="w-4 h-4" /> Tudo pago (saldo recebido)
            </label>
          )}
        </fieldset>

        {f.status !== 'perdido' && f.status !== 'realizado' && (
          <fieldset className="space-y-3">
            <legend className="text-sm font-bold text-gray-900">Próximo passo</legend>
            <Input id="neg-passo" label="O que fazer" placeholder="Ex.: ligar para confirmar o orçamento" value={f.proximo_passo} onChange={e => setF({ ...f, proximo_passo: e.target.value })} maxLength={200} />
            <Input id="neg-passo-em" label="Quando" type="date" value={f.proximo_passo_em} onChange={e => setF({ ...f, proximo_passo_em: e.target.value })} />
          </fieldset>
        )}

        <Button type="submit" isLoading={salvando} className="w-full">Salvar</Button>
      </form>
    </Modal>
  );
}
