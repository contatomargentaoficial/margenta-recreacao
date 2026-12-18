'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Briefcase, Smile, ClipboardList, Lock, Globe, MailCheck, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { supabase } from '@/lib/supabase';
import {
  buscarPerfil, cadastrar, criarPerfilEmpresaGoogle, entrar, entrarComGoogle, recuperarSenha, rotaDoTipo, rotaLogin, sair, traduzirErroAuth,
  type TipoUsuario,
} from '@/lib/auth';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { TalentoPicker } from '@/components/TalentoPicker';
import { VERSAO_TERMOS, VERSAO_CONSENTIMENTO_EQUIPE, textoConsentimentoEquipe } from '@/lib/lgpd';
import { mascararCPF, validarCPF } from '@/lib/documentos';

const CHAVE_CONVITE = 'margenta_convite_equipe';

type Modo = 'entrar' | 'cadastrar' | 'novaSenha';

const VISUAL = {
  proprietario: {
    fundo: 'from-indigo-600 via-indigo-800 to-indigo-950',
    selo: 'Área da empresa',
    icone: Briefcase,
    subtitulo: 'Crie eventos e escale sua equipe em segundos.',
    titulos: { entrar: 'Entrar na sua empresa', cadastrar: 'Cadastrar minha empresa', novaSenha: 'Criar nova senha' },
    outro: { texto: 'É recreador?', link: 'Entre na área do recreador' },
  },
  recreador: {
    fundo: 'from-indigo-500 via-indigo-600 to-indigo-800',
    selo: 'App do recreador',
    icone: Smile,
    subtitulo: 'Gratuito para sempre. Receba convites e organize sua agenda.',
    titulos: { entrar: 'Entrar como recreador', cadastrar: 'Criar conta de recreador', novaSenha: 'Criar nova senha' },
    outro: { texto: 'Tem uma empresa de recreação?', link: 'Entre na área da empresa' },
  },
  coordenador: {
    fundo: 'from-indigo-500 via-indigo-700 to-indigo-900',
    selo: 'Coordenador de evento',
    icone: ClipboardList,
    subtitulo: 'Escale a equipe das festas da empresa.',
    titulos: { entrar: 'Entrar como coordenador', cadastrar: 'Criar acesso de coordenador', novaSenha: 'Criar nova senha' },
    outro: { texto: 'É recreador?', link: 'Entre na área do recreador' },
  },
} as const;

function GoogleG() {
  return (
    <svg viewBox="0 0 48 48" className="mr-2 h-4 w-4" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.1 5.5c4.3-4 6.6-9.9 6.6-16.8z" />
      <path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-2.9-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.100 0 24s.9 7.600 2.600 10.800l7.900-6.100z" />
      <path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.100-5.500c-2 1.300-4.500 2.100-8.800 2.100-6.300 0-11.600-4.100-13.500-9.800l-7.900 6.100C6.500 42.600 14.600 48 24 48z" />
    </svg>
  );
}

export function LoginForm({ tipo }: { tipo: TipoUsuario }) {
  const router = useRouter();
  const params = useSearchParams();
  const empresaDoLink = tipo === 'recreador' ? params.get('empresa') ?? undefined : undefined;
  // Link pessoal (cadastrado pela empresa): vem com &c=TOKEN. Guardado para sobreviver à confirmação de e-mail.
  const tokenDoLink = tipo === 'recreador' ? params.get('c') ?? undefined : undefined;
  // undefined = conferindo; null = link inválido; texto = nome da empresa
  const [nomeEmpresaConvite, setNomeEmpresaConvite] = useState<string | null | undefined>(undefined);
  const empresaConvite = empresaDoLink && nomeEmpresaConvite !== null ? empresaDoLink : undefined;
  const visual = VISUAL[tipo];
  const outroTipo: TipoUsuario = tipo === 'proprietario' || tipo === 'coordenador' ? 'recreador' : 'proprietario';
  // Coordenador só cria conta pelo link pessoal que a empresa mandou (?c=TOKEN)
  const tokenCoordenador = tipo === 'coordenador' ? params.get('c') ?? undefined : undefined;
  const [nomeEmpresaCoordenador, setNomeEmpresaCoordenador] = useState<string | null | undefined>(undefined);
  const [modo, setModo] = useState<Modo>(params.get('modo') === 'cadastrar' || empresaConvite || tokenCoordenador ? 'cadastrar' : 'entrar');

  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [nome, setNome] = useState('');
  const [empresaNome, setEmpresaNome] = useState('');
  const [senha2, setSenha2] = useState('');
  // Conta Google que ainda não tem perfil de empresa: pede só o nome da empresa e o aceite dos termos
  const [googleNovo, setGoogleNovo] = useState<{ nome: string } | null>(null);
  const [telefone, setTelefone] = useState('');
  const [pix, setPix] = useState('');
  const [especialidades, setEspecialidades] = useState<string[]>([]);
  // Sem link de equipe, já vem marcado: o recreador novo vê na hora os eventos abertos (dá para desmarcar).
  // Com link de equipe, continua privado por padrão (só a empresa que convidou).
  const [disponivelRede, setDisponivelRede] = useState(!empresaConvite);
  // Equipe fechada: o recreador não escolhe aparecer para outras empresas (ele fica só com quem o convidou)
  const [equipeFechada, setEquipeFechada] = useState(false);

  const [enviando, setEnviando] = useState(false);
  const [aceito, setAceito] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  // Aceite explícito de quem entra numa equipe (CPF + autorização), separado dos termos
  const [cpf, setCpf] = useState('');
  const [aceitoDados, setAceitoDados] = useState(false);
  // Quem já tem conta e abriu o link de uma equipe vê o mesmo aceite depois de entrar
  const [pedirAceite, setPedirAceite] = useState<TipoUsuario | null>(null);

  // Mostra quem está convidando (dá confiança para se cadastrar)
  useEffect(() => {
    if (!tokenCoordenador) return;
    supabase.rpc('convite_coordenador_info', { p_token: tokenCoordenador }).then(({ data }) => {
      const c = (data as { empresa_nome: string; nome: string; usado: boolean }[] | null)?.[0];
      if (!c || c.usado) { setNomeEmpresaCoordenador(null); return; }
      setNomeEmpresaCoordenador(c.empresa_nome);
      setNome(n => n || c.nome);
    });
  }, [tokenCoordenador]);

  useEffect(() => {
    if (!tokenDoLink) return;
    try { localStorage.setItem(CHAVE_CONVITE, JSON.stringify({ token: tokenDoLink, em: Date.now() })); } catch { /* sem armazenamento: segue sem */ }
    supabase.rpc('convite_equipe_info', { p_token: tokenDoLink }).then(({ data }) => {
      const c = (data as { nome: string; telefone: string | null; usado: boolean }[] | null)?.[0];
      if (!c || c.usado) return;
      setNome(n => n || c.nome);
      setTelefone(t => t || c.telefone || '');
    });
  }, [tokenDoLink, empresaDoLink]);

  useEffect(() => {
    if (!empresaDoLink) return;
    supabase.rpc('nome_empresa_convite', { p_empresa: empresaDoLink })
      .then(({ data, error }) => setNomeEmpresaConvite(error ? undefined : typeof data === 'string' ? data : null));
    supabase.rpc('equipe_fechada_convite', { p_empresa: empresaDoLink })
      .then(({ data }) => { if (data === true) { setEquipeFechada(true); setDisponivelRede(false); } });
  }, [empresaDoLink]);

  /** Recreador que já tem conta e abriu o link de uma empresa: entra na equipe dela. */
  // Entrar (submit) e o evento SIGNED_IN chegam juntos: só um dos dois pergunta e avisa
  const entrouNaEquipe = useRef(false);
  // Devolve false quando ficou esperando o aceite do recreador (a tela de aceite aparece no lugar do formulário)
  async function entrarNaEquipeDoLink(tipoPerfil: TipoUsuario): Promise<boolean> {
    // Acabou de criar a conta por um link pessoal (e confirmou o e-mail depois): liga o cadastro sem perguntar de novo
    if (!empresaConvite) { await vincularConviteGuardado(tipoPerfil); return true; }
    if (tipoPerfil !== 'recreador') return true;
    // Entrar (submit) e o evento SIGNED_IN chegam juntos: quem chegou primeiro decide e leva para o painel; o outro espera
    if (entrouNaEquipe.current) return false;
    entrouNaEquipe.current = true;
    // Já aceitou esta empresa antes (ex.: criou a conta pelo link e confirmou o e-mail): só liga o cadastro
    const { data: aceites } = await supabase.rpc('meus_aceites_equipe');
    const ja = ((aceites as { empresa_id: string; consentimento_em: string | null }[] | null) ?? []).some(a => a.empresa_id === empresaConvite && a.consentimento_em);
    if (ja) {
      const { data, error } = tokenDoLink
        ? await supabase.rpc('vincular_convite_equipe', { p_token: tokenDoLink })
        : await supabase.rpc('entrar_na_equipe', { p_empresa: empresaConvite });
      if (!error) { try { localStorage.removeItem(CHAVE_CONVITE); } catch { /* ok */ } toast.success(`Pronto! Você faz parte da equipe ${data}.`); }
      return true;
    }
    // Entrar na equipe mostra nome, WhatsApp e CPF para a empresa: pede o aceite explícito
    setPedirAceite(tipoPerfil);
    return false;
  }

  async function confirmarAceite(ev: React.FormEvent) {
    ev.preventDefault();
    setErro('');
    if (!validarCPF(cpf)) { setErro('CPF inválido. Confira os números.'); return; }
    if (!aceitoDados) { setErro('Para entrar na equipe, marque a autorização dos seus dados.'); return; }
    setEnviando(true);
    const { data, error } = await supabase.rpc('aceitar_equipe', {
      p_empresa: empresaConvite, p_cpf: cpf, p_versao: VERSAO_CONSENTIMENTO_EQUIPE, p_token: tokenDoLink ?? null,
    });
    setEnviando(false);
    if (error) { setErro(traduzirErroAuth(new Error(error.message))); return; }
    try { localStorage.removeItem(CHAVE_CONVITE); } catch { /* ok */ }
    toast.success(`Pronto! Agora você faz parte da equipe ${data}.`);
    router.replace(rotaDoTipo('recreador'));
  }

  /** Recusou o aceite: o cadastro que a empresa fez (link pessoal) é apagado e a pessoa não entra na equipe. */
  async function recusarAceite() {
    if (tokenDoLink) await supabase.rpc('recusar_convite_equipe', { p_token: tokenDoLink });
    try { localStorage.removeItem(CHAVE_CONVITE); } catch { /* ok */ }
    if (pedirAceite) { setPedirAceite(null); toast.success('Tudo bem. Você não entrou na equipe.'); router.replace(rotaDoTipo('recreador')); return; }
    setAviso('Tudo bem. Você não entrou na equipe e o cadastro que a empresa fez com seus dados foi apagado.');
    setModo('entrar');
  }

  /** Conta criada por link pessoal: o token fica guardado até o primeiro login (a confirmação de e-mail interrompe o fluxo). */
  async function vincularConviteGuardado(tipoPerfil: TipoUsuario) {
    if (tipoPerfil !== 'recreador') return;
    let guardado: { token?: string; cadastrou?: boolean; em?: number } | null = null;
    try { guardado = JSON.parse(localStorage.getItem(CHAVE_CONVITE) ?? 'null'); } catch { /* sem armazenamento */ }
    if (!guardado?.token || !guardado.cadastrou || Date.now() - (guardado.em ?? 0) > 3 * 24 * 3600 * 1000) return;
    const { error } = await supabase.rpc('vincular_convite_equipe', { p_token: guardado.token });
    if (!error) toast.success('Pronto! Você faz parte da equipe que te convidou.');
    try { localStorage.removeItem(CHAVE_CONVITE); } catch { /* ok */ }
  }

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
      if (!perfil && tipo === 'proprietario' && data.user.app_metadata?.provider === 'google') {
        const meta = data.user.user_metadata ?? {};
        setNome(n => n || String(meta.full_name ?? meta.name ?? ''));
        setGoogleNovo({ nome: '' });
        setEmail(data.user.email ?? '');
        return;
      }
      if (perfil?.tipo === tipo) {
        if (await entrarNaEquipeDoLink(perfil.tipo)) router.replace(rotaDoTipo(perfil.tipo));
      }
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- roda uma vez por tela; o link não muda
  }, [router, tipo]);

  async function handleSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    setErro('');
    setAviso('');

    if (modo === 'cadastrar' && tipo === 'recreador' && especialidades.length === 0) {
      setErro('Escolha pelo menos um talento.');
      return;
    }

    if (modo === 'cadastrar' && tipo === 'proprietario' && senha !== senha2) {
      setErro('As senhas não são iguais. Digite a mesma senha nos dois campos.');
      return;
    }

    if (modo === 'cadastrar' && tipo === 'recreador' && empresaConvite) {
      if (!validarCPF(cpf)) { setErro('CPF inválido. Confira os números.'); return; }
      if (!aceitoDados) { setErro('Para entrar na equipe, marque a autorização dos seus dados.'); return; }
    }

    if (modo === 'cadastrar' && !aceito) {
      setErro('Para criar a conta, marque que leu e aceita os Termos de Uso e a Política de Privacidade.');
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
              ? 'Esta conta é de recreador. Use a área do recreador.'
              : perfil.tipo === 'coordenador'
                ? 'Esta conta é de coordenador. Entre pelo link de coordenador que a empresa te mandou.'
                : 'Esta conta é de empresa. Use a área da empresa.'
          );
        }
        if (await entrarNaEquipeDoLink(perfil.tipo)) router.replace(rotaDoTipo(perfil.tipo));
        return;
      }

      // Marca que quem se cadastra neste navegador veio do link pessoal (vale por 3 dias)
      if (tipo === 'recreador' && tokenDoLink) {
        try { localStorage.setItem(CHAVE_CONVITE, JSON.stringify({ token: tokenDoLink, cadastrou: true, em: Date.now() })); } catch { /* ok */ }
      }
      if (tipo === 'coordenador' && (!tokenCoordenador || nomeEmpresaCoordenador === null)) {
        setErro('Este link de coordenador não é válido ou já foi usado. Peça um link novo à empresa.');
        return;
      }
      const resultado = await cadastrar(
        tipo === 'coordenador' && tokenCoordenador
          ? { tipo, email, senha, nome, coordenador_token: tokenCoordenador, aceite_versao: VERSAO_TERMOS }
          : tipo === 'proprietario'
          ? { tipo, email, senha, nome, empresa_nome: empresaNome, aceite_versao: VERSAO_TERMOS }
          : {
              tipo: 'recreador' as const, email, senha, nome, telefone, pix_chave: pix, especialidades,
              disponivel_rede: disponivelRede, empresa_id: empresaConvite, aceite_versao: VERSAO_TERMOS,
              ...(empresaConvite ? { cpf: cpf.replace(/\D/g, ''), consentimento_versao: VERSAO_CONSENTIMENTO_EQUIPE } : {}),
            }
      );
      if (resultado.precisaConfirmarEmail) {
        setAviso(`Conta criada! Enviamos um link de confirmação para ${email}. Abra o e-mail e depois entre aqui.`);
        setModo('entrar');
        setSenha('');
      } else {
        await vincularConviteGuardado(tipo);
        router.replace(rotaDoTipo(tipo));
      }
    } catch (err) {
      setErro(traduzirErroAuth(err));
    } finally {
      setEnviando(false);
    }
  }

  async function handleGoogle() {
    setErro('');
    try { await entrarComGoogle(tipo); } catch (err) { setErro(traduzirErroAuth(err)); }
  }

  async function concluirGoogle(ev: React.FormEvent) {
    ev.preventDefault();
    setErro('');
    if (!aceito) { setErro('Para criar a conta, marque que leu e aceita os Termos de Uso e a Política de Privacidade.'); return; }
    setEnviando(true);
    try {
      await criarPerfilEmpresaGoogle(nome, empresaNome, VERSAO_TERMOS);
      router.replace(rotaDoTipo('proprietario'));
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

          <h1 className="text-2xl font-black text-gray-900 mb-1">{googleNovo ? 'Falta só o nome da empresa' : visual.titulos[modo]}</h1>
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
          {tipo === 'coordenador' && modo === 'cadastrar' && nomeEmpresaCoordenador === null && (
            <div className="mb-4 rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-800" role="alert">
              Este link de coordenador não é válido ou já foi usado. Peça um link novo à empresa.
            </div>
          )}
          {tipo === 'coordenador' && modo === 'cadastrar' && nomeEmpresaCoordenador && (
            <div className="mb-4 rounded-xl bg-indigo-50 border border-indigo-200 p-3 text-sm text-indigo-800">
              Você foi convidado como coordenador pela empresa <strong>{nomeEmpresaCoordenador}</strong>.
            </div>
          )}
          {empresaDoLink && nomeEmpresaConvite === null && (
            <div className="mb-4 rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-800" role="alert">
              Este link de equipe não é válido (pode ter sido cortado). Peça o link de novo à empresa, ou continue o cadastro normalmente.
            </div>
          )}
          {empresaConvite && modo !== 'novaSenha' && (
            <div className="mb-4 rounded-xl bg-indigo-50 border border-indigo-200 p-3 text-sm text-indigo-800">
              Você foi convidado pela empresa <strong>{nomeEmpresaConvite || 'que te mandou o link'}</strong>.{' '}
              {modo === 'cadastrar' ? 'Já tem conta? Toque em “Entrar” lá embaixo e você entra na equipe.' : 'Entre com sua conta e você entra na equipe.'}
            </div>
          )}

          {googleNovo && (
            <form onSubmit={concluirGoogle} className="space-y-4" data-testid="google-novo">
              <p className="text-sm text-gray-600">Você entrou com o Google ({email}). Conte só o nome da sua empresa para criar o cadastro.</p>
              <Input id="g-nome" label="Nome do proprietário" value={nome} onChange={(e) => setNome(e.target.value)} required autoComplete="name" />
              <Input id="g-empresa" label="Nome da empresa" value={empresaNome} onChange={(e) => setEmpresaNome(e.target.value)} required autoComplete="organization" />
              <label className="flex items-start gap-2 text-xs text-gray-600">
                <input type="checkbox" className="mt-0.5" checked={aceito} onChange={e => setAceito(e.target.checked)} data-testid="aceite-termos" />
                <span>
                  Li e aceito os <Link href="/termos" className="underline" target="_blank">Termos de Uso</Link> e a{' '}
                  <Link href="/privacidade" className="underline" target="_blank">Política de Privacidade</Link>.
                </span>
              </label>
              <Button type="submit" className="w-full py-3.5" isLoading={enviando}>Concluir cadastro</Button>
              <button type="button" onClick={async () => { await sair(); setGoogleNovo(null); }} className="w-full text-sm text-gray-500 hover:text-indigo-600">Usar outra conta</button>
            </form>
          )}
          {pedirAceite && (
            <form onSubmit={confirmarAceite} className="space-y-4" data-testid="aceite-equipe">
              <p className="text-sm text-gray-600">Para entrar na equipe <strong>{nomeEmpresaConvite || 'da empresa'}</strong>, confirme seu CPF e autorize o uso dos seus dados.</p>
              <Input id="cpf-aceite" label="CPF" inputMode="numeric" placeholder="000.000.000-00" value={cpf} onChange={(e) => setCpf(mascararCPF(e.target.value))} required autoComplete="off" />
              <label className="flex items-start gap-2 rounded-xl border-2 border-indigo-200 bg-indigo-50 p-3 text-xs text-gray-700">
                <input type="checkbox" className="mt-0.5" checked={aceitoDados} onChange={e => setAceitoDados(e.target.checked)} data-testid="aceite-dados-equipe" />
                <span>{textoConsentimentoEquipe(nomeEmpresaConvite || 'empresa que te convidou')}</span>
              </label>
              <Button type="submit" className="w-full py-3.5" isLoading={enviando}>Autorizar e entrar na equipe</Button>
              <button type="button" onClick={recusarAceite} className="w-full text-sm text-gray-500 hover:text-rose-600" data-testid="recusar-aceite">Não autorizo e não quero entrar</button>
            </form>
          )}
          <form onSubmit={handleSubmit} className={cn('space-y-4', (googleNovo || pedirAceite) && 'hidden')}>
            {modo === 'cadastrar' && (
              <>
                <Input id="nome" label={tipo === 'proprietario' ? 'Nome do proprietário' : 'Seu nome'} value={nome} onChange={(e) => setNome(e.target.value)} required autoComplete="name" />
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

            {modo === 'cadastrar' && tipo === 'proprietario' && (
              <Input id="senha2" label="Repita a senha" type="password" minLength={6} value={senha2} onChange={(e) => setSenha2(e.target.value)} required autoComplete="new-password" />
            )}

            {modo === 'cadastrar' && tipo === 'recreador' && (
              <>
                <TalentoPicker
                  label="Seus talentos"
                  ajuda="Toque em todos que você faz. Você recebe convites de eventos que pedem qualquer um deles."
                  value={especialidades}
                  onChange={setEspecialidades}
                />

                {!empresaConvite && (
                  <label className="flex items-start gap-3 rounded-xl border-2 border-gray-200 p-3 text-sm text-gray-700 cursor-pointer">
                    <input type="checkbox" className="mt-1 accent-indigo-600" checked={disponivelRede} onChange={(e) => setDisponivelRede(e.target.checked)} />
                    <span>
                      <span className="flex items-center gap-1.5 font-semibold text-gray-900"><Globe className="w-4 h-4" /> Aparecer para as empresas da rede Margenta</span>
                      <span className="block text-xs text-gray-600 mt-0.5">Já vem marcado para você ver logo os eventos abertos que combinam com seus talentos. Seu WhatsApp e seu PIX só aparecem depois que você aceita um evento. Desmarque se quiser receber só de empresas que te mandarem o link. Dá para mudar depois no Perfil.</span>
                    </span>
                  </label>
                )}
                {empresaConvite && equipeFechada && (
                  <div className="rounded-xl border-2 border-indigo-200 bg-indigo-50 p-3 text-sm text-gray-700" data-testid="equipe-fechada-aviso">
                    <span className="flex items-center gap-1.5 font-semibold text-gray-900"><Lock className="w-4 h-4" /> Equipe fechada</span>
                    <span className="block text-xs text-gray-600 mt-0.5">Você recebe convites só da {nomeEmpresaConvite || 'empresa que te convidou'}. Seu perfil não aparece para outras empresas da rede.</span>
                  </div>
                )}
                {empresaConvite && !equipeFechada && <fieldset>
                  <legend className="block text-sm font-semibold text-gray-700 mb-2">Quem pode ver seu perfil?</legend>
                  <div className="space-y-2">
                    {[
                      { v: false, icon: Lock, t: 'Só a empresa que me convidou', d: 'Você recebe convites só dessa empresa.' },
                      { v: true, icon: Globe, t: 'Essa empresa e a rede Margenta', d: 'Outras empresas também podem te convidar. Mais oportunidades.' },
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
                </fieldset>}
              </>
            )}

            {modo === 'cadastrar' && tipo === 'recreador' && (
              <>
                {empresaConvite && (
                  <>
                    <Input id="cpf" label="CPF" inputMode="numeric" placeholder="000.000.000-00" value={cpf} onChange={(e) => setCpf(mascararCPF(e.target.value))} required autoComplete="off" />
                    <label className="flex items-start gap-2 rounded-xl border-2 border-indigo-200 bg-indigo-50 p-3 text-xs text-gray-700">
                      <input type="checkbox" className="mt-0.5" checked={aceitoDados} onChange={e => setAceitoDados(e.target.checked)} data-testid="aceite-dados-equipe" />
                      <span>{textoConsentimentoEquipe(nomeEmpresaConvite || 'empresa que te convidou')}</span>
                    </label>
                    {tokenDoLink && (
                      <button type="button" onClick={recusarAceite} className="text-xs font-semibold text-rose-600 hover:underline" data-testid="recusar-aceite">
                        Não autorizo: apagar o cadastro que a empresa fez com meus dados
                      </button>
                    )}
                  </>
                )}
              </>
            )}

            {modo === 'cadastrar' && (
              <label className="flex items-start gap-2 text-xs text-gray-600">
                <input type="checkbox" className="mt-0.5" checked={aceito} onChange={e => setAceito(e.target.checked)} data-testid="aceite-termos" />
                <span>
                  Li e aceito os <Link href="/termos" className="underline" target="_blank">Termos de Uso</Link> e a{' '}
                  <Link href="/privacidade" className="underline" target="_blank">Política de Privacidade</Link>.
                </span>
              </label>
            )}
            <Button type="submit" className="w-full py-3.5" isLoading={enviando}>
              {modo === 'novaSenha' ? 'Salvar nova senha' : modo === 'entrar' ? 'Entrar' : 'Criar conta grátis'}
            </Button>
          </form>

          {tipo === 'proprietario' && modo !== 'novaSenha' && !googleNovo && (
            <>
              <div className="my-4 flex items-center gap-3 text-xs text-gray-400" aria-hidden><span className="h-px flex-1 bg-gray-200" />ou<span className="h-px flex-1 bg-gray-200" /></div>
              <Button type="button" variant="outline" className="w-full py-3" onClick={handleGoogle} data-testid="entrar-google">
                <GoogleG /> {modo === 'entrar' ? 'Entrar com Google' : 'Cadastrar com Google'}
              </Button>
            </>
          )}

          {modo === 'entrar' && (
            <button type="button" onClick={handleEsqueciSenha} className="mt-4 w-full text-sm text-gray-500 hover:text-indigo-600">
              Esqueci minha senha
            </button>
          )}

          {modo !== 'novaSenha' && !(tipo === 'coordenador' && !tokenCoordenador) && (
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
