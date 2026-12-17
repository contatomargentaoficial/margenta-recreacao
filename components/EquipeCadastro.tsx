'use client';

import { useCallback, useEffect, useState } from 'react';
import { Copy, MessageCircle, Trash2, UserPlus, Check } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { supabase } from '@/lib/supabase';
import { traduzirErro } from '@/lib/api';
import { linkWhatsApp } from '@/lib/utils';

interface Cadastro { id: string; nome: string; telefone: string | null; funcao: string | null; token: string; entrou_em: string | null }

/** Link pessoal: quem abre cria a conta (ou entra) e já cai na equipe da empresa. */
export const linkConvitePessoal = (empresaId: string, token: string) =>
  `${typeof window !== 'undefined' ? window.location.origin : ''}/login/recreador?empresa=${empresaId}&c=${token}`;

/** Cadastro de integrantes da equipe pela empresa: cada um recebe um link pessoal para criar a conta. */
export function EquipeCadastro({ empresaId, empresa }: { empresaId: string; empresa: string }) {
  const [lista, setLista] = useState<Cadastro[] | null>(null);
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [funcao, setFuncao] = useState('');
  const [autorizado, setAutorizado] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [copiado, setCopiado] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const { data } = await supabase.from('equipe_convites').select('id,nome,telefone,funcao,token,entrou_em').order('criado_em', { ascending: false });
    setLista((data as Cadastro[]) ?? []);
  }, []);
  useEffect(() => {
    let vivo = true;
    supabase.from('equipe_convites').select('id,nome,telefone,funcao,token,entrou_em').order('criado_em', { ascending: false })
      .then(({ data }) => { if (vivo) setLista((data as Cadastro[]) ?? []); });
    return () => { vivo = false; };
  }, []);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!autorizado) { toast.error('Marque que a pessoa autorizou guardar o contato dela.'); return; }
    setSalvando(true);
    const { error } = await supabase.from('equipe_convites').insert({
      empresa_id: empresaId, nome: nome.trim(), telefone: telefone.trim() || null, funcao: funcao.trim() || null,
    });
    setSalvando(false);
    if (error) { toast.error(traduzirErro(error, 'Não foi possível cadastrar. Tente de novo.')); return; }
    toast.success(`${nome.trim()} cadastrado. Mande o link pessoal para ele criar a conta.`);
    setNome(''); setTelefone(''); setFuncao(''); setAutorizado(false);
    carregar();
  };

  const remover = async (c: Cadastro) => {
    if (!confirm(`Apagar o cadastro de ${c.nome}? ${c.entrou_em ? 'Ele continua na equipe; só o cadastro (nome e WhatsApp que você guardou) é apagado.' : 'O link pessoal deixa de funcionar.'}`)) return;
    const { error } = await supabase.from('equipe_convites').delete().eq('id', c.id);
    if (error) toast.error(traduzirErro(error)); else { toast.success('Cadastro apagado.'); carregar(); }
  };

  const copiar = async (c: Cadastro) => {
    try { await navigator.clipboard.writeText(linkConvitePessoal(empresaId, c.token)); setCopiado(c.id); } catch { toast.error('Não foi possível copiar.'); }
  };

  const texto = (c: Cadastro) => `Oi, ${c.nome.split(' ')[0]}! A ${empresa} agora escala a equipe pelo app Margenta (grátis para recreador). Crie sua conta por este link para receber nossos convites com data, local e cachê e marcar os dias em que você pode trabalhar:\n${linkConvitePessoal(empresaId, c.token)}`;

  return (
    <section className="space-y-3 border-t border-gray-100 pt-4" data-testid="equipe-cadastro">
      <h3 className="text-sm font-bold text-gray-900">Cadastrar integrante da equipe</h3>
      <form onSubmit={salvar} className="space-y-3">
        <Input id="eq-nome" label="Nome" value={nome} onChange={e => setNome(e.target.value)} required maxLength={120} />
        <Input id="eq-tel" label="WhatsApp" type="tel" placeholder="(11) 98888-0000" value={telefone} onChange={e => setTelefone(e.target.value)} maxLength={30} />
        <Input id="eq-funcao" label="Função (opcional)" placeholder="Ex.: monitor, pintura facial" value={funcao} onChange={e => setFuncao(e.target.value)} maxLength={80} />
        <label className="flex items-start gap-2 text-xs text-gray-600">
          <input type="checkbox" className="mt-0.5" checked={autorizado} onChange={e => setAutorizado(e.target.checked)} data-testid="eq-autorizado" />
          <span>Esta pessoa sabe e autorizou a {empresa} a guardar o nome e o WhatsApp dela para escalar nas festas. Você pode apagar o cadastro quando quiser.</span>
        </label>
        <Button type="submit" isLoading={salvando}><UserPlus className="w-4 h-4" /> Cadastrar</Button>
      </form>

      {lista && lista.length > 0 && (
        <ul className="space-y-2" aria-label="Integrantes cadastrados">
          {lista.map(c => (
            <li key={c.id} className="rounded-xl border border-gray-100 p-3 text-sm" data-testid="eq-linha">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900 truncate">{c.nome}{c.funcao && <span className="font-normal text-gray-500"> · {c.funcao}</span>}</p>
                  {c.entrou_em
                    ? <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold"><Check className="w-3 h-3" /> Já entrou na equipe</span>
                    : <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-semibold">Aguardando criar a conta</span>}
                </div>
                <button type="button" onClick={() => remover(c)} aria-label={`Apagar cadastro de ${c.nome}`} className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"><Trash2 className="w-4 h-4" /></button>
              </div>
              {!c.entrou_em && (
                <div className="flex gap-2 mt-2">
                  <Button variant="secondary" size="sm" onClick={() => copiar(c)} aria-label={`Copiar link de ${c.nome}`}><Copy className="w-4 h-4" /> {copiado === c.id ? 'Copiado!' : 'Copiar link'}</Button>
                  <a href={linkWhatsApp(texto(c), c.telefone)} target="_blank" rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700">
                    <MessageCircle className="w-4 h-4" /> Enviar por WhatsApp
                  </a>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
