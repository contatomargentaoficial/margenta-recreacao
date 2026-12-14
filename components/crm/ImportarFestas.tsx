'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { festasDoCSV, mensagemErroCrm, negocioDaFesta, type Cliente, type Negocio } from '@/lib/crm';
import { Modal } from './Modal';

const MAX_LINHAS = 2000;
const chave = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Importa o histórico de festas (aba "Carteira Cliente" da planilha, salva como CSV). */
export function ImportarFestas({ empresaId, clientes, negocios, onClose, onSalvo }: {
  empresaId: string; clientes: Cliente[]; negocios: Negocio[]; onClose: () => void; onSalvo: () => void;
}) {
  const [previa, setPrevia] = useState<ReturnType<typeof festasDoCSV> | null>(null);
  const [salvando, setSalvando] = useState(false);

  const clienteDe = new Map(clientes.map(c => [chave(c.nome), c.id]));
  const jaTem = new Set(negocios.map(n => `${n.cliente_id}|${n.data_evento}`));
  // Festas que já estão no CRM (mesmo cliente e data) não entram de novo.
  const novas = (previa?.festas ?? []).slice(0, MAX_LINHAS).filter(f => {
    const id = clienteDe.get(chave(f.cliente));
    return !(id && jaTem.has(`${id}|${f.data_evento}`));
  });
  const repetidas = (previa?.festas.length ?? 0) - novas.length;
  const clientesNovos = new Set(novas.map(f => chave(f.cliente)).filter(k => !clienteDe.has(k))).size;

  const ler = async (arq: File | undefined) => {
    if (!arq) return;
    if (arq.size > 2_000_000) { toast.error('Arquivo grande demais (máximo 2 MB).'); return; }
    setPrevia(festasDoCSV(await arq.text()));
  };

  const importar = async () => {
    if (!novas.length) return;
    setSalvando(true);
    const ids = new Map(clienteDe);
    const faltando = new Map<string, string>();
    for (const f of novas) if (!ids.has(chave(f.cliente))) faltando.set(chave(f.cliente), f.cliente);
    const lista = [...faltando.values()];
    for (let i = 0; i < lista.length; i += 200) {
      const { data, error } = await supabase.from('crm_clientes')
        .insert(lista.slice(i, i + 200).map(nome => ({ empresa_id: empresaId, nome, origem: 'cliente_antigo' }))).select('id, nome');
      if (error || !data) { setSalvando(false); toast.error(mensagemErroCrm(error, 'A importação parou nos clientes. Confira antes de tentar de novo.')); onSalvo(); return; }
      for (const c of data) ids.set(chave(c.nome), c.id);
    }
    const linhas = novas.map(f => ({ ...negocioDaFesta(f), empresa_id: empresaId, cliente_id: ids.get(chave(f.cliente)) }));
    for (let i = 0; i < linhas.length; i += 200) {
      const { error } = await supabase.from('crm_negocios').insert(linhas.slice(i, i + 200));
      if (error) { setSalvando(false); toast.error(mensagemErroCrm(error, 'A importação parou no meio. Confira a lista antes de tentar de novo.')); onSalvo(); return; }
    }
    setSalvando(false);
    toast.success(`${linhas.length} festa(s) importada(s).`);
    onSalvo();
    onClose();
  };

  return (
    <Modal titulo="Importar festas da planilha (CSV)" onClose={onClose}>
      <p className="text-sm text-gray-600">
        Abra a aba <strong>Carteira Cliente</strong> e use <strong>Arquivo → Baixar → CSV</strong>. Cada linha com cliente e data vira uma festa
        (realizada, se a data já passou). Entram: cliente, data, segmento, serviços, condição de pagamento, valores, tema, local, nº de crianças, horários e homenageado.
      </p>
      <p className="text-xs text-gray-500">
        Por privacidade, <strong>não</strong> entram telefone, data de nascimento nem o segundo filho. Festas que já estão no CRM (mesmo cliente e data) são puladas.
      </p>
      <input type="file" accept=".csv,text/csv,text/plain" data-testid="csv-festas-arquivo" onChange={e => ler(e.target.files?.[0])}
        className="block w-full text-sm text-gray-700 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-4 file:py-2 file:font-semibold file:text-indigo-700" />
      {previa?.erro && <p role="alert" className="text-sm text-rose-600">{previa.erro}</p>}
      {previa && !previa.erro && (
        <div className="rounded-xl bg-gray-50 border border-gray-200 p-3 text-sm space-y-1">
          <p><strong>{novas.length}</strong> festa(s) para importar{clientesNovos > 0 && <>, com {clientesNovos} cliente(s) novo(s)</>}.</p>
          {(previa.ignorados > 0 || repetidas > 0) && <p className="text-gray-600">{previa.ignorados} linha(s) sem cliente ou data e {repetidas} festa(s) já cadastrada(s) foram puladas.</p>}
          {previa.festas.length > MAX_LINHAS && <p className="text-amber-700">Só as primeiras {MAX_LINHAS} linhas entram por vez.</p>}
        </div>
      )}
      <Button onClick={importar} isLoading={salvando} disabled={!novas.length} className="w-full">Importar estas festas</Button>
    </Modal>
  );
}
