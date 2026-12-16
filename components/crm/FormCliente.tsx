'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ORIGENS, ORIGENS_AUTOMATICAS, mensagemErroCrm, type Cliente, type Origem } from '@/lib/crm';
import { Modal, campoClasse } from './Modal';

export function FormCliente({ empresaId, cliente, onClose, onSalvo }: {
  empresaId: string; cliente: Cliente | null; onClose: () => void; onSalvo: () => void;
}) {
  const [f, setF] = useState({
    nome: cliente?.nome ?? '', telefone: cliente?.telefone ?? '',
    observacoes: cliente?.observacoes ?? '', origem: (cliente?.origem ?? 'indicacao') as Origem,
  });
  const [salvando, setSalvando] = useState(false);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    const dados = { nome: f.nome.trim(), telefone: f.telefone.trim() || null, observacoes: f.observacoes.trim() || null, origem: f.origem };
    const { error } = cliente
      ? await supabase.from('crm_clientes').update(dados).eq('id', cliente.id)
      : await supabase.from('crm_clientes').insert({ ...dados, empresa_id: empresaId });
    setSalvando(false);
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível salvar o cliente.')); return; }
    toast.success(cliente ? 'Cliente atualizado.' : 'Cliente cadastrado.');
    onSalvo();
  };

  return (
    <Modal titulo={cliente ? 'Editar cliente' : 'Novo cliente'} onClose={onClose}>
      <form onSubmit={salvar} className="space-y-4">
        <Input id="cli-nome" label="Nome" value={f.nome} onChange={e => setF({ ...f, nome: e.target.value })} maxLength={120} required />
        <Input id="cli-tel" label="Telefone / WhatsApp" type="tel" value={f.telefone} onChange={e => setF({ ...f, telefone: e.target.value })} maxLength={30} />
        <div>
          <label htmlFor="cli-origem" className="block text-sm font-semibold text-gray-700 mb-1.5">Como chegou até você</label>
          <select id="cli-origem" value={f.origem} onChange={e => setF({ ...f, origem: e.target.value as Origem })} className={campoClasse}>
            {(Object.keys(ORIGENS) as Origem[]).filter(o => !ORIGENS_AUTOMATICAS.includes(o) || cliente?.origem === o).map(o => <option key={o} value={o}>{ORIGENS[o]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="cli-obs" className="block text-sm font-semibold text-gray-700 mb-1.5">Observações</label>
          <textarea id="cli-obs" rows={3} value={f.observacoes} onChange={e => setF({ ...f, observacoes: e.target.value })} maxLength={2000}
            placeholder="Ex.: filha Maria faz aniversário em maio, gosta de tema princesa" className={campoClasse} />
        </div>
        <Button type="submit" isLoading={salvando} className="w-full">Salvar</Button>
      </form>
    </Modal>
  );
}
