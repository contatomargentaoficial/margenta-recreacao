import { supabase } from '@/lib/supabase';
import { calcularLembretes, CLIENTE_COLUNAS, NEGOCIO_COLUNAS, type Cliente, type Lembrete, type Negocio } from '@/lib/crm';
import { lembretesOrcamento, RESUMO_COLUNAS, type ResumoOrcamento } from '@/lib/orcamento';
import { PARCELA_COLUNAS, lembretesParcelas, type Parcela } from '@/lib/parcelas';
import { CHECKLIST_COLUNAS, lembretesChecklist, type ItemChecklist } from '@/lib/checklist';
import { lembretesCache, normalizarLinhas, type LinhaCache } from '@/lib/equipe';
import { FORM_COLUNAS, lembretesFormularios, type Formulario } from '@/lib/formularios';
import { hojeISO } from '@/lib/utils';
import type { Lidas } from '@/lib/lembretesVistos';

/** Junta todos os lembretes da empresa, do mais urgente ao menos. */
export function juntarLembretes(clientes: Cliente[], negocios: Negocio[], resumos: ResumoOrcamento[], parcelas: Parcela[], checklist: ItemChecklist[], caches: LinhaCache[], formularios: Formulario[] = []): Lembrete[] {
  const hoje = hojeISO();
  return [
    ...calcularLembretes(clientes, negocios, hoje), ...lembretesOrcamento(clientes, negocios, resumos),
    ...lembretesParcelas(clientes, negocios, parcelas, hoje), ...lembretesChecklist(clientes, negocios, checklist, hoje),
    ...lembretesCache(caches), ...lembretesFormularios(clientes, negocios, formularios, hoje),
  ].sort((a, b) => a.urgencia - b.urgencia);
}

/** Carrega do banco o que é preciso e devolve os lembretes (para telas que não carregam o CRM inteiro). */
export async function carregarLembretes(): Promise<Lembrete[]> {
  const [c, n, o, p, ch, eq, fo] = await Promise.all([
    supabase.from('crm_clientes').select(CLIENTE_COLUNAS).limit(5000),
    supabase.from('crm_negocios').select(NEGOCIO_COLUNAS).limit(10000),
    supabase.from('crm_orcamentos').select(RESUMO_COLUNAS).limit(10000),
    supabase.from('crm_parcelas').select(PARCELA_COLUNAS).limit(20000),
    supabase.from('crm_checklist').select(CHECKLIST_COLUNAS).limit(20000),
    supabase.rpc('equipe_a_pagar'),
    supabase.from('crm_formularios').select(FORM_COLUNAS).limit(20000),
  ]);
  return juntarLembretes((c.data ?? []) as Cliente[], (n.data ?? []) as unknown as Negocio[], (o.data ?? []) as ResumoOrcamento[],
    (p.data ?? []) as Parcela[], (ch.data ?? []) as ItemChecklist[], normalizarLinhas(eq.data), (fo.data ?? []) as Formulario[]);
}

export async function lerLidas(): Promise<Lidas> {
  const { data } = await supabase.from('crm_notificacoes_lidas').select('chave, lido_em').limit(5000);
  const out: Lidas = {};
  for (const r of (data ?? []) as { chave: string; lido_em: string }[]) out[r.chave] = new Date(r.lido_em).getTime();
  return out;
}

export async function marcarLidas(empresaId: string, chaves: string[]) {
  if (chaves.length === 0) return;
  await supabase.from('crm_notificacoes_lidas').upsert(chaves.map(chave => ({ empresa_id: empresaId, chave, lido_em: new Date().toISOString() })), { onConflict: 'empresa_id,chave' });
}

/** Apaga o "lido" de lembretes que já não existem (a situação se resolveu) e têm mais de 7 dias. */
export async function podarLidas(lidas: Lidas, atuais: Lembrete[], agora: number) {
  const vivos = new Set(atuais.map(l => l.chave));
  const velhas = Object.keys(lidas).filter(k => !vivos.has(k) && agora - lidas[k] > 7 * 86_400_000);
  if (velhas.length) await supabase.from('crm_notificacoes_lidas').delete().in('chave', velhas);
}
