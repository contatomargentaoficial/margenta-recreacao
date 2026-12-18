'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CreditCard, CheckCircle, AlertTriangle, Loader2, X, Copy, Clock } from 'lucide-react';
import QRCode from 'qrcode';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { formatDateBR } from '@/lib/utils';
import { VALOR_CARTAO } from '@/lib/planos';
import { PIX_CHAVE, PIX_NOME, PIX_CIDADE, pixCopiaECola } from '@/lib/pix';
import { Sobreposicao } from '@/components/ui/Sobreposicao';

export type StatusPlano = 'teste' | 'ativa' | 'atrasada' | 'cancelada';

export interface Assinatura {
  status: StatusPlano;
  valor: number;
  eventos_criados: number;
  proximo_vencimento: string | null;
  pagamento_informado_em: string | null;
  provedor?: string;
  cancelada_em?: string | null;
}

/** Lê a assinatura da empresa logada (RLS só deixa ver a própria). */
export function useAssinatura(userId: string) {
  const [assinatura, setAssinatura] = useState<Assinatura | null>(null);
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    let ativo = true;
    supabase
      .from('assinaturas')
      .select('status, valor, eventos_criados, proximo_vencimento, pagamento_informado_em, provedor, cancelada_em')
      .eq('empresa_id', userId)
      .maybeSingle()
      .then(({ data, error }) => {
        // Erro de leitura NÃO pode virar "teste grátis" (mostrava plano errado para quem paga):
        // sem resposta, não mostra banner nem trava criação; o banco continua aplicando o limite.
        if (error) { console.error('assinatura', error); return; }
        // Sem linha = conta nova: trata como teste.
        if (ativo) setAssinatura((data as Assinatura) ?? { status: 'teste', valor: 150, eventos_criados: 0, proximo_vencimento: null, pagamento_informado_em: null });
      });
    return () => { ativo = false; };
  }, [userId, versao]);
  return { assinatura, recarregar: () => setVersao(v => v + 1) };
}

const hojeBR = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

/** Status real: 'ativa' com vencimento no passado já conta como 'atrasada' (o banco faz o mesmo). */
export function statusEfetivo(a: Assinatura): StatusPlano {
  if (a.status === 'ativa' && a.proximo_vencimento && a.proximo_vencimento < hojeBR()) return a.cancelada_em ? 'cancelada' : 'atrasada';
  return a.status;
}

/** Fora da aba Assinatura, a faixa só aparece quando há algo a fazer: teste, atraso, cancelada ou vencendo em até 7 dias. */
export function precisaAviso(a: Assinatura | null) {
  if (!a) return false;
  if (statusEfetivo(a) !== 'ativa' || a.cancelada_em) return true;
  if (!a.proximo_vencimento) return false;
  const limite = new Date(hojeBR() + 'T12:00:00'); limite.setDate(limite.getDate() + 7);
  return a.proximo_vencimento <= limite.toLocaleDateString('en-CA');
}

/** true quando a empresa pode criar mais um evento. Espelha a regra do banco. */
export function podeCriarEvento(a: Assinatura | null) {
  if (!a) return true;
  const status = statusEfetivo(a);
  if (status === 'ativa') return true;
  if (status === 'atrasada') return false;
  return a.eventos_criados < 1;
}

/** Traduz o erro do gatilho de limite do plano para uma frase. */
export function mensagemLimitePlano(err: unknown): string | null {
  const msg = typeof err === 'object' && err && 'message' in err ? String((err as { message: unknown }).message) : String(err);
  if (msg.includes('PLANO_LIMITE_TESTE')) return 'O teste grátis permite criar 1 evento. Assine o plano para criar quantos quiser.';
  if (msg.includes('PLANO_ATRASADO')) return 'Sua mensalidade está em atraso. Regularize o pagamento para criar novos eventos.';
  return null;
}

const real = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function PlanoBanner({ assinatura, abrirPagamento, abrirCancelamento, linkAssinatura }: { assinatura: Assinatura | null; abrirPagamento: () => void; abrirCancelamento?: () => void; linkAssinatura?: string }) {
  if (!assinatura) return null;
  const status = statusEfetivo(assinatura);
  const { valor, proximo_vencimento, pagamento_informado_em } = assinatura;

  if (status === 'ativa' && assinatura.cancelada_em) {
    return (
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-900">
        <span className="flex items-center gap-2">
          <Clock className="w-5 h-5 shrink-0" />
          Assinatura cancelada. Você não será mais cobrado e continua com acesso{proximo_vencimento ? ` até ${formatDateBR(proximo_vencimento)}` : ''}.
        </span>
        <Button size="sm" variant="outline" onClick={abrirPagamento} className="shrink-0">Assinar novamente</Button>
      </div>
    );
  }

  if (status === 'ativa') {
    const cartao = assinatura.provedor === 'asaas';
    return (
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-800">
        <span className="flex items-center gap-2">
          <CheckCircle className="w-5 h-5 shrink-0" />
          {cartao
            ? `Plano ativo (${real(VALOR_CARTAO)}/mês no cartão). Renova automaticamente todo mês${proximo_vencimento ? `; pago até ${formatDateBR(proximo_vencimento)}` : ''}. Você pode cancelar quando quiser.`
            : `Plano ativo (${real(valor)}/mês)${proximo_vencimento ? `, pago até ${formatDateBR(proximo_vencimento)}` : ''}.`}
        </span>
        {cartao
          ? abrirCancelamento
            ? <Button size="sm" variant="outline" onClick={abrirCancelamento} className="shrink-0">Cancelar assinatura</Button>
            : linkAssinatura && <Link href={linkAssinatura} className="shrink-0 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-50">Ver assinatura</Link>
          : <Button size="sm" variant="outline" onClick={abrirPagamento} className="shrink-0">Pagar próximo mês</Button>}
      </div>
    );
  }

  const atrasada = status === 'atrasada';
  const cancelada = status === 'cancelada' && !!assinatura.cancelada_em;
  const texto = cancelada
    ? 'Sua assinatura foi cancelada e não há novas cobranças. Para voltar a criar eventos, assine novamente.'
    : pagamento_informado_em
    ? 'Recebemos seu aviso de pagamento. Assim que o PIX for conferido, seu plano é liberado.'
    : atrasada
      ? 'Sua mensalidade está em atraso. Novos eventos estão bloqueados até o pagamento.'
      : assinatura.eventos_criados >= 1
        ? `Você já usou o evento grátis do teste. Assine por ${real(valor)}/mês para criar eventos ilimitados.`
        : `Teste grátis: você pode criar 1 evento. Depois, o plano custa ${real(valor)}/mês.`;

  return (
    <div className={`mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border p-4 text-sm ${atrasada && !pagamento_informado_em ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
      <span className="flex items-center gap-2">
        {pagamento_informado_em ? <Clock className="w-5 h-5 shrink-0" /> : atrasada ? <AlertTriangle className="w-5 h-5 shrink-0" /> : <CreditCard className="w-5 h-5 shrink-0" />} {texto}
      </span>
      {!pagamento_informado_em && (
        <Button size="sm" onClick={abrirPagamento} className="shrink-0">{atrasada ? 'Pagar agora' : cancelada ? 'Assinar novamente' : 'Assinar plano'}</Button>
      )}
    </div>
  );
}

/** Janela de pagamento por PIX direto: QR code, copia e cola e botão "Já paguei". */
export function ModalPagamentoPix({ empresaId, valor, onClose, onInformado }: {
  empresaId: string; valor: number; onClose: () => void; onInformado: () => void;
}) {
  const [qr, setQr] = useState('');
  const [copiado, setCopiado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const [abrindoCartao, setAbrindoCartao] = useState(false);
  const codigo = PIX_CHAVE
    ? pixCopiaECola({ chave: PIX_CHAVE, nome: PIX_NOME, cidade: PIX_CIDADE, valor, txid: 'MARG' + empresaId.replace(/-/g, '').slice(0, 12) })
    : '';

  useEffect(() => {
    if (codigo) QRCode.toDataURL(codigo, { margin: 1, width: 240 }).then(setQr).catch(() => setQr(''));
  }, [codigo]);

  const copiar = async () => {
    await navigator.clipboard.writeText(codigo);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2500);
  };

  const pagarComCartao = async () => {
    setErro('');
    setAbrindoCartao(true);
    try {
      const { data: sessao } = await supabase.auth.getSession();
      const resp = await fetch('/api/asaas/assinar', {
        method: 'POST',
        headers: { Authorization: `Bearer ${sessao.session?.access_token ?? ''}` },
      });
      const corpo = await resp.json().catch(() => ({}));
      if (resp.ok && corpo.url) { window.location.href = corpo.url; return; }
      setErro(corpo.erro === 'cadastro_incompleto'
        ? 'Complete o cadastro da empresa (CPF ou CNPJ e endereço) em Configuração, aba Cadastro da empresa, para pagar no cartão.'
        : corpo.erro === 'cartao_nao_configurado'
          ? 'O pagamento por cartão ainda não está disponível. Use o PIX.'
          : `Não foi possível abrir o pagamento no cartão (código: ${corpo.erro ?? resp.status}). Tente novamente ou use o PIX.`);
    } finally {
      setAbrindoCartao(false);
    }
  };

  const jaPaguei = async () => {
    setErro('');
    setEnviando(true);
    const { error } = await supabase.rpc('informar_pagamento');
    setEnviando(false);
    if (error) { setErro('Não foi possível enviar o aviso. Tente novamente.'); return; }
    onInformado();
    onClose();
  };

  return (
    <Sobreposicao onClose={onClose} className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="titulo-pix">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <h2 id="titulo-pix" className="text-lg font-bold text-gray-900">Pagar o plano Margenta</h2>
            <p className="text-sm text-gray-600">Eventos ilimitados. Pague no cartão ou por PIX.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg p-1 hover:bg-indigo-50"><X className="w-5 h-5 text-indigo-600" /></button>
        </div>

        <div className="mb-5 rounded-xl border border-indigo-200 bg-indigo-50 p-4">
          <p className="text-sm font-semibold text-indigo-900">Cartão de crédito: {real(VALOR_CARTAO)}/mês</p>
          <p className="mb-3 text-xs text-indigo-800">Renova automaticamente todo mês até você cancelar. Para cancelar, é só clicar em &quot;Cancelar assinatura&quot; aqui no painel, a qualquer momento, e o acesso continua até o fim do período já pago. Você digita o cartão na página segura do Asaas, e a liberação é automática.</p>
          <Button type="button" onClick={pagarComCartao} disabled={abrindoCartao}>
            {abrindoCartao ? <Loader2 className="w-4 h-4 animate-spin" /> : <><CreditCard className="w-4 h-4 mr-1" />Pagar com cartão</>}
          </Button>
        </div>
        <p className="mb-2 text-sm font-semibold text-gray-900">Ou por PIX: {real(valor)}/mês</p>

        {!codigo ? (
          <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">O pagamento por PIX ainda não foi configurado. Fale com a Margenta.</p>
        ) : (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {qr && <img src={qr} alt="QR code do PIX" width={240} height={240} className="mx-auto mb-4" />}
            <p className="mb-1 text-xs font-semibold text-gray-700">PIX copia e cola</p>
            <div className="flex gap-2">
              <input readOnly value={codigo} aria-label="Código PIX copia e cola"
                className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-700" />
              <Button type="button" variant="outline" size="sm" onClick={copiar}>
                <Copy className="w-4 h-4 mr-1" />{copiado ? 'Copiado' : 'Copiar'}
              </Button>
            </div>
            <p className="mt-3 text-xs text-gray-500">Chave PIX: {PIX_CHAVE} ({PIX_NOME}). Depois de pagar, toque em &quot;Já paguei&quot;. A liberação é feita após a conferência do PIX.</p>
            {erro && <p className="mt-2 text-sm text-rose-600" role="alert">{erro}</p>}
          </>
        )}

        <div className="mt-6 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Fechar</Button>
          {codigo && (
            <Button type="button" onClick={jaPaguei} disabled={enviando}>
              {enviando ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Já paguei'}
            </Button>
          )}
        </div>
      </div>
    </Sobreposicao>
  );
}

/** Confirmação de cancelamento da assinatura no cartão. */
export function ModalCancelarAssinatura({ acessoAte, onClose, onCancelada }: {
  acessoAte: string | null; onClose: () => void; onCancelada: () => void;
}) {
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  const cancelar = async () => {
    setErro('');
    setEnviando(true);
    try {
      const { data: sessao } = await supabase.auth.getSession();
      const resp = await fetch('/api/asaas/cancelar', {
        method: 'POST',
        headers: { Authorization: `Bearer ${sessao.session?.access_token ?? ''}` },
      });
      const corpo = await resp.json().catch(() => ({}));
      if (resp.ok) { onCancelada(); onClose(); return; }
      setErro(`Não foi possível cancelar agora (código: ${corpo.erro ?? resp.status}). Tente novamente em alguns minutos.`);
    } catch {
      setErro('Sem conexão. Tente novamente.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Sobreposicao onClose={onClose} className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="titulo-cancelar">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <h2 id="titulo-cancelar" className="mb-2 text-lg font-bold text-gray-900">Cancelar assinatura?</h2>
        <ul className="mb-4 list-disc space-y-1 pl-5 text-sm text-gray-700">
          <li>Não haverá novas cobranças no seu cartão.</li>
          <li>Você continua com todos os recursos{acessoAte ? ` até ${formatDateBR(acessoAte)}` : ' até o fim do período já pago'}.</li>
          <li>Depois disso, não será possível criar novos eventos. Seus dados ficam guardados.</li>
          <li>Você pode assinar de novo quando quiser.</li>
        </ul>
        {erro && <p className="mb-3 text-sm text-rose-600" role="alert">{erro}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Manter assinatura</Button>
          <Button type="button" onClick={cancelar} disabled={enviando}>
            {enviando ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Cancelar assinatura'}
          </Button>
        </div>
      </div>
    </Sobreposicao>
  );
}
