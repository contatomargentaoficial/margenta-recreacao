'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Copy, Printer } from 'lucide-react';
import { pixCopiaECola } from '@/lib/pix';
import { contatosDa, corDoTexto, corValida, urlLogo, type Marca } from '@/lib/marca';
import { supabase } from '@/lib/supabase';
import { formatCurrencyBR, formatDateBR } from '@/lib/utils';
import { avisarRespostaOrcamento } from '@/lib/push';
import { TEXTO_SEM_PIX, mensagemErroResposta, qtdTexto, type ItemOrcamento } from '@/lib/orcamento';

interface Publico {
  empresa: string; titulo: string; data_evento: string | null; horario: string | null; local: string | null;
  itens: ItemOrcamento[]; desconto: number; total: number; sinal: number; condicao_pagto: string | null;
  validade: string | null; observacoes: string | null; resposta: 'aceito' | 'ajuste' | null; vencido: boolean;
  pix?: PixSinal | null;
  marca?: Marca | null;
}
interface PixSinal { chave: string; nome: string; cidade: string; valor: number; txid: string }

const campo = 'w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-base text-zinc-900 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-pink-200 focus:border-[#d6006f]';

/** O visitante só lê este orçamento (pelo código do link) e responde. Nenhum outro dado é acessível. */
export function VerOrcamento({ token }: { token: string }) {
  const [o, setO] = useState<Publico | null | undefined>(undefined); // undefined = carregando, null = indisponível
  const [resposta, setResposta] = useState<'aceito' | 'ajuste' | null>(null);
  const [ajustando, setAjustando] = useState(false);
  const [recado, setRecado] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const [pix, setPix] = useState<PixSinal | null>(null);

  useEffect(() => {
    let vivo = true;
    supabase.rpc('orcamento_publico', { p_token: token }).then(({ data }) => {
      if (!vivo) return;
      const d = (data as Publico | null) ?? null;
      setO(d);
      if (d?.resposta) setResposta(d.resposta);
      if (d?.pix) setPix(d.pix);
    });
    return () => { vivo = false; };
  }, [token]);

  const responder = async (r: 'aceito' | 'ajuste') => {
    setErro(''); setEnviando(true);
    const { data, error } = await supabase.rpc('orcamento_responder', { p_token: token, p_resposta: r, p_recado: r === 'ajuste' ? recado : '' });
    setEnviando(false);
    if (error) { setErro(mensagemErroResposta(error.message)); return; }
    setResposta(r); setAjustando(false);
    const novo = (data as { pix?: PixSinal | null } | null)?.pix;
    if (novo) setPix(novo);
    void avisarRespostaOrcamento(token);
  };

  const cor = corValida(o?.marca?.cor);
  const logo = urlLogo(o?.marca?.logo_path);
  const contatos = contatosDa(o?.marca);
  const nome = o?.marca?.nome?.trim() || o?.empresa || '';
  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900">
      <main className="mx-auto max-w-xl px-4 py-8 safe-top" data-testid="pagina-orcamento">
        {o === undefined && <p className="py-20 text-center text-zinc-500">Carregando…</p>}
        {o === null && (
          <div className="rounded-3xl border border-zinc-200 bg-white p-8 text-center" data-testid="orcamento-indisponivel">
            <h1 className="text-2xl font-black">Orçamento indisponível</h1>
            <p className="mt-2 text-zinc-600">Este link não existe ou foi desligado. Confira com a empresa.</p>
          </div>
        )}
        {o && (
          <div className="space-y-4">
            <header className="overflow-hidden rounded-3xl shadow-sm" data-testid="orcamento-cabecalho" style={{ background: cor, color: corDoTexto(cor) }}>
              <div className="flex items-center gap-4 px-5 py-4">
                {logo
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={logo} alt={`Logo ${nome}`} className="h-14 max-w-[8rem] rounded-lg bg-white/90 object-contain p-1" data-testid="orcamento-logo" />
                  : null}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xl font-black leading-tight">{nome}</p>
                  <p className="text-xs opacity-90">Orçamento para a sua festa</p>
                </div>
              </div>
            </header>
            <section className="rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-bold">{o.titulo}</h2>
              <p className="mt-1 text-sm text-zinc-600">
                {[o.data_evento && formatDateBR(o.data_evento) + (o.horario ? ` às ${o.horario.slice(0, 5)}` : ''), o.local].filter(Boolean).join(' · ')}
              </p>
              <ul className="mt-4 divide-y divide-zinc-100">
                {o.itens.map((i, k) => (
                  <li key={k} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                    <span><span className="font-semibold">{i.nome}</span><br /><span className="text-zinc-500">{qtdTexto(i.qtd)} × {formatCurrencyBR(i.preco)} · {i.unidade}</span></span>
                    <span className="font-semibold">{formatCurrencyBR(Math.round(i.preco * i.qtd * 100) / 100)}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 space-y-1 border-t border-zinc-200 pt-3 text-right">
                {o.desconto > 0 && <p className="text-sm text-zinc-600">Desconto -{formatCurrencyBR(o.desconto)}</p>}
                <p className="text-2xl font-black" style={{ color: cor }} data-testid="orcamento-total">Total {formatCurrencyBR(o.total)}</p>
                {o.sinal > 0 && <p className="text-sm text-zinc-700">Sinal para reservar a data: {formatCurrencyBR(o.sinal)}</p>}
                {o.condicao_pagto && <p className="text-sm text-zinc-700">Pagamento: {o.condicao_pagto}</p>}
              </div>
              {o.validade && <p className={`mt-3 text-sm ${o.vencido ? 'font-semibold text-rose-700' : 'text-zinc-600'}`}>{o.vencido ? 'Este orçamento venceu em' : 'Válido até'} {formatDateBR(o.validade)}.</p>}
              {o.observacoes && <p className="mt-3 whitespace-pre-wrap text-sm text-zinc-700">{o.observacoes}</p>}
            </section>

            {resposta === 'aceito' && (
              <div className="rounded-3xl border border-emerald-200 bg-white p-6 text-center" data-testid="orcamento-aceito">
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" aria-hidden />
                <h2 className="mt-2 text-xl font-black">Você aceitou este orçamento</h2>
                <p className="mt-1 text-zinc-600">A {nome} foi avisada e vai falar com você para combinar o sinal e reservar a data.</p>
                {pix ? <BlocoPix pix={pix} /> : o.sinal > 0 && (
                  <p className="mt-4 rounded-2xl bg-zinc-50 p-4 text-sm font-semibold text-zinc-800" data-testid="orcamento-sem-pix">{TEXTO_SEM_PIX} Sinal combinado: {formatCurrencyBR(o.sinal)}.</p>
                )}
              </div>
            )}
            {resposta === 'ajuste' && !ajustando && (
              <div className="rounded-3xl border border-amber-200 bg-white p-6 text-center" data-testid="orcamento-ajuste-enviado">
                <h2 className="text-xl font-black">Pedido de ajuste enviado</h2>
                <p className="mt-1 text-zinc-600">A {nome} recebeu seu recado e vai te chamar com um novo orçamento.</p>
              </div>
            )}
            {resposta !== 'aceito' && !o.vencido && (
              <div className="space-y-3">
                {erro && <p role="alert" data-testid="orcamento-erro" className="rounded-xl bg-rose-50 p-3 text-sm font-medium text-rose-800">{erro}</p>}
                {ajustando ? (
                  <div className="space-y-3 rounded-3xl border border-zinc-200 bg-white p-5">
                    <label htmlFor="orc-recado" className="block text-sm font-semibold">O que você gostaria de ajustar?</label>
                    <textarea id="orc-recado" className={`${campo} min-h-24`} maxLength={500} value={recado} onChange={e => setRecado(e.target.value)} />
                    <div className="flex gap-2">
                      <button onClick={() => responder('ajuste')} disabled={enviando} data-testid="orcamento-enviar-ajuste"
                        className="flex-1 rounded-2xl bg-[#d6006f] px-4 py-3 font-bold text-white disabled:opacity-60">{enviando ? 'Enviando…' : 'Enviar pedido'}</button>
                      <button onClick={() => setAjustando(false)} className="rounded-2xl border border-zinc-300 px-4 py-3 font-semibold">Voltar</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <button onClick={() => responder('aceito')} disabled={enviando} data-testid="orcamento-aceitar"
                      className="w-full rounded-2xl bg-emerald-600 px-6 py-4 text-lg font-bold text-white shadow-md hover:bg-emerald-700 disabled:opacity-60">Aceito este orçamento</button>
                    <button onClick={() => setAjustando(true)} data-testid="orcamento-ajustar"
                      className="w-full rounded-2xl border border-zinc-300 bg-white px-6 py-3 font-semibold">Quero ajustar</button>
                  </>
                )}
                <p className="text-center text-xs text-zinc-500">Aceitar avisa a empresa que você concorda com este orçamento. Não é um contrato.</p>
              </div>
            )}
            {o.marca && (contatos.length > 0 || o.marca.rodape || o.marca.endereco || o.marca.documento) && (
              <footer className="rounded-3xl border border-zinc-200 bg-white p-4 text-center text-sm text-zinc-600" data-testid="orcamento-rodape">
                {o.marca.rodape && <p className="mb-1 whitespace-pre-wrap font-semibold text-zinc-900">{o.marca.rodape}</p>}
                {[nome, o.marca.documento, o.marca.endereco].filter(Boolean).join(' · ') && <p>{[nome, o.marca.documento, o.marca.endereco].filter(Boolean).join(' · ')}</p>}
                {contatos.length > 0 && <p>{contatos.join(' · ')}</p>}
              </footer>
            )}
            <button onClick={() => window.print()} className="mx-auto flex items-center gap-1 text-sm font-semibold text-zinc-600 underline print:hidden"><Printer className="h-4 w-4" aria-hidden /> Imprimir ou salvar em PDF</button>
          </div>
        )}
      </main>
    </div>
  );
}

/** Pix do sinal: o cliente paga direto para a conta da empresa. */
function BlocoPix({ pix }: { pix: PixSinal }) {
  const [copiado, setCopiado] = useState(false);
  const codigo = pixCopiaECola({ chave: pix.chave, nome: pix.nome, cidade: pix.cidade, valor: pix.valor, txid: pix.txid });
  const copiar = async () => {
    try { await navigator.clipboard.writeText(codigo); setCopiado(true); } catch { setCopiado(false); }
  };
  return (
    <div className="mt-4 rounded-2xl bg-zinc-50 p-4 text-left" data-testid="orcamento-pix">
      <p className="text-sm font-semibold">Para reservar a data, pague o sinal de {formatCurrencyBR(pix.valor)} por Pix:</p>
      <textarea readOnly aria-label="Pix copia e cola" className="mt-2 h-24 w-full rounded-xl border border-zinc-300 bg-white p-2 font-mono text-xs" value={codigo} />
      <button onClick={copiar} data-testid="orcamento-pix-copiar" className="mt-2 flex w-full items-center justify-center gap-1 rounded-xl bg-emerald-600 px-4 py-3 font-bold text-white hover:bg-emerald-700"><Copy className="h-4 w-4" aria-hidden /> {copiado ? 'Pix copiado!' : 'Copiar Pix'}</button>
      <p className="mt-2 text-xs text-zinc-500">Recebedor: {pix.nome}. Depois de pagar, avise a empresa pelo WhatsApp.</p>
    </div>
  );
}
