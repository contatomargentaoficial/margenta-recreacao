/**
 * Atualização automática leve (sem Realtime, sem migração): refaz a busca a cada `intervalo` ms
 * enquanto a tela está visível e, ao voltar para a aba/janela, busca na hora. Aba escondida não consulta
 * o banco. As buscas continuam passando pelo RLS normal, então nada vaza entre empresas.
 * Funções puras (recebem document/timers) para poderem ser testadas sem navegador.
 */
export interface AmbienteAtualizacao {
  visivel: () => boolean;
  aoVoltar: (cb: () => void) => () => void;
  setIntervalo: (cb: () => void, ms: number) => unknown;
  limparIntervalo: (id: unknown) => void;
}

export const INTERVALO_PADRAO = 15000;

export function criarAtualizador(buscar: () => void | PromiseLike<unknown>, amb: AmbienteAtualizacao, intervalo = INTERVALO_PADRAO): () => void {
  let rodando = false;
  const rodar = () => {
    if (!amb.visivel() || rodando) return;
    rodando = true;
    Promise.resolve().then(buscar).catch(() => {}).finally(() => { rodando = false; });
  };
  const id = amb.setIntervalo(rodar, intervalo);
  const parar = amb.aoVoltar(rodar);
  return () => { amb.limparIntervalo(id); parar(); };
}

/** Endereço ?aba= correspondente ao estado do CRM (inverso de abaDoEndereco, mantém os links antigos válidos). */
export function abaParaEndereco(aba: string, sub: string, fin: string): string {
  if (aba === 'configuracao') return sub;
  if (aba === 'financeiro' && fin === 'painel') return 'painel';
  return aba;
}

/** Guarda um valor simples na sessão da aba do navegador (sobrevive ao F5; some ao fechar a aba). */
export function lerSalvo<T>(chave: string, padrao: T, storage?: Pick<Storage, 'getItem'>): T {
  try {
    const s = storage ?? (typeof window === 'undefined' ? undefined : window.sessionStorage);
    const bruto = s?.getItem(`margenta:${chave}`);
    return bruto == null ? padrao : (JSON.parse(bruto) as T);
  } catch { return padrao; }
}
export function gravarSalvo(chave: string, valor: unknown, storage?: Pick<Storage, 'setItem'>): void {
  try {
    const s = storage ?? (typeof window === 'undefined' ? undefined : window.sessionStorage);
    s?.setItem(`margenta:${chave}`, JSON.stringify(valor));
  } catch { /* storage cheio ou bloqueado: segue sem guardar */ }
}
