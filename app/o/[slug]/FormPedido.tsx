'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, PartyPopper } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { SEGMENTOS } from '@/lib/crm';
import { hojeISO } from '@/lib/utils';

const campo = 'w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-base text-zinc-900 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-pink-200 focus:border-[#d6006f]';
const rotulo = 'mb-1.5 block text-sm font-semibold text-zinc-800';

const ERROS: Record<string, string> = {
  PEDIDO_INDISPONIVEL: 'Esta página não está recebendo pedidos agora. Chame a empresa pelo WhatsApp.',
  PEDIDO_CONSENTIMENTO: 'Marque que você leu o aviso de privacidade para enviar.',
  PEDIDO_NOME: 'Informe seu nome.',
  PEDIDO_TELEFONE: 'Informe um WhatsApp válido, com DDD.',
  PEDIDO_DATA: 'A data da festa já passou. Escolha uma data a partir de hoje.',
  PEDIDO_CRIANCAS: 'Informe um número de crianças entre 1 e 1000, ou deixe em branco.',
  PEDIDO_LIMITE: 'A empresa recebeu muitos pedidos agora. Tente de novo daqui a pouco.',
};
const erroDoBanco = (msg: string) => Object.entries(ERROS).find(([k]) => msg.includes(k))?.[1] ?? 'Não foi possível enviar agora. Tente de novo em instantes.';

/** Formulário público: o visitante só envia o pedido. Não lê nada do banco além do nome da empresa. */
export function FormPedido({ slug }: { slug: string }) {
  const [empresa, setEmpresa] = useState<string | null | undefined>(undefined); // undefined = carregando, null = não existe
  const [enviado, setEnviado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const [f, setF] = useState({ nome: '', telefone: '', data: '', tipo: '', criancas: '', cidade: '', recado: '', site: '', ok: false });

  useEffect(() => {
    let vivo = true;
    supabase.rpc('pagina_pedido_publica', { p_slug: slug }).then(({ data }) => {
      if (!vivo) return;
      const nome = Array.isArray(data) ? (data[0] as { empresa_nome?: string } | undefined)?.empresa_nome : undefined;
      setEmpresa(nome ?? null);
    });
    return () => { vivo = false; };
  }, [slug]);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    if (!f.ok) { setErro(ERROS.PEDIDO_CONSENTIMENTO); return; }
    setEnviando(true);
    const canal = new URLSearchParams(window.location.search).get('c') === 'qr' ? 'qr' : 'link';
    const criancas = f.criancas.trim() ? Math.round(Number(f.criancas)) : null;
    const { error } = await supabase.rpc('pedido_orcamento_enviar', {
      p_slug: slug, p_nome: f.nome, p_telefone: f.telefone, p_data: f.data || null, p_tipo: f.tipo || null,
      p_criancas: Number.isFinite(criancas) ? criancas : null, p_cidade: f.cidade, p_recado: f.recado,
      p_consentimento: f.ok, p_canal: canal, p_site: f.site,
    });
    setEnviando(false);
    if (error) { setErro(erroDoBanco(error.message ?? '')); return; }
    setEnviado(true);
  };

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900">
      <main className="mx-auto max-w-xl px-4 py-8 safe-top" data-testid="pagina-pedido">
        {empresa === undefined && <p className="py-20 text-center text-zinc-500">Carregando…</p>}

        {empresa === null && (
          <div className="rounded-3xl border border-zinc-200 bg-white p-8 text-center" data-testid="pedido-indisponivel">
            <h1 className="text-2xl font-black">Página indisponível</h1>
            <p className="mt-2 text-zinc-600">Este endereço não existe ou não está recebendo pedidos agora. Confira o link com a empresa.</p>
          </div>
        )}

        {typeof empresa === 'string' && enviado && (
          <div className="rounded-3xl border border-emerald-200 bg-white p-8 text-center" data-testid="pedido-enviado">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" aria-hidden />
            <h1 className="mt-3 text-2xl font-black">Pedido enviado!</h1>
            <p className="mt-2 text-zinc-600">A {empresa} recebeu seu pedido e vai te chamar no WhatsApp que você informou.</p>
          </div>
        )}

        {typeof empresa === 'string' && !enviado && (
          <>
            <header className="mb-6 text-center">
              <PartyPopper className="mx-auto h-9 w-9 text-[#d6006f]" aria-hidden />
              <p className="mt-2 text-sm font-semibold text-zinc-500">{empresa}</p>
              <h1 className="mt-1 text-3xl font-black tracking-tight">Peça seu orçamento</h1>
              <p className="mt-2 text-zinc-600">Conte um pouco da festa. Leva um minuto e a resposta vem pelo WhatsApp.</p>
            </header>
            <form onSubmit={enviar} className="space-y-4 rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm" noValidate>
              <div>
                <label htmlFor="ped-nome" className={rotulo}>Seu nome</label>
                <input id="ped-nome" className={campo} value={f.nome} onChange={e => setF({ ...f, nome: e.target.value })} maxLength={120} autoComplete="name" required />
              </div>
              <div>
                <label htmlFor="ped-tel" className={rotulo}>Seu WhatsApp (com DDD)</label>
                <input id="ped-tel" className={campo} type="tel" inputMode="tel" placeholder="(11) 90000-0000" value={f.telefone} onChange={e => setF({ ...f, telefone: e.target.value })} maxLength={30} autoComplete="tel" required />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="ped-data" className={rotulo}>Data da festa (se já souber)</label>
                  <input id="ped-data" className={campo} type="date" min={hojeISO()} value={f.data} onChange={e => setF({ ...f, data: e.target.value })} />
                </div>
                <div>
                  <label htmlFor="ped-tipo" className={rotulo}>Tipo de festa</label>
                  <select id="ped-tipo" className={campo} value={f.tipo} onChange={e => setF({ ...f, tipo: e.target.value })}>
                    <option value="">Escolha…</option>
                    {SEGMENTOS.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="ped-criancas" className={rotulo}>Quantas crianças (aprox.)</label>
                  <input id="ped-criancas" className={campo} inputMode="numeric" value={f.criancas} onChange={e => setF({ ...f, criancas: e.target.value.replace(/\D/g, '').slice(0, 4) })} />
                </div>
                <div>
                  <label htmlFor="ped-cidade" className={rotulo}>Cidade ou bairro</label>
                  <input id="ped-cidade" className={campo} value={f.cidade} onChange={e => setF({ ...f, cidade: e.target.value })} maxLength={80} />
                </div>
              </div>
              <div>
                <label htmlFor="ped-recado" className={rotulo}>Quer contar mais alguma coisa? (opcional)</label>
                <textarea id="ped-recado" className={`${campo} min-h-24`} value={f.recado} onChange={e => setF({ ...f, recado: e.target.value })} maxLength={500} />
              </div>
              {/* Campo-isca: invisível para pessoas, robôs costumam preencher. */}
              <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                <label htmlFor="ped-site">Não preencha este campo</label>
                <input id="ped-site" tabIndex={-1} autoComplete="off" value={f.site} onChange={e => setF({ ...f, site: e.target.value })} />
              </div>
              <label className="flex items-start gap-3 text-sm text-zinc-700">
                <input id="ped-ok" type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={f.ok} onChange={e => setF({ ...f, ok: e.target.checked })} />
                <span>
                  Concordo em enviar meus dados à {empresa} para receber o orçamento. Eles serão usados só para isso.
                  Leia o <Link href="/privacidade" target="_blank" className="font-semibold underline">aviso de privacidade</Link>.
                </span>
              </label>
              {erro && <p role="alert" data-testid="pedido-erro" className="rounded-xl bg-rose-50 p-3 text-sm font-medium text-rose-800">{erro}</p>}
              <button type="submit" disabled={enviando} data-testid="pedido-enviar"
                className="w-full rounded-2xl bg-[#d6006f] px-6 py-4 text-lg font-bold text-white shadow-md hover:bg-[#b80060] disabled:opacity-60">
                {enviando ? 'Enviando…' : 'Pedir orçamento'}
              </button>
            </form>
          </>
        )}
        <p className="mt-6 text-center text-xs text-zinc-400">Página criada com a Margenta<span className="text-[#ff3d9a]">.</span></p>
      </main>
    </div>
  );
}
