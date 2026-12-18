'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Download, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { apagarDadosCadastraisEmpresa, baixarMeusDados, excluirMinhaConta } from '@/lib/lgpd';
import { Button } from '@/components/ui/Button';

/** Direitos do titular (LGPD): ver/baixar os próprios dados e excluir a conta. */
export function MeusDados({ tipo }: { tipo: 'recreador' | 'proprietario' | 'coordenador' }) {
  const router = useRouter();
  const [confirmando, setConfirmando] = useState(false);
  const [texto, setTexto] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [apagandoDados, setApagandoDados] = useState(false);

  const apagarDados = async () => {
    if (!confirm('Apagar seu CPF/CNPJ, endereço, Pix e o consentimento? A conta e os eventos continuam. Vamos pedir os dados de novo no próximo acesso.')) return;
    setApagandoDados(true);
    try {
      await apagarDadosCadastraisEmpresa();
      toast.success('Dados cadastrais apagados.');
      window.location.reload();
    } catch {
      toast.error('Não foi possível apagar os dados agora. Tente de novo.');
    } finally {
      setApagandoDados(false);
    }
  };

  const baixar = async () => {
    try { await baixarMeusDados(); } catch { toast.error('Não foi possível baixar seus dados. Tente de novo.'); }
  };
  const excluir = async () => {
    setOcupado(true);
    try {
      await excluirMinhaConta();
      router.replace('/');
    } catch {
      setOcupado(false);
      toast.error('Não foi possível excluir a conta. Tente de novo ou escreva para o e-mail de privacidade.');
    }
  };

  return (
    <section className="space-y-3 rounded-xl border border-gray-200 p-4" data-testid="meus-dados">
      <h2 className="font-bold text-gray-900">Meus dados e privacidade</h2>
      <p className="text-xs text-gray-600">
        {tipo === 'recreador'
          ? 'Guardamos seu nome, e-mail, WhatsApp, PIX (se informou), talentos, foto, documentos e as respostas aos convites. '
          : tipo === 'coordenador'
          ? 'Guardamos seu nome, seu e-mail e o registro das escalas que você fez para a empresa. '
          : 'Guardamos seu nome, o da empresa, e-mail, eventos, equipe, pagamentos registrados e a situação da assinatura. '}
        Veja os detalhes na <a href="/privacidade" target="_blank" className="underline">Política de Privacidade</a>.
      </p>
      {tipo !== 'coordenador' && <Button variant="secondary" className="w-full" onClick={baixar}><Download className="mr-2 h-4 w-4" /> Baixar meus dados</Button>}
      {tipo === 'proprietario' && (
        <Button variant="secondary" className="w-full" onClick={apagarDados} isLoading={apagandoDados} data-testid="apagar-dados-cadastrais">
          <Trash2 className="mr-2 h-4 w-4" /> Apagar meus dados cadastrais
        </Button>
      )}
      {!confirmando ? (
        <button type="button" onClick={() => setConfirmando(true)} data-testid="excluir-conta"
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-200 px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-50">
          <Trash2 className="h-4 w-4" /> Excluir minha conta
        </button>
      ) : (
        <div className="space-y-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-900" role="alert">
          <p className="font-semibold">Isso apaga tudo e não dá para desfazer.</p>
          <p className="text-xs">
            {tipo === 'recreador'
              ? 'Seu perfil, foto, documentos, avaliações e convites serão apagados. Você sai das equipes.'
              : tipo === 'coordenador'
              ? 'Seu acesso de coordenador e sua conta serão apagados. A empresa mantém o registro das escalas, sem a ligação com a sua conta.'
              : 'Sua empresa, os eventos, as escalas, os pagamentos registrados e a assinatura serão apagados. Os recreadores continuam com a conta deles.'}
          </p>
          <label className="block text-xs">Digite EXCLUIR para confirmar
            <input value={texto} onChange={e => setTexto(e.target.value)} data-testid="confirmar-exclusao"
              className="mt-1 w-full rounded-lg border border-rose-200 bg-white p-2 text-sm text-gray-900" />
          </label>
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => { setConfirmando(false); setTexto(''); }}>Cancelar</Button>
            <Button className="flex-1 bg-rose-600 hover:bg-rose-700" disabled={texto.trim().toUpperCase() !== 'EXCLUIR'} isLoading={ocupado} onClick={excluir} data-testid="confirmar-excluir-conta">
              Excluir de vez
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
