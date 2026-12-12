'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Briefcase, Smile, Lock, Globe, CheckCircle, MailCheck, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { supabase } from '@/lib/supabase';
import {
  ESPECIALIDADES, buscarPerfil, cadastrar, entrar, recuperarSenha, rotaDoTipo, rotaLogin, sair, traduzirErroAuth,
  type TipoUsuario,
} from '@/lib/auth';
import { cn } from '@/lib/utils';

type Modo = 'entrar' | 'cadastrar' | 'novaSenha';

const VISUAL = {
  proprietario: {
    fundo: 'from-violet-700 via-indigo-700 to-indigo-900',
    selo: 'Área da empresa',
    icone: Briefcase,
    subtitulo: 'Crie eventos e escale sua equipe em segundos.',
    titulos: { entrar: 'Entrar na sua empresa', cadastrar: 'Cadastrar minha empresa', novaSenha: 'Criar nova senha' },
    outro: { texto: 'É recreador?', link: 'Entre na área do recreador' },
  },
  recreador: {
    fundo: 'from-fuchsia-600 via-violet-600 to-indigo-700',
    selo: 'App do recreador',
    icone: Smile,
    subtitulo: 'Gratuito para sempre. Receba convites e organize sua agenda.',
    titulos: { entrar: 'Entrar como recreador', cadastrar: 'Criar conta de recreador', novaSenha: 'Criar nova senha' },
    outro: { texto: 'Tem uma empresa de recreação?', link: 'Entre na área da empresa' },
  },
} as const;

export function LoginForm({ tipo }: { tipo: TipoUsuario }) {
  const router = useRouter();
  const params = useSearchParams();
  const empresaConvite = tipo === 'recreador' ? params.get('empresa') ?? undefined : undefined;
  const visual = VISUAL[tipo];
  const outroTipo: TipoUsuario = tipo === 'proprietario' ? 'recreador' : 'proprietario';
  const [modo, setModo] = useState<Modo>(params.get('modo') === 'cadastrar' || empresaConvite ? 'cadastrar' : 'entrar');

  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [nome, setNome] = useState('');
  const [empresaNome, setEmpresaNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [pix, setPix] = useState('');
  const [especialidades, setEspecialidades] = useState<string[]>([]);
  const [disponivelRede, setDisponivelRede] = useState(true);

  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');

  // Já logado (ou voltando do link de confirmação de e-mail): vai direto para o painel certo
  useEffect(() => {
    let recuperando = typeof window !== 'undefined' && window.location.hash.includes('type=recovery');
    // Link de "nova senha" do e-mail traz type=recovery no endereço
    if (recuperando) queueMicrotask(() => setModo('novaSenha'));
    async function irParaPainel() {
      if (recuperando) return;
      const { data } = await supabase.auth.getUser();
      if (!data.user) return;
      const perfil = await buscarPerfil(data.user);
      if (perfil?.tipo === tipo) router.replace(rotaDoTipo(perfil.tipo));
    }
    irParaPainel();
    const { data: sub } = supabase.auth.onAuthStateChange((evento) => {
      if (evento === 'PASSWORD_RECOVERY') {
        recuperando = true;
        setModo('novaSenha');
      }
      if (evento === 'SIGNED_IN') irParaPainel();
    });
    return () => sub.subscription.unsubscribe();
  }, [router, tipo]);

  const alternarEspecialidade = (e: string) =>
    setEspecialidades((atual) => (atual.includes(e) ? atual.filter((x) => x !== e) : [...atual, e]));

  async function handleSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    setErro('');
    setAviso('');

    if (modo === 'cadastrar' && tipo === 'recreador' && especialidades.length === 0) {
      setErro('Escolha pelo menos uma especialidade.');
      return;
    }

    setEnviando(true);
    try {
      if (modo === 'novaSenha') {
        const { data, error } = await supabase.auth.updateUser({ password: senha });
        if (error) throw error;
        const perfil = await buscarPerfil(data.user);
        router.replace(perfil ? rotaDoTipo(perfil.tipo) : '/');
        return;
      }

      if (modo === 'entrar') {
        const user = await entrar(email, senha);
        const perfil = await buscarPerfil(user);
        if (!perfil) throw new Error('Conta sem perfil. Fale com o suporte Margenta.');
        if (perfil.tipo !== tipo) {
          await sair();
          throw new Error(
            perfil.tipo === 'recreador'
              ? 'Esta conta é de recreador. Use a área do recreador (link abaixo).'
              : 'Esta conta é de empresa. Use a área da empresa (link abaixo).'
          );
        }
        router.replace(rotaDoTipo(perfil.tipo));
        return;
      }

      const resultado = await cadastrar(
        tipo === 'proprietario'
          ? { tipo, email, senha, nome, empresa_nome: empresaNome }
          : {
              tipo, email, senha, nome, telefone, pix_chave: pix, especialidades,
              disponivel_rede: disponivelRede, empresa_id: empresaConvite,
            }
      );
      if (resultado.precisaConfirmarEmail) {
        setAviso(`Conta criada! Enviamos um link de confirmação para ${email}. Abra o e-mail e depois entre aqui.`);
        setModo('entrar');
        setSenha('');
      } else {
        router.replace(rotaDoTipo(tipo));
      }
    } catch (err) {
      setErro(traduzirErroAuth(err));
    } finally {
      setEnviando(false);
    }
  }

  async function handleEsqueciSenha() {
    setErro('');
    setAviso('');
    if (!email) {
      setErro('Digite seu e-mail acima para receber o link de nova senha.');
      return;
    }
    try {
      await recuperarSenha(email, tipo);
      setAviso(`Se existir uma conta para ${email}, enviamos um link para criar uma nova senha.`);
    } catch (err) {
      setErro(traduzirErroAuth(err));
    }
  }

  return (
    <div className={cn('min-h-screen bg-gradient-to-br flex items-center justify-center px-4 py-10', visual.fundo)}>
      <div className="w-full max-w-md">
        <Link href="/" className="flex items-center justify-center gap-3 mb-8 text-white">
          <div className="w-11 h-11 bg-white/20 rounded-xl flex items-center justify-center font-black text-lg">M</div>
          <span className="font-bold text-xl">Margenta Recreação</span>
        </Link>

        <Card className="p-6 md:p-8 shadow-2xl border-none">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold uppercase tracking-wide mb-4">
            <visual.icone className="w-4 h-4" /> {visual.selo}
          </div>

          <h1 className="text-2xl font-black text-gray-900 mb-1">{visual.titulos[modo]}</h1>
          <p className="text-sm text-gray-500 mb-6">{visual.subtitulo}</p>

          {aviso && (
            <div className="mb-4 flex gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-800" role="status">
              <MailCheck className="w-5 h-5 shrink-0" /> {aviso}
            </div>
          )}
          {erro && (
            <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm font-medium text-rose-700" role="alert">
              {erro}
            </div>
          )}
          {empresaConvite && modo === 'cadastrar' && (
            <div className="mb-4 rounded-xl bg-indigo-50 border border-indigo-200 p-3 text-sm text-indigo-800">
              Você foi convidado por uma empresa. Sua conta ficará ligada a ela.
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {modo === 'cadastrar' && (
              <>
                <Input id="nome" label="Seu nome" value={nome} onChange={(e) => setNome(e.target.value)} required autoComplete="name" />
                {tipo === 'proprietario' && (
                  <Input id="empresa" label="Nome da empresa" value={empresaNome} onChange={(e) => setEmpresaNome(e.target.value)} required autoComplete="organization" />
                )}
                {tipo === 'recreador' && (
                  <>
                    <Input id="telefone" label="WhatsApp" type="tel" placeholder="(11) 98888-0000" value={telefone} onChange={(e) => setTelefone(e.target.value)} required autoComplete="tel" />
                    <Input id="pix" label="Chave PIX (opcional)" value={pix} onChange={(e) => setPix(e.target.value)} />
                  </>
                )}
              </>
            )}

            {modo !== 'novaSenha' && (
              <Input id="email" label="E-mail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
            )}
            <Input
              id="senha"
              label={modo === 'novaSenha' ? 'Nova senha' : 'Senha'}
              type="password"
              minLength={6}
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              required
              autoComplete={modo === 'entrar' ? 'current-password' : 'new-password'}
            />

            {modo === 'cadastrar' && tipo === 'recreador' && (
              <>
                <fieldset>
                  <legend className="block text-sm font-semibold text-gray-700 mb-2">Especialidades</legend>
                  <div className="flex flex-wrap gap-2">
                    {ESPECIALIDADES.map((e) => {
                      const ativo = especialidades.includes(e);
                      return (
                        <button
                          key={e}
                          type="button"
                          aria-pressed={ativo}
                          onClick={() => alternarEspecialidade(e)}
                          className={cn(
                            'px-3 py-1.5 rounded-full text-sm font-medium border transition-colors',
                            ativo ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-gray-200 text-gray-700 hover:border-indigo-300'
                          )}
                        >
                          {ativo && <CheckCircle className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />}
                          {e}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                <fieldset>
                  <legend className="block text-sm font-semibold text-gray-700 mb-2">Quem pode ver seu perfil?</legend>
                  <div className="space-y-2">
                    {[
                      { v: true, icon: Globe, t: 'Disponível na rede Margenta', d: 'Todas as empresas da rede podem te convidar. Mais oportunidades.' },
                      { v: false, icon: Lock, t: 'Privado', d: 'Só a empresa que te cadastrou ou convidou vê seu perfil.' },
                    ].map(({ v, icon: Icon, t, d }) => (
                      <label
                        key={t}
                        className={cn(
                          'flex gap-3 p-3 rounded-xl border-2 cursor-pointer transition-colors',
                          disponivelRede === v ? 'border-indigo-600 bg-indigo-50' : 'border-gray-200 hover:border-gray-300'
                        )}
                      >
                        <input
                          type="radio"
                          name="visibilidade"
                          className="mt-1 accent-indigo-600"
                          checked={disponivelRede === v}
                          onChange={() => setDisponivelRede(v)}
                        />
                        <span>
                          <span className="flex items-center gap-1.5 font-semibold text-gray-900"><Icon className="w-4 h-4" /> {t}</span>
                          <span className="block text-xs text-gray-600 mt-0.5">{d}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </>
            )}

            <Button type="submit" className="w-full py-3.5" isLoading={enviando}>
              {modo === 'novaSenha' ? 'Salvar nova senha' : modo === 'entrar' ? 'Entrar' : 'Criar conta grátis'}
            </Button>
          </form>

          {modo === 'entrar' && (
            <button type="button" onClick={handleEsqueciSenha} className="mt-4 w-full text-sm text-gray-500 hover:text-indigo-600">
              Esqueci minha senha
            </button>
          )}

          {modo !== 'novaSenha' && (
          <p className="mt-6 pt-6 border-t border-gray-100 text-center text-sm text-gray-600">
            {modo === 'entrar' ? 'Ainda não tem conta?' : 'Já tem conta?'}{' '}
            <button
              type="button"
              onClick={() => { setModo(modo === 'entrar' ? 'cadastrar' : 'entrar'); setErro(''); setAviso(''); }}
              className="font-semibold text-indigo-600 hover:underline"
            >
              {modo === 'entrar' ? 'Criar conta grátis' : 'Entrar'}
            </button>
          </p>
          )}
        </Card>

        <p className="mt-6 text-center text-sm text-white/80">
          {visual.outro.texto}{' '}
          <Link href={rotaLogin(outroTipo)} className="font-semibold text-white underline-offset-2 hover:underline inline-flex items-center gap-1">
            {visual.outro.link} <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </p>
      </div>
    </div>
  );
}
