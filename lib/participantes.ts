/** Uma linha de escala_do_evento (só o que a lista de participantes usa; nunca telefone, PIX ou valor). */
export interface LinhaEscala { convite_id: string; status: string; nome: string; especialidades: string[] | null; da_minha_equipe: boolean }

/** Separa quem está na escala de uma festa: confirmados, sem resposta e quem saiu/recusou. */
export function agruparParticipantes(linhas: LinhaEscala[]) {
  return {
    confirmados: linhas.filter(l => l.status === 'confirmado'),
    pendentes: linhas.filter(l => l.status === 'pendente'),
    sairam: linhas.filter(l => l.status !== 'confirmado' && l.status !== 'pendente'),
  };
}
