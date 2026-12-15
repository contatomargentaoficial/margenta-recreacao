'use client';

import { Store, Search, MessageCircle, BadgeCheck, ShieldCheck } from 'lucide-react';
import { Card } from '@/components/ui/Card';

const ITENS = [
  { icone: Search, titulo: 'O cliente encontra você', texto: 'Famílias, escolas e buffets procuram recreação pela cidade, pelo tipo de festa e pelos serviços que você oferece.' },
  { icone: Store, titulo: 'Uma página da sua empresa', texto: 'Nome, cidade, serviços, fotos das festas e uma apresentação curta, montados com o que você já cadastrou aqui.' },
  { icone: MessageCircle, titulo: 'Pedido de orçamento direto', texto: 'O cliente chama você pelo WhatsApp ou deixa o pedido, que já entra no seu funil como contato novo.' },
  { icone: BadgeCheck, titulo: 'Selo de confiança', texto: 'Empresas com cadastro completo e festas realizadas pela plataforma ganham destaque.' },
];

/** Aba "Vitrine": por enquanto só explica o que vem. Nada é publicado. */
export function VitrineTab() {
  return (
    <div className="space-y-4" data-testid="vitrine">
      <Card className="p-6">
        <div className="flex items-start gap-3">
          <Store className="w-8 h-8 shrink-0 text-indigo-600" aria-hidden />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold text-gray-900">Vitrine</h2>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">Em construção</span>
            </div>
            <p className="mt-1 text-gray-700">
              A Vitrine vai ser a página onde o cliente final conhece as empresas de recreação cadastradas na Margenta
              e pede orçamento. É um jeito de divulgar o seu trabalho para quem está procurando festa.
            </p>
          </div>
        </div>
      </Card>
      <ul className="grid gap-3 sm:grid-cols-2">
        {ITENS.map(({ icone: Icone, titulo, texto }) => (
          <li key={titulo}>
            <Card className="h-full p-4">
              <Icone className="w-5 h-5 text-indigo-600" aria-hidden />
              <p className="mt-2 font-semibold text-gray-900">{titulo}</p>
              <p className="mt-1 text-sm text-gray-600">{texto}</p>
            </Card>
          </li>
        ))}
      </ul>
      <div className="flex items-start gap-3 rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-700">
        <ShieldCheck className="w-5 h-5 shrink-0 text-emerald-600" aria-hidden />
        <p>
          <strong>Ainda não está no ar.</strong> Nenhum dado seu é mostrado ao público. Quando a Vitrine abrir,
          você escolhe se quer aparecer e o que fica visível. Dados de clientes e da equipe nunca vão para a Vitrine.
        </p>
      </div>
    </div>
  );
}
