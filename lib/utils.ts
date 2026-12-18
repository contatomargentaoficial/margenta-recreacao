import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDateBR(dateStr: string): string {
  const [year, month, day] = dateStr.split('-');
  return `${day}/${month}/${year}`;
}

export function formatTimeBR(timeStr: string): string {
  return timeStr.slice(0, 5);
}

export function formatCurrencyBR(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  }).format(value);
}

export function getStatusColor(status: string): string {
  switch (status) {
    case 'confirmado':
    case 'preenchido':
    case 'finalizado':
      return 'bg-green-100 text-green-800';
    case 'pendente':
    case 'aberto':
      return 'bg-yellow-100 text-yellow-800';
    case 'recusado':
    case 'cancelado':
      return 'bg-red-100 text-red-800';
    default:
      return 'bg-gray-100 text-gray-800';
  }
}

export function getStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    pendente: 'Pendente',
    confirmado: 'Confirmado',
    recusado: 'Recusado',
    aberto: 'Aberto',
    preenchido: 'Preenchido',
    cancelado: 'Cancelado',
    finalizado: 'Finalizado',
  };
  return labels[status] || status;
}

/** "sáb., 14/12" — dia da semana ajuda o recreador a encaixar na agenda. */
export function formatDiaSemanaBR(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dia = new Date(y, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'short' });
  return `${dia} ${formatDateBR(dateStr)}`;
}

/** Hoje no formato AAAA-MM-DD, no fuso de Brasília. */
export function hojeISO(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}

/** Abre o endereço no app de mapas do celular. */
export function linkMapa(endereco: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(endereco)}`;
}

/** Só os dígitos, com 55 na frente quando for número brasileiro sem DDI. */
export function telefoneWhatsApp(telefone: string | null | undefined): string | null {
  const dig = (telefone ?? '').replace(/\D/g, '');
  if (dig.length < 10) return null;
  return dig.length <= 11 ? `55${dig}` : dig;
}

/** Link do WhatsApp: com número abre a conversa; sem número abre para escolher o contato ou grupo. */
export function linkWhatsApp(texto: string, telefone?: string | null): string {
  const num = telefoneWhatsApp(telefone);
  return `https://wa.me/${num ?? ''}?text=${encodeURIComponent(texto)}`;
}

/** O evento ainda não passou? Considera festa que vira a meia-noite (fim <= início). */
/** O horário de término de hoje já passou? (hora de Brasília; festa que vira a noite só acaba no dia seguinte) */
export function eventoTerminouHoje(dataEvento: string, horaInicio: string, horaFim: string, agora: Date = new Date()): boolean {
  if (dataEvento !== hojeISO() || horaFim.slice(0, 5) <= horaInicio.slice(0, 5)) return false;
  const hhmm = agora.toLocaleTimeString('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false });
  return hhmm >= horaFim.slice(0, 5);
}

export function eventoAindaVale(dataEvento: string, horaInicio: string, horaFim: string): boolean {
  const hoje = hojeISO();
  if (dataEvento >= hoje) return true;
  const [y, m, d] = hoje.split('-').map(Number);
  const ontem = new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
  return dataEvento === ontem && horaFim.slice(0, 5) <= horaInicio.slice(0, 5);
}
