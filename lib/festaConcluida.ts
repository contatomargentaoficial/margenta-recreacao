/**
 * Festa concluída = já passou do fim: dia anterior a hoje, ou hoje com a hora de fim vencida.
 * Se a hora de fim é menor ou igual à de início, a festa termina depois da meia-noite: só conta como concluída no dia seguinte.
 * `hoje` (AAAA-MM-DD) e `agora` (HH:MM) no fuso de Brasília.
 */
export function festaConcluida(f: { data_evento: string; hora_inicio: string; hora_fim: string }, hoje: string, agora: string): boolean {
  if (f.data_evento < hoje) return true;
  if (f.data_evento > hoje) return false;
  const ini = f.hora_inicio.slice(0, 5), fim = f.hora_fim.slice(0, 5);
  return fim > ini && fim <= agora;
}

export function agoraBR(): { hoje: string; hora: string } {
  const d = new Date();
  return {
    hoje: d.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }),
    hora: d.toLocaleTimeString('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }),
  };
}
