'use client';

import { useMemo, useState } from 'react';
import { useEstadoSalvo } from '@/lib/useAtualizacao';
import { toast } from 'sonner';
import { ClipboardList, Copy, TrendingUp, MessageCircle, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { formatCurrencyBR, formatDateBR, linkWhatsApp, telefoneWhatsApp } from '@/lib/utils';
import { ORIGENS, STATUS, mensagemErroCrm, textoOrcamento, type Cliente, type EventoEscala, type Filho, type Negocio } from '@/lib/crm';
import { calcularFicha } from '@/lib/ficha';
import type { ResumoOrcamento } from '@/lib/orcamento';
import { FormCliente } from './FormCliente';
import { FichaCliente } from './FichaCliente';
import { MargemCliente } from './MargemCliente';
import { FiltrosClientes } from './FiltrosClientes';
import { FILTROS_VAZIOS, filtrarClientes, valoresUsados, type Filtros } from '@/lib/busca';
import { FormNegocio } from './FormNegocio';
import { ImportarCsv } from './ImportarCsv';
import { ImportarFestas } from './ImportarFestas';

export function ClientesTab({ empresaId, empresa, clientes, negocios, eventos, filhos, resumos, recarregar, somenteLeitura = false }: {
  empresaId: string; empresa: string; clientes: Cliente[]; negocios: Negocio[]; eventos: EventoEscala[]; filhos: Filho[]; resumos: ResumoOrcamento[]; recarregar: () => void;
  /** Mensalidade atrasada: mostra tudo, mas sem criar, editar, importar ou apagar. */
  somenteLeitura?: boolean;
}) {
  const [filtros, setFiltros] = useEstadoSalvo<Filtros>('crm.clientes.filtros', FILTROS_VAZIOS);
  const [aberto, setAberto] = useState<string | null>(null);
  const [formCliente, setFormCliente] = useState<{ cliente: Cliente | null } | null>(null);
  const [ficha, setFicha] = useState<string | null>(null);
  const [margem, setMargem] = useState<string | null>(null);
  const [formNegocio, setFormNegocio] = useState<{ cliente: Cliente; negocio: Negocio | null } | null>(null);
  const [importar, setImportar] = useState(false);
  const [importarFestas, setImportarFestas] = useState(false);

  const lista = useMemo(() => filtrarClientes(clientes, negocios, filhos, filtros), [clientes, negocios, filhos, filtros]);
  const usados = useMemo(() => valoresUsados(clientes, negocios), [clientes, negocios]);

  const apagarCliente = async (c: Cliente) => {
    if (!confirm(`Apagar ${c.nome} e todos os eventos dele? Isso não pode ser desfeito.`)) return;
    const { error } = await supabase.from('crm_clientes').delete().eq('id', c.id);
    if (error) toast.error(mensagemErroCrm(error, 'Não foi possível apagar.')); else { toast.success('Cliente apagado.'); recarregar(); }
  };
  const apagarNegocio = async (n: Negocio) => {
    if (!confirm(`Apagar "${n.titulo}"?`)) return;
    const { error } = await supabase.from('crm_negocios').delete().eq('id', n.id);
    if (error) toast.error(mensagemErroCrm(error, 'Não foi possível apagar.')); else recarregar();
  };
  const copiar = async (n: Negocio, c: Cliente) => {
    try { await navigator.clipboard.writeText(textoOrcamento(n, c, empresa)); toast.success('Texto copiado. Cole no WhatsApp.'); }
    catch { toast.error('Não consegui copiar. Tente de novo.'); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-48">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden />
          <input value={filtros.texto} onChange={e => setFiltros({ ...filtros, texto: e.target.value })} placeholder="Buscar por nome, telefone ou e-mail" aria-label="Buscar cliente"
            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-gray-200 bg-white text-gray-900" />
        </div>
        {!somenteLeitura && <>
          <Button variant="secondary" size="sm" onClick={() => setImportar(true)}><Upload className="w-4 h-4" /> Importar planilha</Button>
          <Button variant="secondary" size="sm" onClick={() => setImportarFestas(true)}><Upload className="w-4 h-4" /> Importar festas</Button>
          <Button size="sm" onClick={() => setFormCliente({ cliente: null })}><Plus className="w-4 h-4" /> Novo cliente</Button>
        </>}
      </div>

      {clientes.length > 0 && (
        <FiltrosClientes empresaId={empresaId} filtros={filtros} setFiltros={setFiltros} cidades={usados.cidades} faixas={usados.faixas} pagamentos={usados.pagamentos} total={lista.length} somenteLeitura={somenteLeitura} />
      )}
      {clientes.length > 0 && lista.length === 0 && (
        <Card className="p-6 text-center text-gray-600" data-testid="filtros-vazio"><p className="font-semibold text-gray-900">Nenhum cliente com esses filtros</p></Card>
      )}

      {clientes.length === 0 && (
        <Card className="p-6 text-center text-gray-600">
          <p className="font-semibold text-gray-900">Seus clientes ficam aqui</p>
          {!somenteLeitura && <p className="text-sm mt-1">Cadastre o primeiro ou importe a planilha que você já usa.</p>}
        </Card>
      )}

      <div className="grid gap-3 xl:grid-cols-2 items-start">
      {lista.map(c => {
        const meus = negocios.filter(n => n.cliente_id === c.id).sort((a, b) => (b.data_evento ?? '9999').localeCompare(a.data_evento ?? '9999'));
        const wa = telefoneWhatsApp(c.telefone);
        const progresso = calcularFicha(c, filhos.filter(k => k.cliente_id === c.id), negocios);
        return (
          <Card key={c.id} className="p-4" data-testid="cliente">
            <div className="flex items-start justify-between gap-2">
              <button onClick={() => setAberto(aberto === c.id ? null : c.id)} className="text-left flex-1" aria-expanded={aberto === c.id}>
                <p className="font-semibold text-gray-900">{c.nome}</p>
                <p className="text-sm text-gray-500">{c.telefone || 'Sem telefone'} · {ORIGENS[c.origem]} · {meus.length} evento(s)</p>
                <span data-testid="ficha-selo" className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${progresso.completa ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>
                  {progresso.completa ? 'Ficha completa' : `Ficha pendente · ${progresso.percentual}%`}
                </span>
              </button>
              <div className="flex gap-1">
                {wa && <a href={linkWhatsApp('', c.telefone)} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp de ${c.nome}`} className="rounded-lg p-2 text-emerald-600 hover:bg-emerald-50"><MessageCircle className="w-4 h-4" /></a>}
                <button onClick={() => setMargem(c.id)} aria-label={`Histórico e margem de ${c.nome}`} title="Histórico de festas e margem (só você vê)" className="rounded-lg p-2 text-indigo-600 hover:bg-indigo-50"><TrendingUp className="w-4 h-4" /></button>
                <button onClick={() => setFicha(c.id)} aria-label={`Ficha de ${c.nome}`} title="Abrir a ficha completa" className="rounded-lg p-2 text-indigo-600 hover:bg-indigo-50"><ClipboardList className="w-4 h-4" /></button>
                {!somenteLeitura && <>
                  <button onClick={() => setFormCliente({ cliente: c })} aria-label={`Editar ${c.nome}`} className="rounded-lg p-2 text-indigo-600 hover:bg-indigo-50"><Pencil className="w-4 h-4" /></button>
                  <button onClick={() => apagarCliente(c)} aria-label={`Apagar ${c.nome}`} className="rounded-lg p-2 text-rose-600 hover:bg-rose-50"><Trash2 className="w-4 h-4" /></button>
                </>}
              </div>
            </div>
            {aberto === c.id && (
              <div className="mt-3 pt-3 border-t border-gray-100 space-y-3">
                {c.observacoes && <p className="text-sm text-gray-700 whitespace-pre-line">{c.observacoes}</p>}
                {meus.map(n => (
                  <div key={n.id} className="rounded-xl bg-gray-50 border border-gray-100 p-3 text-sm" data-testid="negocio">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-gray-900">{n.titulo} <span className="ml-1 rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-700">{STATUS[n.status]}</span></p>
                        <p className="text-gray-600">
                          {n.data_evento ? formatDateBR(n.data_evento) : 'Sem data'} · {formatCurrencyBR(n.valor)}
                          {n.sinal_valor > 0 && <> · sinal {formatCurrencyBR(n.sinal_valor)} {n.sinal_pago ? '(pago)' : <strong className="text-amber-700">(pendente)</strong>}</>}
                        </p>
                      </div>
                      <div className="flex gap-1 shrink-0">
                        <button onClick={() => copiar(n, c)} aria-label={`Copiar texto do orçamento ${n.titulo}`} title="Copiar texto para o WhatsApp" className="rounded-lg p-2 text-indigo-600 hover:bg-indigo-100"><Copy className="w-4 h-4" /></button>
                        {!somenteLeitura && <>
                          <button onClick={() => setFormNegocio({ cliente: c, negocio: n })} aria-label={`Editar ${n.titulo}`} className="rounded-lg p-2 text-indigo-600 hover:bg-indigo-100"><Pencil className="w-4 h-4" /></button>
                          <button onClick={() => apagarNegocio(n)} aria-label={`Apagar ${n.titulo}`} className="rounded-lg p-2 text-rose-600 hover:bg-rose-100"><Trash2 className="w-4 h-4" /></button>
                        </>}
                      </div>
                    </div>
                  </div>
                ))}
                {!somenteLeitura && <Button variant="outline" size="sm" onClick={() => setFormNegocio({ cliente: c, negocio: null })}><Plus className="w-4 h-4" /> Novo evento / orçamento</Button>}
              </div>
            )}
          </Card>
        );
      })}
      </div>

      {ficha && (() => {
        const c = clientes.find(x => x.id === ficha);
        return c ? <FichaCliente key={`${c.id}-${filhos.filter(k => k.cliente_id === c.id).map(k => k.id).join(",")}`} empresaId={empresaId} cliente={c} filhos={filhos.filter(k => k.cliente_id === c.id)} negocios={negocios} resumos={resumos}
          somenteLeitura={somenteLeitura} onClose={() => setFicha(null)} onSalvo={recarregar} /> : null;
      })()}
      {margem && (() => {
        const c = clientes.find(x => x.id === margem);
        return c ? <MargemCliente empresaId={empresaId} cliente={c} negocios={negocios} somenteLeitura={somenteLeitura} onClose={() => setMargem(null)} onSalvo={recarregar} /> : null;
      })()}
      {formCliente && <FormCliente empresaId={empresaId} cliente={formCliente.cliente} onClose={() => setFormCliente(null)} onSalvo={() => { setFormCliente(null); recarregar(); }} />}
      {formNegocio && (
        <FormNegocio empresaId={empresaId} cliente={formNegocio.cliente} clientes={clientes} negocio={formNegocio.negocio} eventos={eventos.filter(e => e.status !== 'cancelado')}
          onClose={() => setFormNegocio(null)} onSalvo={() => { setFormNegocio(null); recarregar(); }} />
      )}
      {importarFestas && <ImportarFestas empresaId={empresaId} clientes={clientes} negocios={negocios} onClose={() => setImportarFestas(false)} onSalvo={recarregar} />}
      {importar && <ImportarCsv empresaId={empresaId} existentes={clientes} onClose={() => setImportar(false)} onSalvo={recarregar} />}
    </div>
  );
}
