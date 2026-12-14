'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { formatDateBR } from '@/lib/utils';
import { ETAPAS, ORIGENS, STATUS, mensagemErroCrm, type Cliente, type EventoEscala, type Negocio, type Origem, type StatusNegocio } from '@/lib/crm';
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
    horario: negocio?.horario?.slice(0, 5) ?? '', local: negocio?.local ?? '',
    criancas: negocio?.criancas != null ? String(negocio.criancas) : '', idade: negocio?.idade ?? '',
    valor: negocio ? String(negocio.valor) : '', sinal_valor: negocio?.sinal_valor ? String(negocio.sinal_valor) : '',
    sinal_pago: negocio?.sinal_pago ?? false, saldo_pago: negocio?.saldo_pago ?? false,
    status: (negocio?.status ?? statusInicial ?? 'orcamento') as StatusNegocio, evento_id: negocio?.evento_id ?? '',
    proximo_passo: negocio?.proximo_passo ?? '', proximo_passo_em: negocio?.proximo_passo_em ?? '',
    motivo_perda: negocio?.motivo_perda ?? '',
  });
  const [salvando, setSalvando] = useState(false);
  const num = (s: string) => Number(s.replace(',', '.')) || 0;
  const confirmada = f.status === 'fechado' || f.status === 'realizado';

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    const valor = num(f.valor), sinal = num(f.sinal_valor);
    if (sinal > valor) { toast.error('O sinal não pode ser maior que o valor combinado.'); return; }
    if (confirmada && !f.data_evento) { toast.error('Informe a data da festa para fechar.'); return; }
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
      horario: f.horario || null, local: f.local.trim() || null,
      criancas: f.criancas.trim() ? Math.max(0, Math.min(1000, Math.round(num(f.criancas)))) : null, idade: f.idade.trim() || null,
      valor, sinal_valor: sinal, sinal_pago: sinal > 0 && f.sinal_pago, saldo_pago: confirmada && f.saldo_pago, status: f.status,
      evento_id: confirmada ? f.evento_id || null : null,
      proximo_passo: f.proximo_passo.trim() || null, proximo_passo_em: f.proximo_passo_em || null,
      motivo_perda: f.status === 'perdido' ? f.motivo_perda.trim() || null : null,
    };
    const { error } = negocio
      ? await supabase.from('crm_negocios').update(dados).eq('id', negocio.id)
      : await supabase.from('crm_negocios').insert({ ...dados, empresa_id: empresaId, cliente_id: cid });
    setSalvando(false);
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível salvar o negócio.')); return; }
    toast.success('Salvo.');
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
                    {(Object.keys(ORIGENS) as Origem[]).filter(o => o !== 'vitrine').map(o => <option key={o} value={o}>{ORIGENS[o]}</option>)}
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
          <legend className="text-sm font-bold text-gray-900">Dados da festa</legend>
          <div className="grid grid-cols-2 gap-4">
            <Input id="neg-data" label={confirmada ? 'Data da festa' : 'Data (se já souber)'} type="date" value={f.data_evento} onChange={e => setF({ ...f, data_evento: e.target.value })} />
            <Input id="neg-horario" label="Horário" type="time" value={f.horario} onChange={e => setF({ ...f, horario: e.target.value })} />
          </div>
          <Input id="neg-local" label="Local" placeholder="Ex.: Salão do condomínio, buffet, casa da família" value={f.local} onChange={e => setF({ ...f, local: e.target.value })} maxLength={200} />
          <div className="grid grid-cols-2 gap-4">
            <Input id="neg-criancas" label="Nº de crianças" inputMode="numeric" value={f.criancas} onChange={e => setF({ ...f, criancas: e.target.value })} />
            <Input id="neg-idade" label="Idade / tema" placeholder="Ex.: 5 anos, tema Frozen" value={f.idade} onChange={e => setF({ ...f, idade: e.target.value })} maxLength={40} />
          </div>
          <div>
            <label htmlFor="neg-desc" className="block text-sm font-semibold text-gray-700 mb-1.5">O que está combinado (vai no texto do orçamento)</label>
            <textarea id="neg-desc" rows={3} value={f.descricao} onChange={e => setF({ ...f, descricao: e.target.value })} maxLength={2000}
              placeholder="Ex.: 3 horas de recreação com 2 recreadores, pintura facial e brincadeiras" className={campoClasse} />
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-sm font-bold text-gray-900">Pagamento</legend>
          <div className="grid grid-cols-2 gap-4">
            <Input id="neg-valor" label="Valor combinado (R$)" inputMode="decimal" value={f.valor} onChange={e => setF({ ...f, valor: e.target.value })} required />
            <Input id="neg-sinal" label="Sinal (R$)" inputMode="decimal" value={f.sinal_valor} onChange={e => setF({ ...f, sinal_valor: e.target.value })} />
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

        {confirmada && eventos.length > 0 && (
          <div>
            <label htmlFor="neg-evento" className="block text-sm font-semibold text-gray-700 mb-1.5">Equipe (escala de recreadores)</label>
            <select id="neg-evento" value={f.evento_id} onChange={e => setF({ ...f, evento_id: e.target.value })} className={campoClasse}>
              <option value="">Sem escala vinculada</option>
              {eventos.map(ev => <option key={ev.id} value={ev.id}>{ev.titulo} · {formatDateBR(ev.data_evento)}</option>)}
            </select>
          </div>
        )}
        <Button type="submit" isLoading={salvando} className="w-full">Salvar</Button>
      </form>
    </Modal>
  );
}
