'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { Sobreposicao } from '@/components/ui/Sobreposicao';
import { DadosEmpresaCampos } from '@/components/DadosEmpresaCampos';
import { ConsentimentoDados } from '@/components/ConsentimentoDados';
import { PixCampos, PIX_FORM_VAZIO, erroPix, type PixForm } from '@/components/crm/PixCampos';
import { DADOS_EMPRESA_VAZIO, erroDadosEmpresa, type DadosEmpresa } from '@/lib/documentos';
import { VERSAO_CONSENTIMENTO_DADOS } from '@/lib/lgpd';
import { mensagemErroCrm } from '@/lib/crm';

const CHAVE_ADIADO = 'margenta_cadastro_adiado';

/**
 * Popup do primeiro acesso: a empresa se cadastra só com nome, e-mail e senha (ou Google).
 * Aqui pedimos o restante (CPF/CNPJ, endereço, Pix) e o consentimento sobre esses dados.
 * Vale também para empresas antigas, que ainda não deram o consentimento. "Depois" fecha só nesta visita.
 */
export function CompletarCadastroEmpresa({ userId, onSalvo }: { userId: string; onSalvo?: () => void }) {
  // faltaDados: nem CPF/CNPJ cadastrado; faltaConsentimento: tem dados de antes, mas sem aceite
  const [estado, setEstado] = useState<'carregando' | 'completo' | 'faltaDados' | 'faltaConsentimento'>('carregando');
  const [adiado, setAdiado] = useState(() => { try { return sessionStorage.getItem(CHAVE_ADIADO) === '1'; } catch { return false; } });
  const [dados, setDados] = useState<DadosEmpresa>(DADOS_EMPRESA_VAZIO);
  const [pix, setPix] = useState<PixForm>(PIX_FORM_VAZIO);
  const [aceito, setAceito] = useState(false);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let ativo = true;
    supabase.from('empresa_dados').select('empresa_id, consentimento_em').eq('empresa_id', userId).maybeSingle()
      .then(({ data, error }) => {
        if (!ativo) return;
        // Erro de leitura não deve assustar a empresa com um popup falso
        setEstado(error ? 'completo' : !data ? 'faltaDados' : data.consentimento_em ? 'completo' : 'faltaConsentimento');
      });
    return () => { ativo = false; };
  }, [userId]);

  if (estado === 'carregando' || estado === 'completo' || adiado) return null;

  const depois = () => {
    try { sessionStorage.setItem(CHAVE_ADIADO, '1'); } catch { /* ok */ }
    setAdiado(true);
  };

  async function salvar(ev: React.FormEvent) {
    ev.preventDefault();
    setErro('');
    if (estado === 'faltaDados') {
      const msg = erroDadosEmpresa(dados) || erroPix(pix);
      if (msg) { setErro(msg); return; }
    }
    if (!aceito) { setErro('Para guardar seus dados, marque a caixa de consentimento.'); return; }
    setSalvando(true);
    const { error } = estado === 'faltaDados'
      ? await supabase.rpc('salvar_cadastro_empresa', {
        p_doc_tipo: dados.doc_tipo, p_documento: dados.documento, p_cep: dados.cep, p_logradouro: dados.logradouro,
        p_numero: dados.numero, p_complemento: dados.complemento, p_bairro: dados.bairro, p_cidade: dados.cidade, p_uf: dados.uf,
        p_consentimento_versao: VERSAO_CONSENTIMENTO_DADOS,
      })
      : await supabase.rpc('registrar_consentimento_empresa', { p_versao: VERSAO_CONSENTIMENTO_DADOS });
    if (error) {
      setSalvando(false);
      setErro(/DOCUMENTO_JA_CADASTRADO/.test(error.message)
        ? 'Este CPF/CNPJ já está cadastrado em outra conta. Fale com o suporte Margenta.'
        : 'Não foi possível salvar. Confira os dados e tente de novo.');
      return;
    }
    if (estado === 'faltaDados' && pix.chave.trim()) {
      const { error: erroDoPix } = await supabase.from('crm_pix').upsert({
        empresa_id: userId, chave: pix.chave.trim(), nome: pix.nome.trim(), cidade: pix.cidade.trim(), atualizado_em: new Date().toISOString(),
      });
      if (erroDoPix) toast.error(mensagemErroCrm(erroDoPix, 'Cadastro salvo, mas o Pix não. Cadastre em Configuração.'));
    }
    setSalvando(false);
    toast.success('Cadastro completo. Obrigado!');
    setEstado('completo');
    onSalvo?.();
  }

  return (
    <Sobreposicao onClose={depois} className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="titulo-completar">
      <form onSubmit={salvar} className="my-8 w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-xl" data-testid="completar-cadastro">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="titulo-completar" className="text-lg font-bold text-gray-900">Bem-vindo! Complete o cadastro da sua empresa</h2>
            <p className="text-sm text-gray-600">
              {estado === 'faltaDados'
                ? 'Falta informar CNPJ ou CPF, o endereço e, se quiser, seu Pix para receber o sinal dos clientes. Leva 1 minuto.'
                : 'Seus dados já estão guardados. Falta só confirmar o consentimento abaixo.'}
            </p>
          </div>
          <button type="button" onClick={depois} aria-label="Preencher depois" className="rounded-lg p-1 hover:bg-indigo-50"><X className="h-5 w-5 text-indigo-600" /></button>
        </div>

        {estado === 'faltaDados' && (
          <>
            <DadosEmpresaCampos valor={dados} onChange={setDados} />
            <div>
              <h3 className="mb-1 text-sm font-bold text-gray-900">Seu Pix para receber (opcional)</h3>
              <p className="mb-2 text-xs text-gray-600">Quando o cliente aceita o orçamento, ele vê o sinal com o Pix copia e cola. O dinheiro vai direto para a sua conta.</p>
              <PixCampos valor={pix} onChange={setPix} somenteLeitura={false} />
            </div>
          </>
        )}

        <ConsentimentoDados marcado={aceito} onChange={setAceito} />
        {erro && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-medium text-rose-700" role="alert">{erro}</p>}
        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <Button type="submit" className="flex-1" isLoading={salvando} data-testid="completar-salvar">Salvar cadastro</Button>
          <Button type="button" variant="outline" className="flex-1" onClick={depois} data-testid="completar-depois">Preencher depois</Button>
        </div>
      </form>
    </Sobreposicao>
  );
}
