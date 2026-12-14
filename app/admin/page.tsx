'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, RefreshCw, LogOut, CheckCircle, Ban } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { sair } from '@/lib/auth';
import { Button } from '@/components/ui/Button';
import { formatDateBR } from '@/lib/utils';
import { toast } from 'sonner';
import { AdminDocumentos } from '@/components/AdminDocumentos';
import { AdminContas } from '@/components/AdminContas';
import { HistoricoPagamentos } from '@/components/HistoricoPagamentos';
import { mascararDocumento, type TipoDocumento } from '@/lib/documentos';

interface DadosLinha { empresa_id: string; doc_tipo: TipoDocumento; documento: string; cidade: string; uf: string; bairro: string | null }

interface Linha {
  empresa_id: string;
  empresa_nome: string | null;
  responsavel: string;
  email: string;
  status: 'teste' | 'ativa' | 'atrasada' | 'cancelada';
  valor: number;
  eventos_criados: number;
  proximo_vencimento: string | null;
  atrasada_desde: string | null;
  pagamento_informado_em: string | null;
}

const ROTULO: Record<Linha['status'], { texto: string; cor: string }> = {
  teste: { texto: 'Teste', cor: 'bg-gray-100 text-gray-800' },
  ativa: { texto: 'Ativa', cor: 'bg-emerald-100 text-emerald-800' },
  atrasada: { texto: 'Atrasada', cor: 'bg-rose-100 text-rose-800' },
  cancelada: { texto: 'Cancelada', cor: 'bg-gray-200 text-gray-700' },
};

/** Painel da Margenta: confere os PIX e libera ou bloqueia empresas. Só para quem está na tabela admins. */
export default function AdminPage() {
  const router = useRouter();
  const [estado, setEstado] = useState<'carregando' | 'negado' | 'ok'>('carregando');
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [dados, setDados] = useState<Record<string, DadosLinha>>({});
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  const [versao, setVersao] = useState(0); // recarrega o histórico depois de liberar
  const [aba, setAba] = useState<'assinaturas' | 'contas'>('assinaturas');

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_listar_assinaturas');
    if (error) { setErro('Não foi possível carregar as empresas.'); return; }
    setErro('');
    setLinhas((data ?? []) as Linha[]);
    // Cidade e documento (opcional: empresas antigas ainda não preencheram)
    const { data: d } = await supabase.rpc('admin_listar_dados_empresas');
    setDados(Object.fromEntries(((d ?? []) as DadosLinha[]).map(x => [x.empresa_id, x])));
  }, []);

  useEffect(() => {
    let ativo = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace('/login'); return; }
      const { data: admin } = await supabase.rpc('sou_admin');
      if (!ativo) return;
      if (!admin) { setEstado('negado'); return; }
      await carregar();
      if (ativo) setEstado('ok');
    })();
    return () => { ativo = false; };
  }, [router, carregar]);

  const acao = async (empresaId: string, tipo: 'liberar' | 'bloquear') => {
    if (tipo === 'bloquear' && !confirm('Bloquear esta empresa? Ela não poderá criar novos eventos.')) return;
    setOcupado(empresaId);
    const { error } = tipo === 'liberar'
      ? await supabase.rpc('admin_liberar', { p_empresa: empresaId, p_meses: 1 })
      : await supabase.rpc('admin_bloquear', { p_empresa: empresaId });
    setOcupado(null);
    if (error) {
      toast.error('A ação falhou. Tente novamente.');
    } else {
      toast.success(tipo === 'liberar' ? 'Empresa liberada e pagamento registrado!' : 'Empresa bloqueada.');
      carregar();
      setVersao(v => v + 1);
    }
  };

  if (estado === 'carregando') {
    return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-indigo-600" /></div>;
  }
  if (estado === 'negado') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-gray-700">Esta área é restrita à equipe Margenta.</p>
        <Button variant="outline" onClick={() => router.replace('/')}>Voltar</Button>
      </div>
    );
  }

  const aguardando = linhas.filter(l => l.pagamento_informado_em).length;

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-gray-900 text-white py-4 safe-top">
        <div className="container-app px-4 flex items-center justify-between">
          <div>
            <h1 className="font-bold text-lg">Margenta · Assinaturas</h1>
            <p className="text-xs text-gray-300">{aguardando} aguardando conferência de PIX</p>
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={carregar} className="text-white hover:bg-white/10" aria-label="Atualizar"><RefreshCw className="w-4 h-4" /></Button>
            <Button variant="ghost" size="sm" onClick={sair} className="text-white hover:bg-white/10" aria-label="Sair"><LogOut className="w-4 h-4" /></Button>
          </div>
        </div>
      </header>

      <nav className="container-app px-4 pt-4 flex gap-2" role="tablist" aria-label="Seções do painel">
        {([['assinaturas', 'Assinaturas'], ['contas', 'Contas']] as const).map(([id, texto]) => (
          <button key={id} role="tab" aria-selected={aba === id} onClick={() => setAba(id)}
            className={`rounded-lg px-4 py-2 text-sm font-bold ${aba === id ? 'bg-indigo-600 text-white' : 'bg-white text-gray-700 border border-gray-200'}`}>{texto}</button>
        ))}
      </nav>

      {aba === 'contas' ? (
        <main className="container-app px-4 py-6"><AdminContas /></main>
      ) : (
      <main className="container-app px-4 py-6 space-y-3">
        {erro && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700" role="alert">{erro}</p>}
        {linhas.length === 0 && <p className="py-20 text-center text-gray-500">Nenhuma empresa cadastrada.</p>}
        {linhas.map(l => (
          <div key={l.empresa_id} className={`rounded-xl border bg-white p-4 ${l.pagamento_informado_em ? 'border-amber-300' : 'border-gray-200'}`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="font-bold text-gray-900">{l.empresa_nome || l.responsavel}</p>
                <p className="text-sm text-gray-600">{l.responsavel} · {l.email}</p>
                <p className="text-xs text-gray-500" data-testid="admin-dados-empresa">
                  {dados[l.empresa_id]
                    ? `${dados[l.empresa_id].cidade}/${dados[l.empresa_id].uf}${dados[l.empresa_id].bairro ? ` · ${dados[l.empresa_id].bairro}` : ''} · ${dados[l.empresa_id].doc_tipo.toUpperCase()} ${mascararDocumento(dados[l.empresa_id].doc_tipo, dados[l.empresa_id].documento)}`
                    : 'Cadastro incompleto (sem CPF/CNPJ e endereço)'}
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  <span className={`mr-2 rounded-full px-2 py-0.5 font-bold ${ROTULO[l.status].cor}`}>{ROTULO[l.status].texto}</span>
                  {l.proximo_vencimento && `Pago até ${formatDateBR(l.proximo_vencimento)} · `}
                  {l.atrasada_desde && `Atrasada desde ${formatDateBR(l.atrasada_desde)} · `}
                  {l.eventos_criados} evento{l.eventos_criados === 1 ? '' : 's'} criado{l.eventos_criados === 1 ? '' : 's'}
                </p>
                {l.pagamento_informado_em && (
                  <p className="mt-1 text-xs font-semibold text-amber-700">
                    Avisou que pagou em {new Date(l.pagamento_informado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}. Confira o extrato.
                  </p>
                )}
              </div>
              <div className="flex gap-2 shrink-0">
                <Button size="sm" variant="success" disabled={ocupado === l.empresa_id} onClick={() => acao(l.empresa_id, 'liberar')}>
                  <CheckCircle className="w-4 h-4 mr-1" /> Liberar 1 mês
                </Button>
                <Button size="sm" variant="outline" disabled={ocupado === l.empresa_id || l.status === 'atrasada'} onClick={() => acao(l.empresa_id, 'bloquear')}>
                  <Ban className="w-4 h-4 mr-1" /> Bloquear
                </Button>
              </div>
            </div>
          </div>
        ))}

        <AdminDocumentos />

        <section className="pt-6">
          <h2 className="mb-3 font-bold text-gray-900">Histórico de pagamentos</h2>
          <HistoricoPagamentos atualizar={versao}
            nomes={Object.fromEntries(linhas.map(l => [l.empresa_id, l.empresa_nome || l.responsavel]))} />
        </section>
      </main>
      )}
    </div>
  );
}
