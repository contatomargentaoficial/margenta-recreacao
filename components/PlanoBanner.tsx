'use client';

import { useEffect, useState } from 'react';
import { CreditCard, CheckCircle, AlertTriangle, Loader2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { formatDateBR } from '@/lib/utils';

export type StatusPlano = 'teste' | 'pendente' | 'ativa' | 'atrasada' | 'cancelada';

export interface Assinatura {
  status: StatusPlano;
  valor: number;
  eventos_criados: number;
  link_pagamento: string | null;
  proximo_vencimento: string | null;
}

/** Lê a assinatura da empresa logada (RLS só deixa ver a própria). */
export function useAssinatura(userId: string) {
  const [assinatura, setAssinatura] = useState<Assinatura | null>(null);
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    let ativo = true;
    supabase
      .from('assinaturas')
      .select('status, valor, eventos_criados, link_pagamento, proximo_vencimento')
      .eq('empresa_id', userId)
      .maybeSingle()
      .then(({ data }) => {
        // Sem linha = migração ainda não aplicada ou conta nova: trata como teste.
        if (ativo) setAssinatura((data as Assinatura) ?? { status: 'teste', valor: 150, eventos_criados: 0, link_pagamento: null, proximo_vencimento: null });
      });
    return () => { ativo = false; };
  }, [userId, versao]);
  return { assinatura, recarregar: () => setVersao(v => v + 1) };
}

/** true quando a empresa pode criar mais um evento. Espelha a regra do banco. */
export function podeCriarEvento(a: Assinatura | null) {
  if (!a) return true;
  if (a.status === 'ativa') return true;
  if (a.status === 'atrasada') return false;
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

export function PlanoBanner({ assinatura, abrirAssinatura }: { assinatura: Assinatura | null; abrirAssinatura: () => void }) {
  if (!assinatura) return null;
  const { status, valor, proximo_vencimento, link_pagamento } = assinatura;

  if (status === 'ativa') {
    return (
      <div className="mb-6 flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-800">
        <CheckCircle className="w-5 h-5 shrink-0" />
        <span>Plano ativo ({real(valor)}/mês){proximo_vencimento ? `. Próximo vencimento: ${formatDateBR(proximo_vencimento)}` : ''}.</span>
      </div>
    );
  }

  const atrasada = status === 'atrasada';
  const pendente = status === 'pendente';
  const texto = atrasada
    ? 'Sua mensalidade está em atraso. Novos eventos estão bloqueados até o pagamento.'
    : pendente
      ? 'Aguardando o pagamento da primeira mensalidade. Assim que cair, seu plano é liberado.'
      : assinatura.eventos_criados >= 1
        ? `Você já usou o evento grátis do teste. Assine por ${real(valor)}/mês para criar eventos ilimitados.`
        : `Teste grátis: você pode criar 1 evento. Depois, o plano custa ${real(valor)}/mês.`;

  return (
    <div className={`mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border p-4 text-sm ${atrasada ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
      <span className="flex items-center gap-2">
        {atrasada ? <AlertTriangle className="w-5 h-5 shrink-0" /> : <CreditCard className="w-5 h-5 shrink-0" />} {texto}
      </span>
      {(pendente || atrasada) && link_pagamento ? (
        <a href={link_pagamento} target="_blank" rel="noopener noreferrer"
          className="shrink-0 inline-flex items-center justify-center rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700">
          Pagar agora
        </a>
      ) : (
        <Button size="sm" onClick={abrirAssinatura} className="shrink-0">Assinar plano</Button>
      )}
    </div>
  );
}

export function ModalAssinatura({ valor, onClose }: { valor: number; onClose: () => void }) {
  const [cpfCnpj, setCpfCnpj] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  const assinar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/assinatura', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` },
        body: JSON.stringify({ cpfCnpj }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.erro || 'Não foi possível iniciar a assinatura.');
      if (body.link) window.location.href = body.link;
      else throw new Error('Assinatura criada, mas a fatura ainda não ficou pronta. Atualize a página em instantes.');
    } catch (err) {
      setErro(err instanceof Error ? err.message : String(err));
      setEnviando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="titulo-assinatura">
      <form onSubmit={assinar} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <h2 id="titulo-assinatura" className="text-lg font-bold text-gray-900">Assinar o plano Margenta</h2>
            <p className="text-sm text-gray-600">{real(valor)} por mês. Eventos ilimitados. Pague com PIX, boleto ou cartão.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar"><X className="w-5 h-5 text-gray-500" /></button>
        </div>
        <Input id="cpfCnpj" label="CPF ou CNPJ de quem paga" inputMode="numeric" required value={cpfCnpj}
          onChange={e => setCpfCnpj(e.target.value)} placeholder="000.000.000-00" error={erro || undefined} />
        <p className="mt-2 text-xs text-gray-500">Usado apenas para emitir a cobrança. Você será levado à página segura de pagamento.</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
          <Button type="submit" disabled={enviando}>
            {enviando ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Ir para o pagamento'}
          </Button>
        </div>
      </form>
    </div>
  );
}
