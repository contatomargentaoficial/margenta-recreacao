'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Plus, Star, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { formatCurrencyBR, formatDateBR } from '@/lib/utils';
import { textoQuantidade } from '@/lib/formularioPerfil';
import { ORIGENS, ORIGENS_AUTOMATICAS, STATUS, mensagemErroCrm, type Cliente, type Filho, type Negocio, type Origem } from '@/lib/crm';
import { FAIXAS_ETARIAS, FASES, UFS, calcularFicha, cpfValido, formatarCep, formatarCpf, idadeTexto, montarHistorico, proximoAniversario, soDigitos, type EntradaHistorico } from '@/lib/ficha';
import type { ResumoOrcamento } from '@/lib/orcamento';
import { Modal, campoClasse } from './Modal';

interface FilhoForm { id?: string; nome: string; nascimento: string; gosta: string }

const rotulo = 'block text-sm font-semibold text-gray-700 mb-1.5';

export function FichaCliente({ empresaId, cliente, filhos, negocios, resumos, somenteLeitura, onClose, onSalvo }: {
  empresaId: string; cliente: Cliente; filhos: Filho[]; negocios: Negocio[]; resumos: ResumoOrcamento[];
  somenteLeitura: boolean; onClose: () => void; onSalvo: () => void;
}) {
  const [f, setF] = useState({
    nome: cliente.nome, telefone: cliente.telefone ?? '', email: cliente.email ?? '', origem: cliente.origem as Origem,
    cep: formatarCep(cliente.cep), rua: cliente.rua ?? '', numero: cliente.numero ?? '', complemento: cliente.complemento ?? '',
    bairro: cliente.bairro ?? '', cidade: cliente.cidade ?? '', uf: cliente.uf ?? '',
    faixa_etaria: cliente.faixa_etaria ?? '', dor_desejo: cliente.dor_desejo ?? '', observacoes: cliente.observacoes ?? '',
    sem_filhos: cliente.sem_filhos, usa_cpf: !!cliente.cpf, cpf: formatarCpf(cliente.cpf), consentiu: !!cliente.cpf_consentimento_em,
  });
  const [kids, setKids] = useState<FilhoForm[]>(filhos.map(k => ({ id: k.id, nome: k.nome, nascimento: k.nascimento ?? '', gosta: k.gosta ?? '' })));
  const [salvando, setSalvando] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF(x => ({ ...x, [k]: v }));

  // O indicador acompanha o que está na tela, não só o que já foi salvo.
  const progresso = useMemo(() => {
    const ao_vivo: Cliente = {
      ...cliente, nome: f.nome, telefone: f.telefone.trim() || null, email: f.email.trim() || null, cep: soDigitos(f.cep) || null,
      rua: f.rua.trim() || null, numero: f.numero.trim() || null, bairro: f.bairro.trim() || null, cidade: f.cidade.trim() || null,
      uf: f.uf || null, faixa_etaria: f.faixa_etaria || null, dor_desejo: f.dor_desejo.trim() || null, sem_filhos: f.sem_filhos,
    };
    const lista = kids.filter(k => k.nome.trim()).map((k, i) => ({ id: k.id ?? `novo-${i}`, cliente_id: cliente.id, nome: k.nome, nascimento: k.nascimento || null, gosta: k.gosta || null }));
    return calcularFicha(ao_vivo, lista, negocios);
  }, [f, kids, cliente, negocios]);

  const historico = useMemo(() => montarHistorico(negocios, resumos, cliente.id), [negocios, resumos, cliente.id]);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = f.email.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast.error('Confira o e-mail: parece incompleto.'); return; }
    const cep = soDigitos(f.cep);
    if (cep && cep.length !== 8) { toast.error('O CEP tem 8 números.'); return; }
    const cpf = f.usa_cpf ? soDigitos(f.cpf) : '';
    if (f.usa_cpf) {
      if (!f.consentiu) { toast.error('Para guardar o CPF é preciso o consentimento do cliente. Marque a caixa ou apague o CPF.'); return; }
      if (cpf && !cpfValido(cpf)) { toast.error('CPF inválido. Confira os números.'); return; }
    }
    const nomes = kids.filter(k => k.nome.trim());
    if (kids.some(k => !k.nome.trim() && k.nascimento)) { toast.error('Informe o nome do filho que tem nascimento preenchido.'); return; }
    setSalvando(true);
    const dados = {
      nome: f.nome.trim(), telefone: f.telefone.trim() || null, origem: f.origem, observacoes: f.observacoes.trim() || null,
      email: email || null, cep: cep || null, rua: f.rua.trim() || null, numero: f.numero.trim() || null, complemento: f.complemento.trim() || null,
      bairro: f.bairro.trim() || null, cidade: f.cidade.trim() || null, uf: f.uf || null,
      faixa_etaria: f.faixa_etaria || null, dor_desejo: f.dor_desejo.trim() || null, sem_filhos: f.sem_filhos && nomes.length === 0,
      // LGPD: só guarda o CPF com consentimento; a data do consentimento é do primeiro aceite
      cpf: cpf || null, cpf_consentimento_em: cpf ? cliente.cpf_consentimento_em ?? new Date().toISOString() : null,
    };
    const { error } = await supabase.from('crm_clientes').update(dados).eq('id', cliente.id);
    if (error) { setSalvando(false); toast.error(mensagemErroCrm(error, 'Não foi possível salvar a ficha.')); return; }

    // Filhos: apaga os que saíram, atualiza os que mudaram e cria os novos
    const manter = new Set(nomes.map(k => k.id).filter(Boolean) as string[]);
    const apagar = filhos.filter(k => !manter.has(k.id)).map(k => k.id);
    let erroFilhos = null as { message?: string } | null;
    if (apagar.length) erroFilhos = (await supabase.from('crm_filhos').delete().in('id', apagar)).error;
    for (const k of nomes) {
      if (erroFilhos) break;
      const d = { nome: k.nome.trim(), nascimento: k.nascimento || null, gosta: k.gosta.trim() || null };
      const r = k.id
        ? await supabase.from('crm_filhos').update(d).eq('id', k.id)
        : await supabase.from('crm_filhos').insert({ ...d, empresa_id: empresaId, cliente_id: cliente.id });
      erroFilhos = r.error;
    }
    setSalvando(false);
    if (erroFilhos) {
      toast.error(erroFilhos.message?.includes('CRM_LIMITE_FILHOS') ? 'Limite de 30 filhos por cliente.' : mensagemErroCrm(erroFilhos, 'Os dados foram salvos, mas não consegui salvar os filhos.'));
      onSalvo();
      return;
    }
    toast.success('Ficha salva.');
    onSalvo();
  };

  return (
    <Modal titulo={`Ficha de ${cliente.nome}`} onClose={onClose} largo>
      <form onSubmit={salvar} className="space-y-6" data-testid="ficha-cliente">
        <section aria-label="Situação da ficha" className="rounded-xl border border-gray-100 bg-gray-50 p-4" data-testid="ficha-progresso">
          <div className="flex items-center justify-between gap-3">
            <p className="font-semibold text-gray-900">{progresso.completa ? 'Ficha completa' : 'Ficha pendente'}</p>
            <p className="text-sm font-bold text-indigo-700" data-testid="ficha-percentual">{progresso.percentual}%</p>
          </div>
          <div className="mt-2 h-2 rounded-full bg-gray-200" role="progressbar" aria-valuenow={progresso.percentual} aria-valuemin={0} aria-valuemax={100} aria-label="Ficha preenchida">
            <div className={`h-2 rounded-full ${progresso.completa ? 'bg-emerald-500' : 'bg-indigo-500'}`} style={{ width: `${progresso.percentual}%` }} />
          </div>
          {progresso.pendentes.length > 0 && (
            <p className="mt-2 text-sm text-gray-700" data-testid="ficha-faltam"><strong>Falta:</strong> {progresso.pendentes.map(p => p.rotulo).join(', ')}.</p>
          )}
          {progresso.fasesFuturas.length > 0 && (
            <p className="mt-1 text-xs text-gray-500">Ainda não cobrado: {progresso.fasesFuturas.map(x => FASES[x].toLowerCase()).join(' e ')} (aparece quando a festa fecha ou acontece).</p>
          )}
        </section>

        <fieldset disabled={somenteLeitura || salvando} className="space-y-6 min-w-0">
          <section className="space-y-3">
            <h3 className="font-bold text-gray-900">Dados do cliente</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input id="fic-nome" label="Nome" value={f.nome} onChange={e => set('nome', e.target.value)} maxLength={120} required />
              <Input id="fic-tel" label="Celular / WhatsApp" type="tel" value={f.telefone} onChange={e => set('telefone', e.target.value)} maxLength={30} />
              <Input id="fic-email" label="E-mail" type="email" value={f.email} onChange={e => set('email', e.target.value)} maxLength={120} />
              <div>
                <label htmlFor="fic-origem" className={rotulo}>Como chegou até você</label>
                <select id="fic-origem" value={f.origem} onChange={e => set('origem', e.target.value as Origem)} className={campoClasse}>
                  {(Object.keys(ORIGENS) as Origem[]).filter(o => !ORIGENS_AUTOMATICAS.includes(o) || cliente.origem === o).map(o => <option key={o} value={o}>{ORIGENS[o]}</option>)}
                </select>
              </div>
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="font-bold text-gray-900">Endereço</h3>
            <div className="grid gap-3 sm:grid-cols-6">
              <div className="sm:col-span-2"><Input id="fic-cep" label="CEP" inputMode="numeric" value={f.cep} onChange={e => set('cep', formatarCep(e.target.value))} maxLength={9} placeholder="00000-000" /></div>
              <div className="sm:col-span-3"><Input id="fic-rua" label="Rua" value={f.rua} onChange={e => set('rua', e.target.value)} maxLength={120} /></div>
              <div className="sm:col-span-1"><Input id="fic-numero" label="Número" value={f.numero} onChange={e => set('numero', e.target.value)} maxLength={20} /></div>
              <div className="sm:col-span-2"><Input id="fic-compl" label="Complemento" value={f.complemento} onChange={e => set('complemento', e.target.value)} maxLength={60} /></div>
              <div className="sm:col-span-2"><Input id="fic-bairro" label="Bairro" value={f.bairro} onChange={e => set('bairro', e.target.value)} maxLength={80} /></div>
              <div className="sm:col-span-1"><Input id="fic-cidade" label="Cidade" value={f.cidade} onChange={e => set('cidade', e.target.value)} maxLength={80} /></div>
              <div className="sm:col-span-1">
                <label htmlFor="fic-uf" className={rotulo}>UF</label>
                <select id="fic-uf" value={f.uf} onChange={e => set('uf', e.target.value)} className={campoClasse}>
                  <option value="">—</option>
                  {UFS.map(u => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="font-bold text-gray-900">Filhos</h3>
            {kids.length === 0 && !f.sem_filhos && <p className="text-sm text-gray-500">Nenhum filho cadastrado. Adicione quantos quiser.</p>}
            {kids.map((k, i) => {
              const idade = idadeTexto(k.nascimento || null);
              const prox = proximoAniversario(k.nascimento || null);
              return (
                <div key={k.id ?? `n${i}`} className="grid gap-2 sm:grid-cols-[1fr_11rem_auto] items-end" data-testid="filho">
                  <Input id={`fic-filho-nome-${i}`} label={`Filho ${i + 1}`} value={k.nome} onChange={e => setKids(l => l.map((x, j) => j === i ? { ...x, nome: e.target.value } : x))} maxLength={80} />
                  <Input id={`fic-filho-nasc-${i}`} label="Nascimento" type="date" value={k.nascimento} onChange={e => setKids(l => l.map((x, j) => j === i ? { ...x, nascimento: e.target.value } : x))} />
                  <button type="button" onClick={() => setKids(l => l.filter((_, j) => j !== i))} aria-label={`Remover filho ${i + 1}`} className="rounded-lg p-3 text-rose-600 hover:bg-rose-50"><Trash2 className="w-4 h-4" /></button>
                  <div className="sm:col-span-3">
                    <Input id={`fic-filho-gosta-${i}`} label="O que gosta (personagens, brincadeiras)" value={k.gosta} onChange={e => setKids(l => l.map((x, j) => j === i ? { ...x, gosta: e.target.value } : x))} maxLength={300} />
                  </div>
                  {idade && (
                    <p className="sm:col-span-3 -mt-1 text-xs text-gray-500">
                      {idade}{prox && <> · faz {prox.anos} anos em {formatDateBR(prox.data)} ({prox.dias === 0 ? 'hoje' : `em ${prox.dias} dias`})</>}
                    </p>
                  )}
                </div>
              );
            })}
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" variant="outline" size="sm" onClick={() => { setKids(l => [...l, { nome: '', nascimento: '', gosta: '' }]); set('sem_filhos', false); }}><Plus className="w-4 h-4" /> Adicionar filho</Button>
              {kids.length === 0 && (
                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input type="checkbox" checked={f.sem_filhos} onChange={e => set('sem_filhos', e.target.checked)} className="h-4 w-4" /> Sem filhos / não se aplica
                </label>
              )}
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="font-bold text-gray-900">Perfil</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="fic-faixa" className={rotulo}>Faixa etária</label>
                <select id="fic-faixa" value={f.faixa_etaria} onChange={e => set('faixa_etaria', e.target.value)} className={campoClasse}>
                  <option value="">Escolha…</option>
                  {FAIXAS_ETARIAS.map(x => <option key={x} value={x}>{x}</option>)}
                  {f.faixa_etaria && !FAIXAS_ETARIAS.includes(f.faixa_etaria) && <option value={f.faixa_etaria}>{f.faixa_etaria}</option>}
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="fic-dor" className={rotulo}>Principal dor / desejo</label>
              <textarea id="fic-dor" rows={2} value={f.dor_desejo} onChange={e => set('dor_desejo', e.target.value)} maxLength={1000}
                placeholder="Ex.: quer uma festa sem estresse, com a turma toda ocupada" className={campoClasse} />
            </div>
            <div>
              <label htmlFor="fic-obs" className={rotulo}>Observações</label>
              <textarea id="fic-obs" rows={2} value={f.observacoes} onChange={e => set('observacoes', e.target.value)} maxLength={2000} className={campoClasse} />
            </div>
          </section>

          <section className="space-y-3 rounded-xl border border-gray-100 p-3">
            <label className="flex items-start gap-2 text-sm font-semibold text-gray-700">
              <input type="checkbox" checked={f.usa_cpf} onChange={e => setF(x => ({ ...x, usa_cpf: e.target.checked, ...(e.target.checked ? {} : { cpf: '', consentiu: false }) }))} className="mt-0.5 h-4 w-4" data-testid="ficha-usa-cpf" />
              <span>Guardar o CPF do cliente <span className="font-normal text-gray-500">(opcional; não é pedido por padrão)</span></span>
            </label>
            {f.usa_cpf && (
              <div className="space-y-3">
                <Input id="fic-cpf" label="CPF" inputMode="numeric" value={f.cpf} onChange={e => set('cpf', formatarCpf(e.target.value))} maxLength={14} placeholder="000.000.000-00" />
                <label className="flex items-start gap-2 text-sm text-gray-700">
                  <input type="checkbox" checked={f.consentiu} onChange={e => set('consentiu', e.target.checked)} className="mt-0.5 h-4 w-4" data-testid="ficha-cpf-consentimento" />
                  <span>O cliente autorizou guardar o CPF para esta finalidade (contrato/nota). A data do aceite fica registrada{cliente.cpf_consentimento_em ? ` (aceite em ${formatDateBR(cliente.cpf_consentimento_em.slice(0, 10))})` : ''}.</span>
                </label>
              </div>
            )}
          </section>
        </fieldset>

        {!somenteLeitura && <Button type="submit" isLoading={salvando} className="w-full">Salvar ficha</Button>}
      </form>

      <Historico historico={historico} somenteLeitura={somenteLeitura} onSalvo={onSalvo} />
    </Modal>
  );
}

function Historico({ historico, somenteLeitura, onSalvo }: { historico: ReturnType<typeof montarHistorico>; somenteLeitura: boolean; onSalvo: () => void }) {
  const festas = historico.modo === 'festas';
  return (
    <section className="space-y-3 border-t border-gray-100 pt-5" data-testid="ficha-historico" aria-label="Histórico">
      <h3 className="font-bold text-gray-900">{festas ? 'Histórico de festas' : 'Histórico de negociação'}</h3>
      {historico.todas.length === 0 && <p className="text-sm text-gray-500">Ainda sem orçamentos ou festas com este cliente.</p>}
      {festas && historico.festas.map(e => <EntradaFesta key={e.negocio.id} e={e} somenteLeitura={somenteLeitura} onSalvo={onSalvo} />)}
      {festas && historico.outras.length > 0 && <p className="pt-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Outras negociações</p>}
      {(festas ? historico.outras : historico.todas).map(e => <EntradaNegociacao key={e.negocio.id} e={e} />)}
    </section>
  );
}

function EntradaFesta({ e, somenteLeitura, onSalvo }: { e: EntradaHistorico; somenteLeitura: boolean; onSalvo: () => void }) {
  const n = e.negocio;
  const realizada = n.status === 'realizado';
  const [nota, setNota] = useState<number | null>(n.nota_festa);
  const [equipe, setEquipe] = useState(n.feedback_equipe ?? '');
  const [contratante, setContratante] = useState(n.feedback_contratante ?? '');
  const [salvando, setSalvando] = useState(false);
  const salvar = async () => {
    setSalvando(true);
    const { error } = await supabase.from('crm_negocios').update({ nota_festa: nota, feedback_equipe: equipe.trim() || null, feedback_contratante: contratante.trim() || null }).eq('id', n.id);
    setSalvando(false);
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível salvar o pós-festa.')); return; }
    toast.success('Pós-festa salvo.');
    onSalvo();
  };
  const detalhes = [
    n.segmento, n.tema && `tema ${n.tema}`, n.homenageado && `homenageado(a): ${n.homenageado}`, n.criancas != null && textoQuantidade(n.criancas, n.segmento, n.idade), n.idade && n.idade,
    n.servicos.length > 0 && n.servicos.join(', '), n.local,
  ].filter(Boolean) as string[];
  return (
    <div className="rounded-xl border border-gray-100 bg-gray-50 p-3 text-sm space-y-2" data-testid="ficha-festa">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold text-gray-900">{n.titulo}</p>
        <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-700">{STATUS[n.status]}</span>
        <span className="text-gray-600">{n.data_evento ? formatDateBR(n.data_evento) : 'Sem data'}{n.horario ? ` · ${n.horario.slice(0, 5)}${n.horario_fim ? `–${n.horario_fim.slice(0, 5)}` : ''}` : ''}</span>
      </div>
      {detalhes.length > 0 && <p className="text-gray-600">{detalhes.join(' · ')}</p>}
      <p className="text-gray-700">
        Valor {formatCurrencyBR(n.valor)}{n.condicao_pagto ? ` (${n.condicao_pagto})` : ''}
        {n.sinal_valor > 0 && <> · sinal {formatCurrencyBR(n.sinal_valor)} {n.sinal_pago ? 'pago' : 'pendente'}</>}
        {' · '}{n.saldo_pago ? 'quitada' : 'saldo em aberto'}
      </p>
      {realizada && (
        <div className="space-y-2 border-t border-gray-200 pt-2" data-testid="ficha-posfesta">
          <div className="flex items-center gap-1" role="group" aria-label="Nota da festa">
            <span className="mr-1 text-xs font-semibold text-gray-600">Nota da festa</span>
            {[1, 2, 3, 4, 5].map(i => (
              <button key={i} type="button" disabled={somenteLeitura} onClick={() => setNota(nota === i ? null : i)} aria-label={`${i} ${i === 1 ? 'estrela' : 'estrelas'}`} aria-pressed={nota === i}>
                <Star className={`h-5 w-5 ${nota != null && i <= nota ? 'fill-amber-400 text-amber-400' : 'text-gray-300'}`} />
              </button>
            ))}
          </div>
          <textarea aria-label="Feedback da equipe" rows={2} value={equipe} onChange={ev => setEquipe(ev.target.value)} maxLength={1000} disabled={somenteLeitura}
            placeholder="Feedback da equipe (o que funcionou, o que melhorar)" className={campoClasse} />
          <textarea aria-label="Feedback do contratante" rows={2} value={contratante} onChange={ev => setContratante(ev.target.value)} maxLength={1000} disabled={somenteLeitura}
            placeholder="Feedback do contratante (o que o cliente disse)" className={campoClasse} />
          {!somenteLeitura && <Button type="button" size="sm" variant="secondary" isLoading={salvando} onClick={salvar}>Salvar pós-festa</Button>}
        </div>
      )}
    </div>
  );
}

function EntradaNegociacao({ e }: { e: EntradaHistorico }) {
  const n = e.negocio, o = e.orcamento;
  const linhas: string[] = [];
  linhas.push(`Em "${STATUS[n.status]}" desde ${formatDateBR(n.etapa_desde.slice(0, 10))}`);
  if (n.valor > 0) linhas.push(`valor ${formatCurrencyBR(n.valor)}`);
  if (o?.aberto_em) linhas.push(`orçamento aberto pelo cliente (${o.abertos}x)`);
  if (o?.resposta === 'aceito') linhas.push(`cliente aceitou o orçamento${o.respondido_em ? ` em ${formatDateBR(o.respondido_em.slice(0, 10))}` : ''}`);
  if (o?.resposta === 'ajuste') linhas.push(`cliente pediu ajuste${o.respondido_em ? ` em ${formatDateBR(o.respondido_em.slice(0, 10))}` : ''}`);
  return (
    <div className="rounded-xl border border-gray-100 bg-gray-50 p-3 text-sm space-y-1" data-testid="ficha-negociacao">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold text-gray-900">{n.titulo}</p>
        <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-700">{STATUS[n.status]}</span>
        {n.data_evento && <span className="text-gray-600">para {formatDateBR(n.data_evento)}</span>}
      </div>
      <p className="text-gray-600">{linhas.join(' · ')}</p>
      {o?.resposta === 'ajuste' && o.resposta_recado && <p className="text-gray-700">Recado do cliente: “{o.resposta_recado}”</p>}
      {n.proximo_passo && n.status !== 'perdido' && <p className="text-gray-700">Próximo passo: {n.proximo_passo}{n.proximo_passo_em ? ` (${formatDateBR(n.proximo_passo_em)})` : ''}</p>}
      {n.status === 'perdido' && <p className="text-rose-700">Motivo da perda: {n.motivo_perda || 'não informado'}</p>}
    </div>
  );
}
