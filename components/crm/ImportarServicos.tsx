'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Download } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { mensagemErroCrm } from '@/lib/crm';
import type { Servico } from '@/lib/orcamento';
import { formatCurrencyBR } from '@/lib/utils';
import { baixarBlob, csvServicos, lerPlanilha, servicosDaPlanilha, type PreviaServicos } from '@/lib/servicosPlanilha';
import { Modal } from './Modal';

const ROTULO = { novo: 'Novo', atualizar: 'Atualiza', igual: 'Igual' } as const;
const COR = { novo: 'bg-emerald-50 text-emerald-700', atualizar: 'bg-amber-50 text-amber-800', igual: 'bg-gray-100 text-gray-600' } as const;

/** Importa serviços e preços de uma planilha (.xlsx ou .csv), com prévia e erros antes de gravar. Nunca apaga o que já existe. */
export function ImportarServicos({ empresaId, existentes, onClose, onSalvo }: {
  empresaId: string; existentes: Servico[]; onClose: () => void; onSalvo: () => void;
}) {
  const [previa, setPrevia] = useState<PreviaServicos | null>(null);
  const [salvando, setSalvando] = useState(false);

  const ler = async (arq: File | undefined) => {
    if (!arq) return;
    if (arq.size > 2_000_000) { toast.error('Arquivo grande demais (máximo 2 MB).'); return; }
    try {
      setPrevia(servicosDaPlanilha(await lerPlanilha(arq), existentes));
    } catch {
      setPrevia({ itens: [], erros: [], erroGeral: 'Não consegui ler esse arquivo. Use um .xlsx ou .csv.' });
    }
  };

  const aGravar = (previa?.itens ?? []).filter(i => i.acao !== 'igual');
  const novos = aGravar.filter(i => i.acao === 'novo');
  const atualizar = aGravar.filter(i => i.acao === 'atualizar');

  const importar = async () => {
    if (!aGravar.length) return;
    setSalvando(true);
    if (novos.length) {
      const { error } = await supabase.from('crm_servicos').insert(novos.map(i => ({ empresa_id: empresaId, nome: i.nome, preco: i.preco, unidade: i.unidade })));
      if (error) { setSalvando(false); toast.error(error.code === '23505' ? 'Algum serviço já existe com esse nome. Atualize a tela e tente de novo.' : mensagemErroCrm(error, 'Não foi possível importar.')); return; }
    }
    for (const i of atualizar) {
      const { error } = await supabase.from('crm_servicos').update({ preco: i.preco, unidade: i.unidade }).eq('id', i.id!);
      if (error) { setSalvando(false); toast.error(mensagemErroCrm(error, 'A importação parou no meio. Confira a lista antes de tentar de novo.')); onSalvo(); return; }
    }
    setSalvando(false);
    toast.success(`${novos.length} novo(s) e ${atualizar.length} atualizado(s).`);
    onSalvo();
    onClose();
  };

  return (
    <Modal titulo="Importar serviços e preços" onClose={onClose} largo>
      <p className="text-sm text-gray-600">
        Envie uma planilha <strong>.xlsx</strong> ou <strong>.csv</strong> com a primeira linha de títulos: <strong>Serviço</strong>, <strong>Preço (R$)</strong> e <strong>Cobrança</strong> (por festa, por hora, por pessoa, por criança, por recreador ou por dia).
        Serviço que já existe tem só o preço e a cobrança atualizados; nada é apagado.
      </p>
      <button type="button" onClick={() => baixarBlob('modelo-servicos-e-precos.csv', new Blob([csvServicos([{ nome: 'Recreação com 2 recreadores', preco: 850, unidade: 'por festa' }])], { type: 'text/csv;charset=utf-8' }))}
        className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-700 underline"><Download className="w-4 h-4" /> Baixar planilha modelo</button>
      <input type="file" accept=".xlsx,.csv,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" data-testid="servicos-arquivo" onChange={e => ler(e.target.files?.[0])}
        className="block w-full text-sm text-gray-700 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-4 file:py-2 file:font-semibold file:text-indigo-700" />
      {previa?.erroGeral && <p role="alert" className="text-sm text-rose-600">{previa.erroGeral}</p>}
      {previa && !previa.erroGeral && (
        <div className="space-y-3" data-testid="servicos-previa">
          <p className="text-sm text-gray-700">
            <strong>{novos.length}</strong> novo(s), <strong>{atualizar.length}</strong> para atualizar, {previa.itens.length - aGravar.length} sem mudança
            {previa.erros.length > 0 && <>, <strong className="text-rose-600">{previa.erros.length} com erro</strong></>}.
          </p>
          {previa.erros.length > 0 && (
            <ul role="alert" data-testid="servicos-erros" className="list-disc space-y-0.5 rounded-xl border border-rose-200 bg-rose-50 p-3 pl-7 text-sm text-rose-700">
              {previa.erros.map(e => <li key={e.linha}>Linha {e.linha}: {e.motivo}. Essa linha não será importada.</li>)}
            </ul>
          )}
          {previa.itens.length > 0 && (
            <ul className="max-h-60 divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-200 text-sm">
              {previa.itens.map(i => (
                <li key={i.linha} className="flex items-center gap-2 p-2" data-testid="servicos-previa-linha">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${COR[i.acao]}`}>{ROTULO[i.acao]}</span>
                  <span className="min-w-0 flex-1 truncate font-medium text-gray-900">{i.nome}</span>
                  <span className="text-gray-600">{formatCurrencyBR(i.preco)} · {i.unidade}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <Button onClick={importar} isLoading={salvando} disabled={!aGravar.length} className="w-full" data-testid="servicos-importar-confirmar">
        {aGravar.length ? `Importar ${aGravar.length} serviço(s)` : 'Nada para importar'}
      </Button>
    </Modal>
  );
}
