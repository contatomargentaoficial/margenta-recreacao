'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, Check } from 'lucide-react';
import type { Lembrete } from '@/lib/crm';
import { carregarLembretes, lerLidas, marcarLidas, podarLidas } from '@/lib/notificacoes';
import { ativarAvisos, estadoAvisos, type EstadoAvisos } from '@/lib/push';
import { destinoDoLembrete, lembretesVisiveis, type Lidas } from '@/lib/lembretesVistos';

const PONTO: Record<Lembrete['tipo'], string> = {
  pedido: 'bg-orange-500', orcamento: 'bg-cyan-500', parcela: 'bg-rose-500', festa: 'bg-teal-500', sinal: 'bg-amber-500', saldo: 'bg-rose-500',
  followup: 'bg-rose-500', parado: 'bg-gray-400', recontratar: 'bg-emerald-500', cache: 'bg-indigo-500', escala: 'bg-amber-500', formulario: 'bg-pink-500',
};

/**
 * Sininho do topo: lembretes da empresa (sinal, saldo, parcelas, festa chegando, pedido novo...) com contador de não lidos.
 * Clicar leva até o item e marca como lido (guardado no banco, vale em todos os aparelhos). Lido some depois de 24 horas.
 * `lembretes` pronto: usa esses (CRM, que já carregou tudo). Sem ele: carrega sozinho (outras telas da empresa).
 * `abrir`: o que fazer ao clicar quando a tela já é o CRM; sem ele, navega para o CRM.
 */
export function NotificacoesSino({ empresaId, lembretes, abrir }: {
  empresaId: string; lembretes?: Lembrete[]; abrir?: (destino: { aba: 'funil' | 'equipe'; negocioId?: string }) => void;
}) {
  const router = useRouter();
  const [proprios, setProprios] = useState<Lembrete[]>([]);
  const [lidas, setLidas] = useState<Lidas>({});
  const [lidasProntas, setLidasProntas] = useState(false);
  const [aberto, setAberto] = useState(false);
  const [agora] = useState(() => Date.now());
  const [avisos, setAvisos] = useState<EstadoAvisos>('indisponivel');
  const caixa = useRef<HTMLDivElement>(null);
  const relogio = useRef(Date.now);
  const todos = lembretes ?? proprios;

  useEffect(() => {
    let vivo = true;
    lerLidas().then(l => { if (vivo) { setLidas(l); setLidasProntas(true); } });
    return () => { vivo = false; };
  }, []);
  useEffect(() => {
    if (lembretes) return;
    let vivo = true;
    carregarLembretes().then(l => { if (vivo) setProprios(l); });
    return () => { vivo = false; };
  }, [lembretes]);
  // Limpa o "lido" de lembretes que já se resolveram. Só quando a lista de lembretes já chegou (não vazia),
  // para nunca apagar por engano enquanto ainda está carregando; roda uma vez por abertura da tela.
  const podou = useRef(false);
  useEffect(() => {
    if (podou.current || !lidasProntas || todos.length === 0) return;
    podou.current = true;
    void podarLidas(lidas, todos, agora);
  }, [lidasProntas, lidas, todos, agora]);

  useEffect(() => {
    if (!aberto) return;
    let vivo = true;
    estadoAvisos().then(e => { if (vivo) setAvisos(e); }).catch(() => {});
    return () => { vivo = false; };
  }, [aberto]);
  const ligarAvisos = async () => { try { setAvisos(await ativarAvisos()); } catch { setAvisos('desligado'); } };

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false); };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', tecla);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', tecla); };
  }, [aberto]);

  const visiveis = useMemo(() => lembretesVisiveis(todos, lidas, agora), [todos, lidas, agora]);
  const naoLidos = visiveis.filter(l => lidas[l.chave] === undefined).length;

  const ler = (chaves: string[]) => {
    const t = relogio.current();
    setLidas(v => { const n = { ...v }; for (const c of chaves) if (n[c] === undefined) n[c] = t; return n; });
    void marcarLidas(empresaId, chaves.filter(c => lidas[c] === undefined));
  };
  const clicar = (l: Lembrete) => {
    ler([l.chave]);
    setAberto(false);
    const d = destinoDoLembrete(l);
    if (abrir) abrir(d);
    else router.push(`/proprietario/crm?aba=${d.aba}${d.negocioId ? `&negocio=${d.negocioId}` : ''}`);
  };

  return (
    <div className="relative" ref={caixa}>
      <button type="button" onClick={() => setAberto(a => !a)} data-testid="sino" aria-expanded={aberto}
        aria-label={naoLidos ? `Notificações: ${naoLidos} não lida${naoLidos > 1 ? 's' : ''}` : 'Notificações'} title="Notificações"
        className="relative inline-flex items-center rounded-md p-2 hover:bg-white/10">
        <Bell className="w-5 h-5" aria-hidden />
        {naoLidos > 0 && (
          <span data-testid="sino-contador" className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1 text-[11px] font-bold leading-none text-indigo-700">
            {naoLidos > 9 ? '9+' : naoLidos}
          </span>
        )}
      </button>
      {aberto && (
        <div data-testid="sino-painel" role="dialog" aria-label="Notificações"
          className="fixed inset-x-3 top-16 z-50 max-h-[75vh] overflow-y-auto rounded-xl border border-gray-200 bg-white text-gray-900 shadow-2xl sm:absolute sm:inset-x-auto sm:left-0 sm:right-auto sm:top-full sm:mt-2 sm:w-[26rem]">
          <div className="flex items-center justify-between border-b border-gray-100 px-4 py-2.5">
            <p className="text-sm font-bold">Notificações{naoLidos ? ` · ${naoLidos} nova${naoLidos > 1 ? 's' : ''}` : ''}</p>
            {naoLidos > 0 && (
              <button type="button" onClick={() => ler(visiveis.map(l => l.chave))} data-testid="sino-marcar-todas" className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline">
                <Check className="w-3.5 h-3.5" aria-hidden />Marcar todas como lidas
              </button>
            )}
          </div>
          {visiveis.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-gray-600">Nada pendente por aqui. Avisamos de pedido novo, sinal sem pagar, saldo e parcelas a receber, cachê a pagar, follow-up, orçamento parado e festa chegando.</p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {visiveis.map(l => {
                const lida = lidas[l.chave] !== undefined;
                return (
                  <li key={l.chave}>
                    <button type="button" onClick={() => clicar(l)} data-testid="lembrete" data-lido={lida ? 'sim' : 'nao'}
                      className={`flex w-full items-start gap-3 px-4 py-3 text-left text-sm hover:bg-gray-50 ${lida ? 'text-gray-500' : 'font-medium text-gray-900'}`}>
                      <span aria-hidden className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${lida ? 'bg-gray-300' : PONTO[l.tipo]}`} />
                      <span>{l.texto}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {avisos === 'desligado' && (
            <button type="button" onClick={ligarAvisos} data-testid="sino-ligar-avisos" className="w-full border-t border-gray-100 px-4 py-3 text-left text-sm font-semibold text-indigo-700 hover:bg-gray-50">
              Receber aviso no celular quando o cliente aceitar o orçamento
            </button>
          )}
          {avisos === 'precisa_instalar' && <p className="border-t border-gray-100 px-4 py-3 text-xs text-gray-600">Para receber aviso no iPhone, adicione o app à tela de início.</p>}
        </div>
      )}
    </div>
  );
}
