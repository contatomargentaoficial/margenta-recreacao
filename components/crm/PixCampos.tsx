'use client';

const campo = 'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900';

export interface PixForm { chave: string; nome: string; cidade: string }
export const PIX_FORM_VAZIO: PixForm = { chave: '', nome: '', cidade: '' };

/** null = tudo vazio (sem Pix); texto = erro (preencheu só parte). */
export function erroPix(f: PixForm): string | null {
  const preenchidos = [f.chave, f.nome, f.cidade].filter(x => x.trim()).length;
  if (preenchidos === 0 || preenchidos === 3) return null;
  return 'Para cadastrar o Pix, preencha a chave, o nome e a cidade (ou deixe os três em branco).';
}

/** Campos do Pix da empresa: o cliente paga direto na conta dela. O sistema não recebe nem guarda dinheiro. */
export function PixCampos({ valor, onChange, somenteLeitura }: { valor: PixForm; onChange: (v: PixForm) => void; somenteLeitura: boolean }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3" data-testid="pix-campos">
      <div className="sm:col-span-3">
        <label htmlFor="pix-chave" className="mb-1 block text-sm font-semibold text-gray-700">Chave Pix (CPF, CNPJ, e-mail, telefone ou aleatória)</label>
        <input id="pix-chave" className={campo} maxLength={77} disabled={somenteLeitura} value={valor.chave} onChange={e => onChange({ ...valor, chave: e.target.value })} />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="pix-nome" className="mb-1 block text-sm font-semibold text-gray-700">Nome como aparece no banco</label>
        <input id="pix-nome" className={campo} maxLength={25} disabled={somenteLeitura} value={valor.nome} onChange={e => onChange({ ...valor, nome: e.target.value })} />
      </div>
      <div>
        <label htmlFor="pix-cidade" className="mb-1 block text-sm font-semibold text-gray-700">Cidade</label>
        <input id="pix-cidade" className={campo} maxLength={15} disabled={somenteLeitura} value={valor.cidade} onChange={e => onChange({ ...valor, cidade: e.target.value })} />
      </div>
    </div>
  );
}
