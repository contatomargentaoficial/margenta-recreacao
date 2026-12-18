'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { mascararCPF, validarCPF } from '@/lib/documentos';
import { VERSAO_CONSENTIMENTO_EQUIPE, textoConsentimentoEquipe } from '@/lib/lgpd';
import { traduzirErroAuth } from '@/lib/auth';

type Pendente = { empresa_id: string; empresa_nome: string };

/**
 * Aviso para quem já estava numa equipe antes do aceite do CPF: informa o CPF e autoriza a empresa a guardá-lo.
 * Some quando não há equipe pendente. "Agora não" esconde só nesta sessão; a autorização pode ser retirada no Perfil.
 */
export function AutorizarCpfEquipe({ aoMudar }: { aoMudar?: () => void }) {
  const [pendentes, setPendentes] = useState<Pendente[]>([]);
  const [adiado, setAdiado] = useState<Set<string>>(() => {
    try { return new Set<string>(JSON.parse(sessionStorage.getItem('cpf-adiado') ?? '[]')); } catch { return new Set<string>(); }
  });
  const [aberto, setAberto] = useState<string | null>(null);
  const [cpf, setCpf] = useState('');
  const [aceito, setAceito] = useState(false);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  const buscar = useCallback(async (): Promise<Pendente[]> => {
    const [eq, ac] = await Promise.all([supabase.rpc('minhas_equipes'), supabase.rpc('meus_aceites_equipe')]);
    const aceitos = new Set(((ac.data as { empresa_id: string; consentimento_em: string | null }[] | null) ?? [])
      .filter(a => a.consentimento_em).map(a => a.empresa_id));
    return ((eq.data as Pendente[] | null) ?? []).filter(e => !aceitos.has(e.empresa_id));
  }, []);

  useEffect(() => {
    let vivo = true;
    buscar().then(l => { if (vivo) setPendentes(l); });
    return () => { vivo = false; };
  }, [buscar]);

  const visiveis = pendentes.filter(p => !adiado.has(p.empresa_id));
  if (visiveis.length === 0) return null;

  const adiar = (id: string) => {
    const novo = new Set(adiado); novo.add(id);
    setAdiado(novo); setAberto(null);
    try { sessionStorage.setItem('cpf-adiado', JSON.stringify([...novo])); } catch { /* ok */ }
  };

  const autorizar = async (p: Pendente) => {
    setErro('');
    if (!validarCPF(cpf)) { setErro('CPF inválido. Confira os números.'); return; }
    if (!aceito) { setErro('Marque a autorização dos seus dados para continuar.'); return; }
    setEnviando(true);
    const { error } = await supabase.rpc('autorizar_cpf_equipe', {
      p_empresa: p.empresa_id, p_cpf: cpf, p_versao: VERSAO_CONSENTIMENTO_EQUIPE,
    });
    setEnviando(false);
    if (error) { setErro(traduzirErroAuth(new Error(error.message))); return; }
    toast.success(`Pronto! ${p.empresa_nome} já pode ver seu CPF.`);
    setAberto(null); setCpf(''); setAceito(false);
    setPendentes(await buscar());
    aoMudar?.();
  };

  return (
    <div className="space-y-2" data-testid="autorizar-cpf">
      {visiveis.map(p => (
        <div key={p.empresa_id} className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <p><strong>{p.empresa_nome}</strong> pede o seu CPF para o pagamento do cachê. Informe e autorize para ela conseguir te pagar.</p>
          {aberto === p.empresa_id ? (
            <div className="mt-3 space-y-3">
              <Input id={`cpf-${p.empresa_id}`} label="CPF" inputMode="numeric" placeholder="000.000.000-00" value={cpf}
                onChange={e => setCpf(mascararCPF(e.target.value))} autoComplete="off" />
              <label className="flex items-start gap-2 rounded-xl border-2 border-indigo-200 bg-indigo-50 p-3 text-xs text-gray-700">
                <input type="checkbox" className="mt-0.5" checked={aceito} onChange={e => setAceito(e.target.checked)} data-testid="aceite-cpf-antigo" />
                <span>{textoConsentimentoEquipe(p.empresa_nome)}</span>
              </label>
              {erro && <p className="text-xs text-rose-700" role="alert">{erro}</p>}
              <Button className="w-full" isLoading={enviando} onClick={() => autorizar(p)}>Autorizar e informar CPF</Button>
              <button type="button" onClick={() => setAberto(null)} className="w-full text-xs text-gray-500">Cancelar</button>
            </div>
          ) : (
            <div className="mt-2 flex gap-3">
              <button type="button" onClick={() => { setAberto(p.empresa_id); setErro(''); }} className="text-xs font-semibold text-indigo-700" data-testid="abrir-autorizar-cpf">Informar CPF e autorizar</button>
              <button type="button" onClick={() => adiar(p.empresa_id)} className="text-xs text-gray-500">Agora não</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
