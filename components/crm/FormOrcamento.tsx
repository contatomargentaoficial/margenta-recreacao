'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Link2, MessageCircle, Printer, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatCurrencyBR, formatDateBR, hojeISO, linkWhatsApp, telefoneWhatsApp } from '@/lib/utils';
import { mensagemErroCrm, type Cliente, type Negocio } from '@/lib/crm';
import { UNIDADES, linkOrcamento, mensagemErroOrcamento, numeroBR, qtdTexto, subtotalItens, textoOrcamentoItens, totalOrcamento, validadePadrao, type ItemOrcamento, type Orcamento, type Servico } from '@/lib/orcamento';
import { Modal, campoClasse } from './Modal';

interface Info { token: string; link_ativo: boolean; resposta: 'aceito' | 'ajuste' | null; resposta_recado: string | null; abertos: number }
const INFO_COLUNAS = 'token, link_ativo, resposta, resposta_recado, abertos';
interface Linha { nome: string; unidade: string; preco: string; qtd: string }
const NOVA = '__nova__';
const num = (s: string) => numeroBR(s);
const doTexto = (l: Linha): ItemOrcamento => ({ nome: l.nome.trim(), unidade: l.unidade, preco: num(l.preco), qtd: num(l.qtd) });
const paraLinha = (i: ItemOrcamento): Linha => ({ nome: i.nome, unidade: i.unidade, preco: String(i.preco).replace('.', ','), qtd: qtdTexto(i.qtd) });

/** Orçamento da festa: serviços, quantidade, preço, desconto, sinal e validade. Envia pelo WhatsApp ou imprime em PDF. */
export function FormOrcamento({ negocio, cliente, empresa, onClose, onSalvo }: {
  negocio: Negocio; cliente: Cliente; empresa: string; onClose: () => void; onSalvo: () => void;
}) {
  const [carregado, setCarregado] = useState(false);
  const [catalogo, setCatalogo] = useState<Servico[]>([]);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [desconto, setDesconto] = useState('');
  const [sinal, setSinal] = useState(negocio.sinal_valor ? String(negocio.sinal_valor).replace('.', ',') : '');
  const [validade, setValidade] = useState(validadePadrao(hojeISO()));
  const [obs, setObs] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [info, setInfo] = useState<Info | null>(null);

  useEffect(() => {
    let vivo = true;
    Promise.all([
      supabase.from('crm_servicos').select('id, nome, preco, unidade').order('nome'),
      supabase.from('crm_orcamentos').select(`itens, desconto, total, validade, observacoes, enviado_em, ${INFO_COLUNAS}`).eq('negocio_id', negocio.id).maybeSingle(),
    ]).then(([s, o]) => {
      if (!vivo) return;
      const cat = ((s.data as Servico[]) ?? []).map(x => ({ ...x, preco: Number(x.preco) }));
      setCatalogo(cat);
      const orc = o.data as (Orcamento & Info) | null;
      if (orc) {
        setInfo({ token: orc.token, link_ativo: orc.link_ativo, resposta: orc.resposta, resposta_recado: orc.resposta_recado, abertos: orc.abertos });
        setLinhas(orc.itens.map(paraLinha));
        setDesconto(orc.desconto ? String(orc.desconto).replace('.', ',') : '');
        if (orc.validade) setValidade(orc.validade);
        setObs(orc.observacoes ?? '');
      } else {
        // Primeira vez: já traz os serviços marcados na ficha da festa, com o preço da lista.
        setLinhas(negocio.servicos.map(nome => {
          const c = cat.find(x => x.nome === nome);
          return { nome, unidade: c?.unidade ?? 'por festa', preco: c ? String(c.preco).replace('.', ',') : '', qtd: '1' };
        }));
      }
      setCarregado(true);
    });
    return () => { vivo = false; };
  }, [negocio.id, negocio.servicos]);

  const itens = useMemo(() => linhas.map(doTexto), [linhas]);
  const sub = subtotalItens(itens);
  const desc = num(desconto);
  const total = totalOrcamento(itens, desc);
  const sin = num(sinal);

  const atualizar = (i: number, p: Partial<Linha>) => setLinhas(ls => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const adicionar = (id: string) => {
    if (id === NOVA) { setLinhas(ls => [...ls, { nome: '', unidade: 'por festa', preco: '', qtd: '1' }]); return; }
    const s = catalogo.find(x => x.id === id);
    if (s) setLinhas(ls => [...ls, { nome: s.nome, unidade: s.unidade, preco: String(s.preco).replace('.', ','), qtd: '1' }]);
  };

  const validar = (): string | null => {
    if (itens.length === 0) return 'Adicione pelo menos um serviço.';
    if (itens.some(i => !i.nome)) return 'Dê um nome a cada item.';
    if (itens.some(i => !(i.qtd > 0))) return 'A quantidade de cada item precisa ser maior que zero.';
    if (desc < 0 || desc > sub) return 'O desconto não pode ser maior que a soma dos itens.';
    if (sin < 0 || sin > total) return 'O sinal não pode ser maior que o total.';
    return null;
  };

  const gravar = async (): Promise<boolean> => {
    const erro = validar();
    if (erro) { toast.error(erro); return false; }
    setSalvando(true);
    const { error } = await supabase.rpc('orcamento_salvar', {
      p_negocio: negocio.id, p_itens: itens, p_desconto: desc, p_sinal: sin, p_validade: validade || null, p_obs: obs,
    });
    setSalvando(false);
    if (error) { toast.error(mensagemErroOrcamento(error.message, mensagemErroCrm(error, 'Não foi possível salvar o orçamento.'))); return false; }
    const { data } = await supabase.from('crm_orcamentos').select(INFO_COLUNAS).eq('negocio_id', negocio.id).maybeSingle();
    if (data) setInfo(data as Info);
    return true;
  };

  /** Salva e devolve o link do cliente (ou null se o link está desligado). */
  const linkAtual = async (): Promise<string | null> => {
    const { data } = await supabase.from('crm_orcamentos').select('token, link_ativo').eq('negocio_id', negocio.id).maybeSingle();
    const d = data as { token: string; link_ativo: boolean } | null;
    return d?.link_ativo ? linkOrcamento(window.location.origin, d.token) : null;
  };
  const copiarLink = async () => {
    if (!(await gravar())) return;
    const l = await linkAtual();
    if (!l) { toast.error('O link está desligado. Religue para copiar.'); return; }
    try { await navigator.clipboard.writeText(l); toast.success('Link copiado. Cole no WhatsApp, e-mail ou onde quiser.'); }
    catch { toast.error('Não consegui copiar. Selecione o link e copie.'); }
    onSalvo();
  };
  const alternarLink = async () => {
    if (!info) return;
    const { error } = await supabase.from('crm_orcamentos').update({ link_ativo: !info.link_ativo }).eq('negocio_id', negocio.id);
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível mudar o link.')); return; }
    setInfo({ ...info, link_ativo: !info.link_ativo });
    toast.success(info.link_ativo ? 'Link desligado: o cliente não consegue mais abrir.' : 'Link religado.');
  };

  const dados = { negocio, itens, desconto: desc, sinal: sin, validade: validade || null, observacoes: obs };
  const wa = telefoneWhatsApp(cliente.telefone);

  const salvar = async () => { if (await gravar()) { toast.success('Orçamento salvo.'); onSalvo(); } };
  const enviarWhatsApp = async () => {
    // Abre a aba já no clique (senão o navegador bloqueia) e preenche o endereço depois de salvar.
    const aba = window.open('', '_blank');
    if (!(await gravar())) { aba?.close(); return; }
    const link = await linkAtual();
    const url = linkWhatsApp(textoOrcamentoItens(cliente, empresa, { ...dados, link: link ?? undefined }), cliente.telefone);
    if (aba) aba.location.replace(url); else window.open(url, '_blank');
    await supabase.from('crm_orcamentos').update({ enviado_em: new Date().toISOString() }).eq('negocio_id', negocio.id);
    toast.success('Orçamento salvo. Confira a mensagem no WhatsApp e envie.');
    onSalvo();
  };
  const imprimir = async () => {
    if (!(await gravar())) return;
    window.print();
  };

  return (
    <Modal titulo={`Orçamento de ${cliente.nome}`} onClose={onClose}>
      {!carregado ? <p className="text-gray-500">Carregando…</p> : (
        <div className="space-y-4" data-testid="form-orcamento">
          <p className="text-sm text-gray-600">{negocio.titulo}{negocio.data_evento ? ` · ${formatDateBR(negocio.data_evento)}` : ''}</p>

          <div className="space-y-2">
            {linhas.length === 0 && <p className="rounded-xl bg-gray-50 p-3 text-sm text-gray-600">Escolha abaixo os serviços que entram no orçamento.</p>}
            {linhas.map((l, i) => (
              <div key={i} className="rounded-xl border border-gray-200 bg-gray-50 p-3 space-y-2" data-testid="orc-item">
                <div className="flex items-center gap-2">
                  <input aria-label="Nome do item" className={`${campoClasse} flex-1`} value={l.nome} maxLength={80} onChange={e => atualizar(i, { nome: e.target.value })} />
                  <button type="button" aria-label="Tirar este item" onClick={() => setLinhas(ls => ls.filter((_, j) => j !== i))} className="rounded-lg p-2 text-rose-600 hover:bg-rose-100"><Trash2 className="w-4 h-4" /></button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <label className="text-xs font-semibold text-gray-600">Quantidade
                    <input aria-label="Quantidade" inputMode="decimal" className={`${campoClasse} mt-1`} value={l.qtd} onChange={e => atualizar(i, { qtd: e.target.value })} /></label>
                  <label className="text-xs font-semibold text-gray-600">Preço (R$)
                    <input aria-label="Preço" inputMode="decimal" className={`${campoClasse} mt-1`} value={l.preco} placeholder="0,00" onChange={e => atualizar(i, { preco: e.target.value })} /></label>
                  <label className="text-xs font-semibold text-gray-600">Cobrado
                    <select aria-label="Cobrado" className={`${campoClasse} mt-1`} value={l.unidade} onChange={e => atualizar(i, { unidade: e.target.value })}>
                      {[...new Set([...UNIDADES, l.unidade])].map(u => <option key={u} value={u}>{u}</option>)}</select></label>
                </div>
                <p className="text-right text-sm font-semibold text-gray-800">{formatCurrencyBR(num(l.preco) * num(l.qtd))}</p>
              </div>
            ))}
            <select aria-label="Adicionar serviço" value="" onChange={e => { adicionar(e.target.value); }} className={campoClasse} data-testid="orc-adicionar">
              <option value="">+ Adicionar serviço…</option>
              {catalogo.map(s => <option key={s.id} value={s.id}>{s.nome}{s.preco > 0 ? ` · ${formatCurrencyBR(s.preco)}` : ''}</option>)}
              <option value={NOVA}>Outro item (digitar)</option>
            </select>
            {catalogo.length === 0 && <p className="text-xs text-gray-500">Dica: cadastre seus serviços e preços na aba &quot;Serviços e preços&quot; para não digitar toda vez.</p>}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm font-semibold text-gray-700">Desconto (R$)
              <input id="orc-desconto" inputMode="decimal" className={`${campoClasse} mt-1`} value={desconto} placeholder="0,00" onChange={e => setDesconto(e.target.value)} /></label>
            <label className="text-sm font-semibold text-gray-700">Sinal para reservar (R$)
              <input id="orc-sinal" inputMode="decimal" className={`${campoClasse} mt-1`} value={sinal} placeholder="0,00" onChange={e => setSinal(e.target.value)} /></label>
            <label className="col-span-2 text-sm font-semibold text-gray-700">Orçamento válido até
              <input id="orc-validade" type="date" min={hojeISO()} className={`${campoClasse} mt-1`} value={validade} onChange={e => setValidade(e.target.value)} /></label>
            <label className="col-span-2 text-sm font-semibold text-gray-700">Recado no orçamento (opcional)
              <textarea id="orc-obs" className={`${campoClasse} mt-1 min-h-16`} maxLength={1000} value={obs} onChange={e => setObs(e.target.value)} /></label>
          </div>

          <div className="rounded-xl bg-indigo-50 p-3 text-right" aria-live="polite">
            {desc > 0 && <p className="text-sm text-gray-600">Itens {formatCurrencyBR(sub)} · desconto -{formatCurrencyBR(desc)}</p>}
            <p className="text-lg font-bold text-indigo-900" data-testid="orc-total">Total {formatCurrencyBR(total)}</p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button onClick={salvar} isLoading={salvando} data-testid="orc-salvar">Salvar</Button>
            {wa
              ? <Button variant="success" onClick={enviarWhatsApp} disabled={salvando} data-testid="orc-whatsapp"><MessageCircle className="w-4 h-4" /> Enviar pelo WhatsApp</Button>
              : <p className="self-center text-xs text-gray-500">Cadastre o WhatsApp do cliente para enviar daqui.</p>}
            <Button variant="secondary" onClick={copiarLink} disabled={salvando} data-testid="orc-copiar-link"><Link2 className="w-4 h-4" /> Copiar link para o cliente</Button>
            <Button variant="secondary" onClick={imprimir} disabled={salvando} data-testid="orc-imprimir"><Printer className="w-4 h-4" /> Imprimir ou salvar em PDF</Button>
          </div>
          {info && (
            <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm text-gray-700" data-testid="orc-link-status">
              {info.resposta === 'aceito' && <p className="font-semibold text-emerald-700">O cliente aceitou este orçamento.</p>}
              {info.resposta === 'ajuste' && <p className="font-semibold text-amber-700">O cliente pediu ajuste{info.resposta_recado ? `: "${info.resposta_recado}"` : '.'} Mude o orçamento e salve para enviar a nova versão.</p>}
              {!info.resposta && <p>{info.abertos > 0 ? `O cliente já abriu o link (${info.abertos} ${info.abertos > 1 ? 'vezes' : 'vez'}).` : 'O cliente ainda não abriu o link.'}</p>}
              <button type="button" onClick={alternarLink} className="mt-1 font-semibold text-indigo-700 underline">{info.link_ativo ? 'Desligar o link do cliente' : 'Religar o link do cliente'}</button>
            </div>
          )}
          <p className="text-xs text-gray-500">Ao salvar, o valor e o sinal da festa passam a ser os deste orçamento.</p>
          {typeof document !== 'undefined' && createPortal(<Folha empresa={empresa} cliente={cliente} d={dados} total={total} sub={sub} />, document.body)}
        </div>
      )}
    </Modal>
  );
}

/** Folha que sai na impressão (some na tela). Sem texto jurídico: só o que foi combinado. */
function Folha({ empresa, cliente, d, total, sub }: {
  empresa: string; cliente: Cliente; d: { negocio: Negocio; itens: ItemOrcamento[]; desconto: number; sinal: number; validade: string | null; observacoes: string }; total: number; sub: number;
}) {
  const n = d.negocio;
  return (
    <div id="folha-orcamento" style={{ fontFamily: 'system-ui, sans-serif', color: '#111', padding: '24px', maxWidth: '720px', margin: '0 auto' }}>
      <h1 style={{ fontSize: 26, fontWeight: 800, margin: 0 }}>{empresa}</h1>
      <p style={{ margin: '2px 0 18px', color: '#555' }}>Orçamento para {cliente.nome}</p>
      <h2 style={{ fontSize: 18, margin: '0 0 4px' }}>{n.titulo}</h2>
      <p style={{ margin: 0, color: '#333' }}>
        {[n.data_evento && formatDateBR(n.data_evento) + (n.horario ? ` às ${n.horario.slice(0, 5)}` : ''), n.local].filter(Boolean).join(' · ')}
      </p>
      <table style={{ width: '100%', borderCollapse: 'collapse', margin: '18px 0', fontSize: 14 }}>
        <thead><tr style={{ borderBottom: '2px solid #111', textAlign: 'left' }}><th style={{ padding: '6px 4px' }}>Serviço</th><th style={{ padding: '6px 4px' }}>Qtd.</th><th style={{ padding: '6px 4px', textAlign: 'right' }}>Preço</th><th style={{ padding: '6px 4px', textAlign: 'right' }}>Valor</th></tr></thead>
        <tbody>
          {d.itens.map((i, k) => (
            <tr key={k} style={{ borderBottom: '1px solid #ddd' }}>
              <td style={{ padding: '6px 4px' }}>{i.nome}<br /><span style={{ color: '#666', fontSize: 12 }}>{i.unidade}</span></td>
              <td style={{ padding: '6px 4px' }}>{qtdTexto(i.qtd)}</td>
              <td style={{ padding: '6px 4px', textAlign: 'right' }}>{formatCurrencyBR(i.preco)}</td>
              <td style={{ padding: '6px 4px', textAlign: 'right' }}>{formatCurrencyBR(Math.round(i.preco * i.qtd * 100) / 100)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ textAlign: 'right', fontSize: 15 }}>
        {d.desconto > 0 && <p style={{ margin: '2px 0' }}>Itens {formatCurrencyBR(sub)} · desconto -{formatCurrencyBR(d.desconto)}</p>}
        <p style={{ margin: '4px 0', fontSize: 22, fontWeight: 800 }}>Total {formatCurrencyBR(total)}</p>
        {d.sinal > 0 && <p style={{ margin: '2px 0' }}>Sinal para reservar a data: {formatCurrencyBR(d.sinal)}</p>}
        {n.condicao_pagto && <p style={{ margin: '2px 0' }}>Pagamento: {n.condicao_pagto}</p>}
      </div>
      {d.validade && <p style={{ marginTop: 18, color: '#333' }}>Orçamento válido até {formatDateBR(d.validade)}.</p>}
      {d.observacoes.trim() && <p style={{ marginTop: 10, whiteSpace: 'pre-wrap' }}>{d.observacoes.trim()}</p>}
    </div>
  );
}
