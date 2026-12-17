'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Download, Pencil, Plus, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { formatCurrencyBR } from '@/lib/utils';
import { mensagemErroCrm } from '@/lib/crm';
import { dividirEntreSocios, type Socio } from '@/lib/financeiro';
import { baixarArquivo, csvSocios } from '@/lib/exportar';
import { Modal, campoClasse } from './Modal';

const num = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'));
interface Form { id: string | null; nome: string; pro: string; com: string }

/** Pró-labore dos sócios: % do resultado de cada festa e divisão entre sócios, tudo configurável. Só o dono vê. */
export function FinProLabore({ empresaId, ano, socios, proLaborePercent, proLabore, comissao, proTxt, setProTxt, salvarPercent, somenteLeitura, onMudou }: {
  empresaId: string; ano: number; socios: Socio[]; proLaborePercent: number | null; proLabore: number | null; comissao: number;
  proTxt: string; setProTxt: (s: string) => void; salvarPercent: () => void; somenteLeitura: boolean; onMudou: () => Promise<void>;
}) {
  const [form, setForm] = useState<Form | null>(null);
  const [salvando, setSalvando] = useState(false);
  const divisao = useMemo(() => dividirEntreSocios(socios, proLabore ?? 0, comissao), [socios, proLabore, comissao]);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const pro = form.pro.trim() === '' ? 0 : num(form.pro);
    const com = form.com.trim() === '' ? 0 : num(form.com);
    if (!form.nome.trim()) { toast.error('Informe o nome do sócio.'); return; }
    if (![pro, com].every(v => Number.isFinite(v) && v >= 0 && v <= 100)) { toast.error('Os percentuais vão de 0 a 100.'); return; }
    setSalvando(true);
    const dados = { nome: form.nome.trim(), pro_labore_percent: pro, comissao_percent: com };
    const r = form.id ? await supabase.from('crm_socios').update(dados).eq('id', form.id) : await supabase.from('crm_socios').insert({ empresa_id: empresaId, ...dados });
    setSalvando(false);
    if (r.error) { toast.error(r.error.message?.includes('SOCIO_LIMITE') ? 'Limite de 10 sócios.' : mensagemErroCrm(r.error, 'Não foi possível salvar o sócio.')); return; }
    setForm(null);
    await onMudou();
  };
  const apagar = async (s: Socio) => {
    const { error } = await supabase.from('crm_socios').delete().eq('id', s.id);
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível apagar.')); return; }
    await onMudou();
  };

  return (
    <div className="space-y-4" data-testid="prolabore-conteudo">
      <p className="text-xs text-gray-600">O pró-labore é uma parte do resultado de cada festa (valor da festa menos equipe, despesas da festa e imposto da nota; festa no prejuízo não gera pró-labore). Você define a porcentagem e como dividir entre os sócios. A comissão das festas (despesa da festa com categoria “Comissão”) tem divisão própria.</p>
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-gray-200 bg-white p-3 text-sm">
        <label className="font-semibold text-gray-700">% do resultado da festa que vira pró-labore
          <input inputMode="decimal" value={proTxt} onChange={e => setProTxt(e.target.value)} disabled={somenteLeitura} placeholder="não informado" aria-label="Porcentagem do pró-labore" className={`${campoClasse} mt-1 !w-32 !py-1.5`} />
        </label>
        {!somenteLeitura && <Button size="sm" variant="secondary" onClick={salvarPercent}>Salvar</Button>}
      </div>
      {proLaborePercent === null && <p className="text-sm text-amber-800" data-testid="prolabore-nao-informado">Pró-labore não informado: defina a porcentagem acima para calcular.</p>}

      <div className="space-y-2">
        <div className="flex items-center gap-3">
          <h3 className="font-bold text-gray-900">Sócios</h3>
          {!somenteLeitura && <Button size="sm" onClick={() => setForm({ id: null, nome: '', pro: '', com: '' })} data-testid="socio-novo"><Plus className="h-4 w-4" /> Sócio</Button>}
        </div>
        {socios.length === 0 && <p className="text-sm text-gray-500" data-testid="socios-vazio">Nenhum sócio cadastrado.</p>}
        {socios.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
            <table className="min-w-full text-sm" data-testid="prolabore-tabela">
              <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500"><tr>
                <th className="p-2 text-left">Sócio ({ano})</th><th className="p-2 text-right">% pró-labore</th><th className="p-2 text-right">% comissão</th><th className="p-2 text-right">Pró-labore</th><th className="p-2 text-right">Comissão</th><th className="p-2 text-right">Total</th><th />
              </tr></thead>
              <tbody>
                {divisao.partes.map(p => (
                  <tr key={p.socio.id} className="border-t border-gray-100" data-testid="socio-linha">
                    <td className="p-2 font-medium text-gray-900">{p.socio.nome}</td>
                    <td className="p-2 text-right">{p.socio.pro_labore_percent.toLocaleString('pt-BR')}%</td>
                    <td className="p-2 text-right">{p.socio.comissao_percent.toLocaleString('pt-BR')}%</td>
                    <td className="p-2 text-right">{proLabore === null ? 'não informado' : formatCurrencyBR(p.proLabore)}</td>
                    <td className="p-2 text-right">{formatCurrencyBR(p.comissao)}</td>
                    <td className="p-2 text-right font-semibold">{proLabore === null ? '—' : formatCurrencyBR(p.total)}</td>
                    <td className="whitespace-nowrap p-2 text-right">
                      {!somenteLeitura && <>
                        <button type="button" aria-label={`Editar ${p.socio.nome}`} onClick={() => setForm({ id: p.socio.id, nome: p.socio.nome, pro: String(p.socio.pro_labore_percent).replace('.', ','), com: String(p.socio.comissao_percent).replace('.', ',') })} className="rounded p-1.5 text-indigo-600 hover:bg-indigo-50"><Pencil className="h-4 w-4" /></button>
                        <button type="button" aria-label={`Apagar ${p.socio.nome}`} onClick={() => apagar(p.socio)} className="rounded p-1.5 text-rose-600 hover:bg-rose-50"><Trash2 className="h-4 w-4" /></button>
                      </>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {divisao.avisos.length > 0 && socios.length > 0 && <p className="text-xs text-amber-800" data-testid="prolabore-avisos">Atenção: {divisao.avisos.join('; ')}.</p>}
        {socios.length > 0 && <Button size="sm" variant="secondary" onClick={() => baixarArquivo(`prolabore-${ano}.csv`, csvSocios(divisao))} data-testid="prolabore-exportar"><Download className="h-4 w-4" /> Exportar</Button>}
      </div>

      {form && (
        <Modal titulo={form.id ? 'Editar sócio' : 'Novo sócio'} onClose={() => setForm(null)}>
          <form onSubmit={salvar} className="space-y-3" data-testid="socio-form">
            <input aria-label="Nome do sócio" value={form.nome} onChange={e => setForm({ ...form, nome: e.target.value })} maxLength={60} placeholder="Nome" className={campoClasse} required />
            <div className="grid grid-cols-2 gap-3">
              <input aria-label="Percentual do pró-labore" inputMode="decimal" value={form.pro} onChange={e => setForm({ ...form, pro: e.target.value })} placeholder="% do pró-labore" className={campoClasse} />
              <input aria-label="Percentual da comissão" inputMode="decimal" value={form.com} onChange={e => setForm({ ...form, com: e.target.value })} placeholder="% da comissão" className={campoClasse} />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setForm(null)}>Cancelar</Button>
              <Button type="submit" isLoading={salvando}>Salvar</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
