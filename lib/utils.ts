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
