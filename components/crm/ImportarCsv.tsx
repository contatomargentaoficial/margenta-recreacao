'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { clientesDoCSV, mensagemErroCrm, type Cliente } from '@/lib/crm';
import { Modal } from './Modal';

const MAX_LINHAS = 2000;

export function ImportarCsv({ empresaId, existentes, onClose, onSalvo }: {
  empresaId: string; existentes: Cliente[]; onClose: () => void; onSalvo: () => void;
}) {
  const [previa, setPrevia] = useState<ReturnType<typeof clientesDoCSV> | null>(null);
  const [salvando, setSalvando] = useState(false);

  const ler = async (arq: File | undefined) => {
    if (!arq) return;
    if (arq.size > 1_000_000) { toast.error('Arquivo grande demais (máximo 1 MB).'); return; }
    const tels = new Set(existentes.map(c => (c.telefone ?? '').replace(/\D/g, '')).filter(Boolean));
    setPrevia(clientesDoCSV(await arq.text(), tels));
  };

  const importar = async () => {
    if (!previa?.clientes.length) return;
    setSalvando(true);
    const linhas = previa.clientes.slice(0, MAX_LINHAS).map(c => ({ ...c, empresa_id: empresaId }));
    for (let i = 0; i < linhas.length; i += 200) {
      const { error } = await supabase.from('crm_clientes').insert(linhas.slice(i, i + 200));
      if (error) { setSalvando(false); toast.error(mensagemErroCrm(error, 'A importação parou no meio. Confira a lista antes de tentar de novo.')); onSalvo(); return; }
    }
    setSalvando(false);
    toast.success(`${linhas.length} cliente(s) importado(s).`);
    onSalvo();
    onClose();
  };

  return (
    <Modal titulo="Importar planilha (CSV)" onClose={onClose}>
      <p className="text-sm text-gray-600">
        Na sua planilha, use <strong>Arquivo → Baixar → CSV</strong>. A primeira linha deve ter os títulos das colunas:
        <strong> nome</strong> (obrigatório), <strong>telefone</strong>, <strong>observações</strong> e <strong>origem</strong> (indicação, instagram ou outro).
        Telefones que você já cadastrou são ignorados.
      </p>
      <input type="file" accept=".csv,text/csv,text/plain" data-testid="csv-arquivo" onChange={e => ler(e.target.files?.[0])}
        className="block w-full text-sm text-gray-700 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-4 file:py-2 file:font-semibold file:text-indigo-700" />
      {previa?.erro && <p role="alert" className="text-sm text-rose-600">{previa.erro}</p>}
      {previa && !previa.erro && (
        <div className="rounded-xl bg-gray-50 border border-gray-200 p-3 text-sm space-y-1">
          <p><strong>{Math.min(previa.clientes.length, MAX_LINHAS)}</strong> cliente(s) para importar{previa.ignorados > 0 && <>, {previa.ignorados} linha(s) ignorada(s) (sem nome ou telefone repetido)</>}.</p>
          {previa.clientes.length > MAX_LINHAS && <p className="text-amber-700">Só as primeiras {MAX_LINHAS} linhas entram por vez.</p>}
          <ul className="text-gray-600">{previa.clientes.slice(0, 3).map((c, i) => <li key={i}>{c.nome}{c.telefone ? ` · ${c.telefone}` : ''}</li>)}</ul>
        </div>
      )}
      <Button onClick={importar} isLoading={salvando} disabled={!previa?.clientes.length} className="w-full">Importar clientes</Button>
    </Modal>
  );
}
