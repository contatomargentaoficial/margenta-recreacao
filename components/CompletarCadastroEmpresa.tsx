'use client';

import { useEffect, useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { DadosEmpresaCampos } from '@/components/DadosEmpresaCampos';
import { DADOS_EMPRESA_VAZIO, erroDadosEmpresa, type DadosEmpresa } from '@/lib/documentos';

/** Empresas cadastradas antes de existir CPF/CNPJ + endereço: aviso para completar (não bloqueia nada). */
export function CompletarCadastroEmpresa({ userId }: { userId: string }) {
  const [estado, setEstado] = useState<'carregando' | 'completo' | 'faltando'>('carregando');
  const [aberto, setAberto] = useState(false);
  const [dados, setDados] = useState<DadosEmpresa>(DADOS_EMPRESA_VAZIO);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let ativo = true;
    supabase.from('empresa_dados').select('empresa_id').eq('empresa_id', userId).maybeSingle()
      .then(({ data, error }) => {
        if (!ativo) return;
        // Erro de leitura não deve assustar a empresa com um aviso falso
        setEstado(error || data ? 'completo' : 'faltando');
      });
    return () => { ativo = false; };
  }, [userId]);

  if (estado !== 'faltando') return null;

  async function salvar(ev: React.FormEvent) {
    ev.preventDefault();
    const msg = erroDadosEmpresa(dados);
    if (msg) { setErro(msg); return; }
    setErro('');
    setSalvando(true);
    const { error } = await supabase.rpc('salvar_dados_empresa', {
      p_doc_tipo: dados.doc_tipo, p_documento: dados.documento, p_cep: dados.cep, p_logradouro: dados.logradouro,
      p_numero: dados.numero, p_complemento: dados.complemento, p_bairro: dados.bairro, p_cidade: dados.cidade, p_uf: dados.uf,
    });
    setSalvando(false);
    if (error) {
      setErro(/DOCUMENTO_JA_CADASTRADO/.test(error.message)
        ? 'Este CPF/CNPJ já está cadastrado em outra conta. Fale com o suporte Margenta.'
        : 'Não foi possível salvar. Confira os dados e tente de novo.');
      return;
    }
    toast.success('Cadastro completo. Obrigado!');
    setEstado('completo');
  }

  return (
    <section className="mb-4 rounded-2xl border border-indigo-200 bg-indigo-50 p-4" data-testid="completar-cadastro">
      <div className="flex items-start gap-3">
        <ClipboardCheck className="mt-0.5 h-5 w-5 shrink-0 text-indigo-700" />
        <div className="flex-1">
          <h2 className="font-bold text-indigo-900">Complete o cadastro da sua empresa</h2>
          <p className="text-sm text-indigo-800">Falta informar CNPJ ou CPF e o endereço. Leva 1 minuto e você continua usando o sistema normalmente.</p>
          {!aberto && <Button className="mt-3" onClick={() => setAberto(true)}>Completar agora</Button>}
        </div>
      </div>
      {aberto && (
        <form onSubmit={salvar} className="mt-4 space-y-4 rounded-xl bg-white p-4">
          <DadosEmpresaCampos valor={dados} onChange={setDados} />
          {erro && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-medium text-rose-700" role="alert">{erro}</p>}
          <Button type="submit" className="w-full" isLoading={salvando}>Salvar cadastro</Button>
        </form>
      )}
    </section>
  );
}
