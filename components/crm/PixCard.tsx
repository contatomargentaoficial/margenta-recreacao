'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { supabase } from '@/lib/supabase';
import { mensagemErroCrm } from '@/lib/crm';
import type { PixEmpresa } from '@/lib/parcelas';

const campo = 'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900';

/** Pix da própria empresa: o cliente paga direto para a conta dela. O sistema não recebe nem guarda dinheiro. */
export function PixCard({ empresaId, pix, somenteLeitura, onSalvo }: { empresaId: string; pix: PixEmpresa | null; somenteLeitura: boolean; onSalvo: () => void }) {
  const [f, setF] = useState({ chave: pix?.chave ?? '', nome: pix?.nome ?? '', cidade: pix?.cidade ?? '' });
  const [salvando, setSalvando] = useState(false);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    const dados = { chave: f.chave.trim(), nome: f.nome.trim(), cidade: f.cidade.trim() };
    if (!dados.chave || !dados.nome || !dados.cidade) { toast.error('Preencha a chave, o nome e a cidade.'); return; }
    setSalvando(true);
    const { error } = await supabase.from('crm_pix').upsert({ empresa_id: empresaId, ...dados, atualizado_em: new Date().toISOString() });
    setSalvando(false);
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível salvar o Pix.')); return; }
    toast.success('Pix salvo.');
    onSalvo();
  };
  const remover = async () => {
    if (!confirm('Tirar o seu Pix? O cliente deixa de ver o Pix ao aceitar o orçamento.')) return;
    const { error } = await supabase.from('crm_pix').delete().eq('empresa_id', empresaId);
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível remover.')); return; }
    setF({ chave: '', nome: '', cidade: '' });
    onSalvo();
  };

  return (
    <Card className="p-5" data-testid="pix-card">
      <h2 className="text-xl font-bold text-gray-900">Seu Pix para receber</h2>
      <p className="mt-1 text-gray-700">Quando o cliente aceita o orçamento, ele vê o sinal com o Pix copia e cola. O dinheiro vai direto para a sua conta; você marca como pago quando chegar.</p>
      <form onSubmit={salvar} className="mt-3 grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-3">
          <label htmlFor="pix-chave" className="mb-1 block text-sm font-semibold text-gray-700">Chave Pix (CPF, CNPJ, e-mail, telefone ou aleatória)</label>
          <input id="pix-chave" className={campo} maxLength={77} disabled={somenteLeitura} value={f.chave} onChange={e => setF({ ...f, chave: e.target.value })} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="pix-nome" className="mb-1 block text-sm font-semibold text-gray-700">Nome como aparece no banco</label>
          <input id="pix-nome" className={campo} maxLength={25} disabled={somenteLeitura} value={f.nome} onChange={e => setF({ ...f, nome: e.target.value })} />
        </div>
        <div>
          <label htmlFor="pix-cidade" className="mb-1 block text-sm font-semibold text-gray-700">Cidade</label>
          <input id="pix-cidade" className={campo} maxLength={15} disabled={somenteLeitura} value={f.cidade} onChange={e => setF({ ...f, cidade: e.target.value })} />
        </div>
        {!somenteLeitura && (
          <div className="flex gap-2 sm:col-span-3">
            <Button type="submit" size="sm" isLoading={salvando} data-testid="pix-salvar">Salvar Pix</Button>
            {pix && <Button type="button" variant="secondary" size="sm" onClick={remover}>Tirar Pix</Button>}
          </div>
        )}
      </form>
    </Card>
  );
}
