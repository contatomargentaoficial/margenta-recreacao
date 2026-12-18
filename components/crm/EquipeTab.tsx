'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Copy, Wallet } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useEstadoSalvo } from '@/lib/useAtualizacao';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { formatCurrencyBR, formatDateBR, hojeISO } from '@/lib/utils';
import { mensagemErroCrm } from '@/lib/crm';
import { mesDoPagamento, porRecreador, resumoEquipe, semValor, situacao, totalLinha, type LinhaAguardando, type LinhaCache } from '@/lib/equipe';
import { Modal } from './Modal';
import { EquipeLista } from './EquipeLista';

type Filtro = 'a_pagar' | 'previsto' | 'pago';
const ROTULO: Record<Filtro, string> = { a_pagar: 'A pagar', previsto: 'Previstos', pago: 'Pagos' };

/** Equipe e folha: o que a empresa deve a cada recreador confirmado. O pagamento é no fim da festa. */
export function EquipeTab({ linhas, aguardando = [], somenteLeitura, recarregar }: { linhas: LinhaCache[]; aguardando?: LinhaAguardando[]; somenteLeitura: boolean; recarregar: () => void }) {
  const hoje = hojeISO();
  const [filtro, setFiltro] = useEstadoSalvo<Filtro>('crm.equipe.filtro', 'a_pagar');
  const [mes, setMes] = useEstadoSalvo('crm.equipe.mes', hoje.slice(0, 7));
  const [ajustando, setAjustando] = useState<LinhaCache | null>(null);
  const [definindo, setDefinindo] = useState<LinhaCache | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const resumo = useMemo(() => resumoEquipe(linhas, hoje), [linhas, hoje]);

  const meses = useMemo(() => {
    const s = new Set(linhas.filter(l => l.pago_em).map(l => mesDoPagamento(l.pago_em!)));
    s.add(hoje.slice(0, 7));
    return [...s].sort().reverse();
  }, [linhas, hoje]);

  const visiveis = linhas.filter(l => {
    const s = situacao(l, hoje);
    if (filtro === 'pago') return s === 'pago' && l.pago_em && mesDoPagamento(l.pago_em) === mes;
    return l.ativo && s === filtro;
  });
  const grupos = porRecreador(visiveis);

  const chamar = async (fn: () => PromiseLike<{ error: { message?: string } | null }>, ok: string) => {
    setOcupado(true);
    const { error } = await fn();
    setOcupado(false);
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível salvar.')); return false; }
    toast.success(ok); recarregar(); return true;
  };
  const pagar = (l: LinhaCache, pago: boolean) =>
    chamar(() => supabase.rpc('cache_pagamento_salvar', { p_evento: l.evento_id, p_profissional: l.profissional_id, p_pago: pago }), pago ? 'Marcado como pago.' : 'Pagamento desfeito.');
  const pagarTodos = (ls: LinhaCache[]) =>
    chamar(() => supabase.rpc('cache_pagamento_marcar_varios', { p_pares: ls.filter(l => !semValor(l)).map(l => ({ evento_id: l.evento_id, profissional_id: l.profissional_id })) }), `${ls.filter(l => !semValor(l)).length} cachê(s) marcado(s) como pago.`);
  const copiarPix = async (nome: string, pix: string) => {
    try { await navigator.clipboard.writeText(pix); toast.success(`PIX de ${nome} copiado.`); } catch { toast.error('Não consegui copiar. Tente de novo.'); }
  };

  const numero = (id: string, rotulo: string, valor: number, detalhe: string) => (
    <Card className="p-3" data-testid={`equipe-${id}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{rotulo}</p>
      <p className="mt-1 text-xl font-bold text-gray-900">{formatCurrencyBR(valor)}</p>
      <p className="text-xs text-gray-500">{detalhe}</p>
    </Card>
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {numero('a-pagar', 'A pagar agora', resumo.aPagar, (resumo.qtdAPagar > 0 ? `${resumo.qtdAPagar} cachê(s) de festas que já aconteceram` : 'nada vencido') + (resumo.qtdADefinir > 0 ? ` · ${resumo.qtdADefinir} a definir` : ''))}
        {numero('previsto', 'Previsto', resumo.previsto, 'festas que ainda vão acontecer')}
        {numero('pago-mes', 'Pago neste mês', resumo.pagoMes, 'cachês já pagos')}
      </div>

      {aguardando.length > 0 && (
        <Card className="border-amber-300 bg-amber-50 p-4 space-y-2" data-testid="equipe-aguardando">
          <p className="font-semibold text-amber-900">Aguardando reconfirmação ({aguardando.length})</p>
          <p className="text-sm text-amber-900">Estes recreadores estão em festas que já aconteceram, mas não estão confirmados (por exemplo, a data da festa mudou e eles ainda não confirmaram de novo). Por isso o cachê deles não aparece em &ldquo;A pagar&rdquo;. Peça para abrirem o app e confirmarem a festa.</p>
          <ul className="text-sm text-amber-900 list-disc pl-5">
            {aguardando.map(a => <li key={`${a.evento_id}-${a.profissional_id}`} data-testid="equipe-aguardando-linha"><strong>{a.nome}</strong> · {a.titulo} ({formatDateBR(a.data_evento)}{a.talento ? ` · ${a.talento}` : ''})</li>)}
          </ul>
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(ROTULO) as Filtro[]).map(f => (
          <button key={f} onClick={() => setFiltro(f)} aria-pressed={filtro === f}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${filtro === f ? 'bg-indigo-600 text-white' : 'bg-white text-gray-700 border border-gray-200'}`}>{ROTULO[f]}</button>
        ))}
        {filtro === 'pago' && (
          <select aria-label="Mês dos pagamentos" value={mes} onChange={e => setMes(e.target.value)} className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm">
            {meses.map(m => <option key={m} value={m}>{m.split('-').reverse().join('/')}</option>)}
          </select>
        )}
      </div>
      <p className="text-xs text-gray-500">
        {filtro === 'a_pagar' && 'O pagamento é feito no fim da festa. Se o recreador desistir, faltar ou a festa for cancelada, o cachê sai desta lista sozinho.'}
        {filtro === 'previsto' && 'Cachês de quem já confirmou festas que ainda vão acontecer. Só dá para marcar como pago a partir do dia da festa.'}
        {filtro === 'pago' && 'Histórico do que já foi pago no mês escolhido.'}
      </p>

      {grupos.length === 0 && (
        <Card className="p-6 text-center text-gray-600">
          <Wallet className="w-6 h-6 mx-auto mb-2 text-gray-400" aria-hidden />
          <p>{filtro === 'a_pagar' ? 'Nenhum cachê a pagar agora.' : filtro === 'previsto' ? 'Nenhum cachê previsto. Quando um recreador confirmar uma festa, ele aparece aqui.' : 'Nenhum pagamento neste mês.'}</p>
        </Card>
      )}

      <div className="grid gap-3 xl:grid-cols-2 items-start">
        {grupos.map(g => (
          <Card key={g.profissional_id} className="p-4 space-y-3" data-testid="equipe-recreador">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-gray-900">{g.nome}</p>
                <p className="text-sm text-gray-600">{ROTULO[filtro]}: <strong className="text-gray-900" data-testid="equipe-total">{formatCurrencyBR(g.total)}</strong>{g.qtdADefinir > 0 && <span className="text-amber-700"> + {g.qtdADefinir} a definir</span>} · {g.linhas.length} festa(s)</p>
              </div>
              <div className="flex gap-2">
                {g.pix_chave && <Button variant="secondary" size="sm" onClick={() => copiarPix(g.nome, g.pix_chave!)} title={`PIX: ${g.pix_chave}`}><Copy className="w-4 h-4" /> PIX</Button>}
                {!somenteLeitura && filtro === 'a_pagar' && g.linhas.filter(l => !semValor(l)).length > 1 && (
                  <Button size="sm" isLoading={ocupado} onClick={() => pagarTodos(g.linhas)}>Marcar todos pagos</Button>
                )}
              </div>
            </div>
            <ul className="divide-y divide-gray-100">
              {g.linhas.map(l => (
                <li key={l.evento_id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm" data-testid="equipe-linha">
                  <div>
                    <p className="font-medium text-gray-900">{l.titulo}</p>
                    <p className="text-gray-600">
                      {formatDateBR(l.data_evento)}{l.talento ? ` · ${l.talento}` : ''} · {semValor(l)
                        ? <strong className="text-amber-700" data-testid="equipe-a-definir">a definir (a combinar)</strong>
                        : formatCurrencyBR(totalLinha(l) ?? 0)}
                      {l.ajuste !== 0 && l.cache !== null && <span className="text-gray-500"> ({formatCurrencyBR(l.cache)} {l.ajuste > 0 ? '+' : '−'} {formatCurrencyBR(Math.abs(l.ajuste))})</span>}
                      {l.pago_em && <span className="text-emerald-700"> · pago em {formatDateBR(new Date(l.pago_em).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }))}</span>}
                    </p>
                    {l.observacao && <p className="text-xs text-gray-500">{l.observacao}</p>}
                    {!l.ativo && <p className="text-xs text-amber-700">Saiu da escala depois de pago.</p>}
                  </div>
                  {!somenteLeitura && (
                    <div className="flex gap-2">
                      {l.pago_em ? (
                        <Button variant="outline" size="sm" isLoading={ocupado} onClick={() => pagar(l, false)}>Desfazer</Button>
                      ) : (
                        <>
                          {l.a_combinar && !l.pago_em ? (
                            <Button variant={semValor(l) ? 'primary' : 'outline'} size="sm" onClick={() => setDefinindo(l)} aria-label={`Definir valor de ${l.nome} em ${l.titulo}`}>{semValor(l) ? 'Definir valor' : 'Mudar valor'}</Button>
                          ) : null}
                          {!semValor(l) && <Button variant="outline" size="sm" onClick={() => setAjustando(l)} aria-label={`Ajustar valor de ${l.nome} em ${l.titulo}`}>Ajustar</Button>}
                          {!semValor(l) && situacao(l, hoje) === 'a_pagar' && <Button size="sm" isLoading={ocupado} onClick={() => pagar(l, true)} aria-label={`Marcar como pago ${l.nome} em ${l.titulo}`}>Marcar pago</Button>}
                        </>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>

      <EquipeLista />

      {definindo && (
        <FormDefinir linha={definindo} onClose={() => setDefinindo(null)}
          onSalvar={async valor => {
            const ok = await chamar(() => supabase.rpc('cache_valor_definir', { p_evento: definindo.evento_id, p_profissional: definindo.profissional_id, p_valor: valor }), 'Valor definido.');
            if (ok) setDefinindo(null);
          }} />
      )}
      {ajustando && (
        <FormAjuste linha={ajustando} onClose={() => setAjustando(null)}
          onSalvar={async (ajuste, obs) => {
            const ok = await chamar(() => supabase.rpc('cache_pagamento_salvar', { p_evento: ajustando.evento_id, p_profissional: ajustando.profissional_id, p_ajuste: ajuste, p_obs: obs }), 'Valor ajustado.');
            if (ok) setAjustando(null);
          }} />
      )}
    </div>
  );
}

function FormDefinir({ linha, onClose, onSalvar }: { linha: LinhaCache; onClose: () => void; onSalvar: (valor: number | null) => void }) {
  const [valor, setValor] = useState(linha.cache !== null ? String(linha.cache).replace('.', ',') : '');
  const numero = Number(valor.replace(',', '.'));
  return (
    <Modal titulo={`Valor combinado com ${linha.nome}`} onClose={onClose}>
      <p className="text-sm text-gray-600">{linha.titulo} · {linha.talento ?? 'vaga'}. O cachê desta vaga ficou &ldquo;a combinar&rdquo;. Informe quanto combinou com {linha.nome}; ele passa a contar como a pagar a partir do dia da festa.</p>
      <Input id="def-valor" label="Cachê combinado (R$)" inputMode="decimal" placeholder="Ex.: 150" value={valor} onChange={e => setValor(e.target.value)} />
      <Button className="w-full" disabled={!(numero > 0 && numero <= 100000)} onClick={() => onSalvar(numero)}>Salvar valor</Button>
      {linha.cache !== null && <Button className="w-full" variant="outline" onClick={() => onSalvar(null)}>Voltar para &ldquo;a combinar&rdquo;</Button>}
    </Modal>
  );
}

function FormAjuste({ linha, onClose, onSalvar }: { linha: LinhaCache; onClose: () => void; onSalvar: (ajuste: number, obs: string) => void }) {
  const [valor, setValor] = useState(linha.ajuste ? String(linha.ajuste).replace('.', ',') : '');
  const [obs, setObs] = useState(linha.observacao ?? '');
  const ajuste = Number(valor.replace(',', '.')) || 0;
  const novo = (linha.cache ?? 0) + ajuste;
  return (
    <Modal titulo={`Ajustar cachê de ${linha.nome}`} onClose={onClose}>
      <p className="text-sm text-gray-600">{linha.titulo} · cachê combinado {formatCurrencyBR(linha.cache ?? 0)}. Use um número positivo para extra (transporte, hora a mais) e negativo para desconto.</p>
      <Input id="aj-valor" label="Ajuste (R$)" inputMode="decimal" placeholder="Ex.: 30 ou -20" value={valor} onChange={e => setValor(e.target.value)} />
      <Input id="aj-obs" label="Motivo (opcional)" maxLength={200} value={obs} onChange={e => setObs(e.target.value)} />
      <p className="text-sm font-semibold text-gray-900">Total a pagar: {formatCurrencyBR(novo)}</p>
      <Button className="w-full" disabled={novo < 0} onClick={() => onSalvar(ajuste, obs)}>Salvar ajuste</Button>
    </Modal>
  );
}
