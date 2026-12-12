/**
 * Gera o "PIX copia e cola" (BR Code estático, padrão do Banco Central) para a chave da Margenta.
 * Padrões abaixo; podem ser trocados por variáveis na Vercel:
 *   NEXT_PUBLIC_PIX_CHAVE   chave PIX que recebe (e-mail, telefone +55..., CPF ou aleatória)
 *   NEXT_PUBLIC_PIX_NOME    nome do recebedor, como aparece no banco
 *   NEXT_PUBLIC_PIX_CIDADE  cidade do recebedor
 */
export const PIX_CHAVE = process.env.NEXT_PUBLIC_PIX_CHAVE || 'recmargenta@margenta.com.br';
export const PIX_NOME = process.env.NEXT_PUBLIC_PIX_NOME || 'Leandro Routh';
export const PIX_CIDADE = process.env.NEXT_PUBLIC_PIX_CIDADE || 'Jundiai';

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

function campo(id: string, valor: string) {
  return id + String(valor.length).padStart(2, '0') + valor;
}

export function crc16(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** txid: até 25 letras/números; identifica o pagamento no extrato (usamos parte do id da empresa). */
export function pixCopiaECola(opts: { chave: string; nome: string; cidade: string; valor: number; txid?: string }): string {
  const txid = (opts.txid ?? '***').replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***';
  const conta = campo('00', 'br.gov.bcb.pix') + campo('01', opts.chave.trim());
  const semCrc =
    campo('00', '01') +
    campo('26', conta) +
    campo('52', '0000') +
    campo('53', '986') +
    campo('54', opts.valor.toFixed(2)) +
    campo('58', 'BR') +
    campo('59', semAcento(opts.nome).slice(0, 25)) +
    campo('60', semAcento(opts.cidade).slice(0, 15)) +
    campo('62', campo('05', txid)) +
    '6304';
  return semCrc + crc16(semCrc);
}
