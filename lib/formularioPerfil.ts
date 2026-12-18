// Textos e campos do formulário "dados da festa" conforme o tipo (segmento) da festa.
// Sem imports de propósito: é lógica pura, testável com `node --test`.

export type PerfilFesta = 'infantil' | 'geral';

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Segmentos em que a festa é para crianças. Festa sem segmento informado segue como era (infantil).
const INFANTIS = ['aniversario', 'buffet infantil', 'dia das criancas', 'colonia de ferias', 'escola'];

export function perfilFesta(segmento: string | null | undefined): PerfilFesta {
  const s = semAcento(segmento ?? '');
  if (!s) return 'infantil';
  return INFANTIS.includes(s) ? 'infantil' : 'geral';
}

/** Mostra a seção "Seus filhos": festa infantil e a faixa etária escolhida não é de adultos. */
export function mostraFilhos(segmento: string | null | undefined, faixaEtaria: string): boolean {
  return perfilFesta(segmento) === 'infantil' && faixaEtaria !== 'Adultos';
}

/** Rótulo do campo "quantidade": crianças só em festa infantil. */
export function rotuloQuantidade(segmento: string | null | undefined, faixaEtaria = ''): string {
  return mostraFilhos(segmento, faixaEtaria) ? 'Quantas crianças?' : 'Quantas pessoas, aproximadamente?';
}

/** Versão curta para listas e cartões da empresa ("25 crianças" / "25 pessoas"). */
export function textoQuantidade(n: number, segmento: string | null | undefined, faixaEtaria?: string | null): string {
  const criancas = mostraFilhos(segmento, faixaEtaria ?? '');
  return `${n} ${criancas ? (n === 1 ? 'criança' : 'crianças') : (n === 1 ? 'pessoa' : 'pessoas')}`;
}

export function rotuloHomenageado(segmento: string | null | undefined): string {
  const s = semAcento(segmento ?? '');
  if (s === 'casamento') return 'Quem são os noivos?';
  if (s === 'formatura') return 'Quem se forma?';
  if (['evento corporativo', 'confraternizacao'].includes(s)) return 'Quem organiza o evento?';
  return 'Quem é o homenageado?';
}

export function placeholderImportante(segmento: string | null | undefined): string {
  return perfilFesta(segmento) === 'infantil'
    ? 'Ex.: as crianças bem entretidas, pouca bagunça, algo diferente...'
    : 'Ex.: todos participando, clima leve, um momento especial...';
}

/** O que pedimos e para quê (aviso de privacidade do formulário). */
export function avisoDados(segmento: string | null | undefined, faixaEtaria: string, empresa: string): string {
  if (mostraFilhos(segmento, faixaEtaria)) {
    return `Endereço, horários, tema e quantidade de crianças servem para planejar a festa; nomes, nascimento e gostos dos filhos servem para preparar as atividades e para lembrar de você no próximo aniversário. Tudo fica só com a ${empresa}. Nenhum campo é obrigatório.`;
  }
  return `Endereço, horários, tema e quantidade de pessoas servem para planejar a festa. Tudo fica só com a ${empresa}. Nenhum campo é obrigatório.`;
}

/** Trecho da mensagem de WhatsApp que lista o que o formulário pede. */
export function itensDoFormulario(segmento: string | null | undefined): string {
  return perfilFesta(segmento) === 'infantil'
    ? 'endereço, horários, tema, filhos e o que eles gostam'
    : 'endereço, horários, tema e número de pessoas';
}

export function descricaoColeta(segmento: string | null | undefined): string {
  return perfilFesta(segmento) === 'infantil'
    ? 'Filhos (nome, nascimento, o que gostam), endereço da festa, tema, homenageado, horários, quantidade de crianças, faixa etária e o que é importante para o cliente. CPF só se ele marcar o consentimento.'
    : 'Endereço da festa, tema, homenageado, horários, número de pessoas, faixa etária da festa e o que é importante para o cliente. Sem campos de filhos. CPF só se ele marcar o consentimento.';
}

export interface Atual { local?: string | null; horario?: string | null; horario_fim?: string | null; tema?: string | null; homenageado?: string | null; criancas?: number | null; idade?: string | null }

const hora = (h?: string | null) => (h ?? '').slice(0, 5);

/** Valores iniciais do formulário a partir do que já está cadastrado (o cliente só confere e corrige). */
export function valoresIniciais(a: Atual | null | undefined) {
  return {
    local: a?.local ?? '', horario: hora(a?.horario), horario_fim: hora(a?.horario_fim), tema: a?.tema ?? '',
    homenageado: a?.homenageado ?? '', criancas: a?.criancas == null ? '' : String(a.criancas), faixa_etaria: a?.idade ?? '',
  };
}

/** Só envia o que o cliente preencheu ou mudou: o que veio pronto e ficou igual não precisa voltar. */
export function soMudancas(atual: Record<string, string>, inicial: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(atual)) {
    const t = v.trim();
    if (t && t !== (inicial[k] ?? '').trim()) out[k] = t;
  }
  return out;
}
