'use client';

import { Download } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { hojeISO } from '@/lib/utils';
import type { Cliente, Negocio } from '@/lib/crm';
import type { LinhaCache } from '@/lib/equipe';
import { baixarArquivo, csvClientes, csvEquipe, csvFestas } from '@/lib/exportar';
import { Modal } from './Modal';

/** Baixa os dados da própria empresa em planilha (CSV abre direto no Excel). Funciona mesmo com a mensalidade em atraso. */
export function ExportarDados({ empresa, clientes, negocios, caches, onClose }: {
  empresa: string; clientes: Cliente[]; negocios: Negocio[]; caches: LinhaCache[]; onClose: () => void;
}) {
  const dia = hojeISO();
  const itens = [
    { id: 'clientes', titulo: 'Clientes', detalhe: `${clientes.length} cliente(s): nome, telefone, origem e observações.`, arquivo: `clientes-${dia}.csv`, gerar: () => csvClientes(clientes) },
    { id: 'festas', titulo: 'Festas e recebimentos', detalhe: `${negocios.length} festa(s) de todas as etapas: datas, valores, sinal, saldo e quanto falta receber.`, arquivo: `festas-${dia}.csv`, gerar: () => csvFestas(clientes, negocios) },
    { id: 'equipe', titulo: 'Equipe e cachês', detalhe: `${caches.length} cachê(s): recreador, festa, valor, PIX e se já foi pago.`, arquivo: `equipe-caches-${dia}.csv`, gerar: () => csvEquipe(caches) },
  ];
  const baixarTudo = () => itens.forEach((it, i) => setTimeout(() => baixarArquivo(it.arquivo, it.gerar()), i * 400));

  return (
    <Modal titulo="Exportar para planilha" onClose={onClose}>
      <p className="text-sm text-gray-600">
        Baixe os dados da {empresa} em arquivos CSV, que abrem no Excel e no Google Planilhas. Serve de cópia de segurança e para entregar ao contador.
      </p>
      <ul className="space-y-3">
        {itens.map(it => (
          <li key={it.id} className="flex items-center gap-3 rounded-xl border border-gray-200 p-3">
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-gray-900">{it.titulo}</p>
              <p className="text-xs text-gray-500">{it.detalhe}</p>
            </div>
            <Button variant="secondary" size="sm" data-testid={`exportar-${it.id}`} onClick={() => baixarArquivo(it.arquivo, it.gerar())}><Download className="w-4 h-4" /> Baixar</Button>
          </li>
        ))}
      </ul>
      <Button onClick={baixarTudo} className="w-full" data-testid="exportar-tudo"><Download className="w-4 h-4" /> Baixar os três arquivos</Button>
      <p className="text-xs text-gray-500">
        Por privacidade, a data de nascimento do homenageado não vai na planilha. Guarde os arquivos em local seguro: eles têm telefones de clientes e chaves PIX da equipe.
      </p>
    </Modal>
  );
}
