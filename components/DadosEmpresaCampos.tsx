'use client';

import { useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/Input';
import { cn } from '@/lib/utils';
import {
  buscarCEP, mascararCEP, mascararDocumento, soDigitos, validarCEP, validarDocumento,
  type DadosEmpresa, type TipoDocumento,
} from '@/lib/documentos';

/** CPF/CNPJ (a empresa escolhe um) + endereço com CEP que preenche rua, bairro, cidade e UF sozinho. */
export function DadosEmpresaCampos({ valor, onChange }: { valor: DadosEmpresa; onChange: (v: DadosEmpresa) => void }) {
  // Resultado da última consulta: vale só enquanto o CEP digitado for o mesmo (sem setState direto no efeito)
  const [consulta, setConsulta] = useState<{ cep: string; aviso: string }>({ cep: '', aviso: '' });
  const [tocouDoc, setTocouDoc] = useState(false);
  const ultimo = useRef(valor);
  useEffect(() => { ultimo.current = valor; });
  const set = (parcial: Partial<DadosEmpresa>) => onChange({ ...ultimo.current, ...parcial });
  const buscando = validarCEP(valor.cep) && consulta.cep !== valor.cep;
  const avisoCep = consulta.cep === valor.cep ? consulta.aviso : '';

  // Consulta o ViaCEP quando o CEP completa (8 números)
  useEffect(() => {
    if (!validarCEP(valor.cep)) return;
    const cep = valor.cep;
    const ctrl = new AbortController();
    buscarCEP(cep, ctrl.signal)
      .then((e) => {
        if (!e) { setConsulta({ cep, aviso: 'CEP não encontrado. Confira ou preencha o endereço abaixo.' }); return; }
        setConsulta({ cep, aviso: '' });
        set({ logradouro: e.logradouro || ultimo.current.logradouro, bairro: e.bairro || ultimo.current.bairro, cidade: e.cidade, uf: e.uf });
      })
      .catch((err) => { if (err?.name !== 'AbortError') setConsulta({ cep, aviso: 'Não consegui buscar o CEP agora. Preencha o endereço abaixo.' }); });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só quando o CEP muda
  }, [valor.cep]);

  const docRotulo = valor.doc_tipo === 'cpf' ? 'CPF' : 'CNPJ';
  const docErro = tocouDoc && valor.documento && !validarDocumento(valor.doc_tipo, valor.documento) ? `${docRotulo} inválido. Confira os números.` : undefined;

  return (
    <div className="space-y-4" data-testid="dados-empresa">
      <fieldset>
        <legend className="block text-sm font-semibold text-gray-700 mb-2">A empresa é registrada com</legend>
        <div className="grid grid-cols-2 gap-2">
          {(['cnpj', 'cpf'] as TipoDocumento[]).map((t) => (
            <label
              key={t}
              className={cn(
                'flex items-center justify-center rounded-xl border-2 p-2.5 text-sm font-semibold cursor-pointer transition-colors',
                valor.doc_tipo === t ? 'border-indigo-600 bg-indigo-50 text-indigo-800' : 'border-gray-200 text-gray-700 hover:border-gray-300'
              )}
            >
              <input type="radio" name="doc_tipo" className="sr-only" checked={valor.doc_tipo === t}
                onChange={() => { setTocouDoc(false); set({ doc_tipo: t, documento: '' }); }} />
              {t === 'cnpj' ? 'CNPJ (empresa)' : 'CPF (pessoa física)'}
            </label>
          ))}
        </div>
      </fieldset>
      <Input
        id="documento" label={docRotulo} inputMode="numeric" required autoComplete="off"
        placeholder={valor.doc_tipo === 'cpf' ? '000.000.000-00' : '00.000.000/0000-00'}
        value={mascararDocumento(valor.doc_tipo, valor.documento)}
        onChange={(e) => set({ documento: soDigitos(e.target.value).slice(0, valor.doc_tipo === 'cpf' ? 11 : 14) })}
        onBlur={() => setTocouDoc(true)}
        error={docErro}
      />
      <p className="-mt-2 text-xs text-gray-500">Só a Margenta e você veem esse número. Ele não aparece para recreadores nem para outras empresas.</p>

      <Input
        id="cep" label="CEP" inputMode="numeric" required autoComplete="postal-code" placeholder="00000-000"
        value={mascararCEP(valor.cep)} onChange={(e) => set({ cep: soDigitos(e.target.value).slice(0, 8) })}
      />
      {buscando && <p className="-mt-2 text-xs text-gray-500" role="status">Buscando endereço…</p>}
      {avisoCep && <p className="-mt-2 text-xs text-amber-700" role="status">{avisoCep}</p>}
      <Input id="logradouro" label="Rua / Avenida" required autoComplete="address-line1" value={valor.logradouro} onChange={(e) => set({ logradouro: e.target.value })} maxLength={200} />
      <div className="grid grid-cols-2 gap-3">
        <Input id="numero" label="Número" required autoComplete="off" value={valor.numero} onChange={(e) => set({ numero: e.target.value })} maxLength={20} />
        <Input id="complemento" label="Complemento" value={valor.complemento} onChange={(e) => set({ complemento: e.target.value })} maxLength={100} />
      </div>
      <Input id="bairro" label="Bairro" value={valor.bairro} onChange={(e) => set({ bairro: e.target.value })} maxLength={100} />
      <div className="grid grid-cols-[1fr_5rem] gap-3">
        <Input id="cidade" label="Cidade" required autoComplete="address-level2" value={valor.cidade} onChange={(e) => set({ cidade: e.target.value })} maxLength={100} />
        <Input id="uf" label="UF" required autoComplete="address-level1" value={valor.uf} onChange={(e) => set({ uf: e.target.value.toUpperCase().slice(0, 2) })} maxLength={2} />
      </div>
    </div>
  );
}
