'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { MessageCircle, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { supabase } from '@/lib/supabase';
import { formatDateBR, linkWhatsApp, telefoneWhatsApp } from '@/lib/utils';
import { mensagemErroCrm, type Cliente, type Negocio } from '@/lib/crm';
import { CHECKLIST_PADRAO, FASES, mensagemErroChecklist, mensagemPosFesta, mensagemVespera, textoFeitos, type Fase, type ItemChecklist } from '@/lib/checklist';
import { Modal, campoClasse } from './Modal';

/** Checklist da festa em 3 fases, com os atalhos de WhatsApp da véspera e do pós-festa. */
export function FormChecklist({ negocio, cliente, empresa, itens, somenteLeitura, onClose, onSalvo }: {
  negocio: Negocio; cliente: Cliente; empresa: string; itens: ItemChecklist[]; somenteLeitura: boolean; onClose: () => void; onSalvo: () => void;
}) {
  const minhas = useMemo(() => itens.filter(i => i.negocio_id === negocio.id).sort((a, b) => a.ordem - b.ordem), [itens, negocio.id]);
  const [novo, setNovo] = useState<Record<Fase, string>>({ antes: '', vespera: '', depois: '' });
  const temWa = !!telefoneWhatsApp(cliente.telefone);

  const erro = (e: { message?: string }, padrao: string) => toast.error(mensagemErroChecklist(e.message, mensagemErroCrm(e, padrao)));

  const comecar = async () => {
    const linhas = FASES.flatMap(({ fase }) => CHECKLIST_PADRAO[fase].map((texto, i) => ({ negocio_id: negocio.id, fase, texto, ordem: i })));
    const { data: u } = await supabase.auth.getUser();
    const empresaId = u.user?.id;
    if (!empresaId) { toast.error('Entre de novo para continuar.'); return; }
    const { error } = await supabase.from('crm_checklist').insert(linhas.map(l => ({ ...l, empresa_id: empresaId })));
    if (error) { erro(error, 'Não foi possível criar a lista.'); return; }
    onSalvo();
  };
  const marcar = async (i: ItemChecklist, feito: boolean) => {
    const { error } = await supabase.from('crm_checklist').update({ feito }).eq('id', i.id);
    if (error) { erro(error, 'Não foi possível marcar.'); return; }
    onSalvo();
  };
  const apagar = async (i: ItemChecklist) => {
    const { error } = await supabase.from('crm_checklist').delete().eq('id', i.id);
    if (error) { erro(error, 'Não foi possível apagar.'); return; }
    onSalvo();
  };
  const adicionar = async (fase: Fase) => {
    const texto = novo[fase].trim();
    if (!texto) return;
    const { data: u } = await supabase.auth.getUser();
    const empresaId = u.user?.id;
    if (!empresaId) { toast.error('Entre de novo para continuar.'); return; }
    const ordem = Math.max(-1, ...minhas.filter(i => i.fase === fase).map(i => i.ordem)) + 1;
    const { error } = await supabase.from('crm_checklist').insert({ empresa_id: empresaId, negocio_id: negocio.id, fase, texto, ordem });
    if (error) { erro(error, 'Não foi possível adicionar.'); return; }
    setNovo({ ...novo, [fase]: '' });
    onSalvo();
  };

  return (
    <Modal titulo={`Checklist: ${negocio.titulo}`} onClose={onClose}>
      <div className="space-y-4" data-testid="form-checklist">
        <p className="text-sm text-gray-600">{cliente.nome}{negocio.data_evento ? ` · ${formatDateBR(negocio.data_evento)}` : ''}{minhas.length > 0 && ` · ${textoFeitos(minhas)} feitos`}</p>
        {minhas.length === 0 && (
          <div className="rounded-xl bg-gray-50 p-4 text-center">
            <p className="text-sm text-gray-700">Esta festa ainda não tem checklist.</p>
            {!somenteLeitura && <Button className="mt-3" onClick={comecar} data-testid="checklist-comecar">Começar com a lista padrão</Button>}
          </div>
        )}
        {minhas.length > 0 && FASES.map(({ fase, titulo, ajuda }) => {
          const lista = minhas.filter(i => i.fase === fase);
          return (
            <section key={fase} className="space-y-2" aria-label={titulo}>
              <div><h3 className="font-bold text-gray-900">{titulo} <span className="text-sm font-normal text-gray-500">({textoFeitos(lista)})</span></h3><p className="text-xs text-gray-500">{ajuda}</p></div>
              <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200">
                {lista.map(i => (
                  <li key={i.id} className="flex items-center gap-2 p-2.5" data-testid="checklist-item">
                    <label className="flex flex-1 items-center gap-2 text-sm">
                      <input type="checkbox" className="h-5 w-5" checked={i.feito} disabled={somenteLeitura} onChange={e => marcar(i, e.target.checked)} aria-label={i.texto} />
                      <span className={i.feito ? 'text-gray-400 line-through' : 'text-gray-900'}>{i.texto}</span>
                    </label>
                    {!somenteLeitura && <button onClick={() => apagar(i)} aria-label={`Apagar ${i.texto}`} className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"><Trash2 className="w-4 h-4" /></button>}
                  </li>
                ))}
              </ul>
              {!somenteLeitura && (
                <div className="flex gap-2">
                  <input aria-label={`Novo item de ${titulo}`} className={campoClasse} maxLength={120} placeholder="Novo item…" value={novo[fase]}
                    onChange={e => setNovo({ ...novo, [fase]: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); adicionar(fase); } }} />
                  <Button variant="secondary" size="sm" onClick={() => adicionar(fase)}>Adicionar</Button>
                </div>
              )}
              {fase === 'vespera' && temWa && (
                <a href={linkWhatsApp(mensagemVespera(negocio, cliente, empresa), cliente.telefone)} target="_blank" rel="noopener noreferrer" data-testid="lembrar-cliente"
                  className="flex items-center justify-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700"><MessageCircle className="w-4 h-4" aria-hidden /> Lembrar o cliente pelo WhatsApp</a>
              )}
              {fase === 'depois' && temWa && (
                <a href={linkWhatsApp(mensagemPosFesta(negocio, cliente, empresa), cliente.telefone)} target="_blank" rel="noopener noreferrer" data-testid="agradecer-cliente"
                  className="flex items-center justify-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700"><MessageCircle className="w-4 h-4" aria-hidden /> Agradecer e pedir avaliação</a>
              )}
            </section>
          );
        })}
      </div>
    </Modal>
  );
}
