'use client';

import { useState, type ReactNode } from 'react';
import { Mail, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { HistoricoPagamentos } from '@/components/HistoricoPagamentos';
import {
  PlanoBanner, ModalPagamentoPix, ModalCancelarAssinatura, useAssinatura, statusEfetivo,
} from '@/components/PlanoBanner';

/** Contato de ajuda da Margenta (dado pelo Leandro como suporte). */
export const SUPORTE_EMAIL = 'contatomargentaoficial@gmail.com';
export const SUPORTE_WHATSAPP_TEXTO = '(11) 99221-3816';
export const SUPORTE_WHATSAPP_LINK = 'https://wa.me/5511992213816';

/** Aba "Assinatura": plano e vencimento, pagar, cancelar, histórico de pagamentos e contato de ajuda. */
export function AssinaturaTab({ empresaId, cadastro }: { empresaId: string; cadastro?: ReactNode }) {
  const { assinatura, recarregar } = useAssinatura(empresaId);
  const [pagando, setPagando] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [atualizar, setAtualizar] = useState(0);

  return (
    <div className="space-y-6" data-testid="aba-assinatura">
      {cadastro && <section aria-label="Cadastro da empresa">{cadastro}</section>}

      <section aria-label="Meu plano">
        <h2 className="mb-3 text-lg font-bold text-gray-900">Meu plano</h2>
        {!assinatura && <p className="text-sm text-gray-500">Carregando...</p>}
        <PlanoBanner assinatura={assinatura} abrirPagamento={() => setPagando(true)} abrirCancelamento={() => setCancelando(true)} />
        {assinatura && statusEfetivo(assinatura) === 'ativa' && (
          <Button variant="outline" size="sm" onClick={() => setPagando(true)}>Pagar próximo mês (Pix ou cartão)</Button>
        )}
      </section>

      <section aria-label="Meus pagamentos">
        <h2 className="mb-3 text-lg font-bold text-gray-900">Meus pagamentos</h2>
        <div className="rounded-xl border border-gray-200 bg-white p-4"><HistoricoPagamentos atualizar={atualizar} /></div>
      </section>

      <section aria-label="Ajuda" className="rounded-xl border border-gray-200 bg-white p-4">
        <h2 className="mb-1 text-lg font-bold text-gray-900">Precisa de ajuda com a assinatura?</h2>
        <p className="mb-3 text-sm text-gray-600">Para dúvidas sobre cobrança, comprovante ou cancelamento, fale com a gente.</p>
        <div className="flex flex-col gap-2 text-sm sm:flex-row sm:gap-6">
          <a href={`mailto:${SUPORTE_EMAIL}`} className="inline-flex items-center gap-2 font-semibold text-indigo-700 hover:underline">
            <Mail className="h-4 w-4" aria-hidden />{SUPORTE_EMAIL}
          </a>
          <a href={SUPORTE_WHATSAPP_LINK} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 font-semibold text-indigo-700 hover:underline">
            <MessageCircle className="h-4 w-4" aria-hidden />WhatsApp {SUPORTE_WHATSAPP_TEXTO}
          </a>
        </div>
      </section>

      {pagando && (
        <ModalPagamentoPix empresaId={empresaId} valor={assinatura?.valor ?? 150}
          onClose={() => setPagando(false)} onInformado={() => { recarregar(); setAtualizar(n => n + 1); }} />
      )}
      {cancelando && (
        <ModalCancelarAssinatura acessoAte={assinatura?.proximo_vencimento ?? null}
          onClose={() => setCancelando(false)} onCancelada={recarregar} />
      )}
    </div>
  );
}
