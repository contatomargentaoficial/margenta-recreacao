'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Plus, Star, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { contatosDa, corDoTexto, corValida, urlLogo, type Marca } from '@/lib/marca';
import { formatDateBR, hojeISO } from '@/lib/utils';
import { ehAniversario } from '@/lib/crm';
import { avisoDados, mostraFilhos, perfilFesta, placeholderImportante, rotuloHomenageado, rotuloQuantidade, soMudancas, valoresIniciais, type Atual } from '@/lib/formularioPerfil';
import { FAIXAS_ETARIAS, UFS, cpfValido, formatarCpf, soDigitos } from '@/lib/ficha';
import { mensagemErroFormulario, type TipoForm } from '@/lib/formularios';

interface Publico {
  tipo: TipoForm; empresa: string; marca: Marca | null; titulo: string; data_evento: string | null; cliente: string | null;
  segmento: string | null; atual: Atual | null; respondido: boolean; cedo: boolean;
}

const campo = 'w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-base text-zinc-900 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-pink-200 focus:border-[#d6006f]';
const rotulo = 'mb-1 block text-sm font-semibold text-zinc-800';

/** O visitante só abre este formulário (pelo código do link) e envia as respostas. Ele recebe de volta apenas os dados da festa já cadastrados (endereço, horários, tema, homenageado, nº de pessoas e faixa etária) para conferir e corrigir; nunca CPF, nascimento nem filhos. */
export function FormularioPublico({ token }: { token: string }) {
  const [o, setO] = useState<Publico | null | undefined>(undefined); // undefined = carregando, null = indisponível
  const [enviado, setEnviado] = useState(false);

  useEffect(() => {
    let vivo = true;
    supabase.rpc('formulario_publico', { p_token: token }).then(({ data }) => { if (vivo) setO((data as Publico | null) ?? null); });
    return () => { vivo = false; };
  }, [token]);

  const cor = corValida(o?.marca?.cor);
  const logo = urlLogo(o?.marca?.logo_path);
  const contatos = contatosDa(o?.marca);
  const nome = o?.marca?.nome?.trim() || o?.empresa || '';
  const subtitulo = o?.tipo === 'pos_sinal' ? 'Dados da sua festa' : o?.tipo === 'pos_festa' ? 'Como foi a sua festa?' : 'Feedback da equipe';

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900">
      <main className="mx-auto max-w-xl px-4 py-8 safe-top" data-testid="pagina-formulario">
        {o === undefined && <p className="py-20 text-center text-zinc-500">Carregando…</p>}
        {o === null && (
          <div className="rounded-3xl border border-zinc-200 bg-white p-8 text-center" data-testid="formulario-indisponivel">
            <h1 className="text-2xl font-black">Formulário indisponível</h1>
            <p className="mt-2 text-zinc-600">Este link não existe, expirou ou foi desligado. Fale com a empresa para receber um novo.</p>
          </div>
        )}
        {o && (
          <div className="space-y-4">
            <header className="overflow-hidden rounded-3xl shadow-sm" style={{ background: cor, color: corDoTexto(cor) }}>
              <div className="flex items-center gap-4 px-5 py-4">
                {logo
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={logo} alt={`Logo ${nome}`} className="h-14 max-w-[8rem] rounded-lg bg-white/90 object-contain p-1" />
                  : null}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xl font-black leading-tight">{nome}</p>
                  <p className="text-xs opacity-90">{subtitulo}</p>
                </div>
              </div>
            </header>
            <section className="rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm">
              <h1 className="text-lg font-bold">{o.titulo}</h1>
              {o.data_evento && <p className="mt-1 text-sm text-zinc-600">{formatDateBR(o.data_evento)}</p>}
              {o.cliente && o.tipo !== 'monitor' && <p className="mt-2 text-sm text-zinc-700">Olá, {o.cliente}!</p>}
            </section>

            {enviado || o.respondido ? (
              <div className="rounded-3xl border border-emerald-200 bg-white p-6 text-center" data-testid="formulario-enviado">
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" aria-hidden />
                <h2 className="mt-2 text-xl font-black">{enviado ? 'Recebemos suas respostas. Obrigado!' : 'Este formulário já foi respondido.'}</h2>
                {contatos.length > 0 && <p className="mt-2 text-sm text-zinc-600">Dúvidas? {contatos.join(' · ')}</p>}
              </div>
            ) : o.cedo ? (
              <div className="rounded-3xl border border-amber-200 bg-white p-6 text-center" data-testid="formulario-cedo">
                <h2 className="text-xl font-black">Este formulário abre no dia da festa</h2>
                <p className="mt-1 text-zinc-600">Volte a abrir este link a partir de {o.data_evento ? formatDateBR(o.data_evento) : 'o dia da festa'}.</p>
              </div>
            ) : o.tipo === 'pos_sinal' ? <PosSinal token={token} o={o} cor={cor} onEnviado={() => setEnviado(true)} />
              : o.tipo === 'pos_festa' ? <PosFesta token={token} empresa={nome} segmento={o.segmento} cor={cor} onEnviado={() => setEnviado(true)} />
              : <Monitor token={token} empresa={nome} cor={cor} onEnviado={() => setEnviado(true)} />}
          </div>
        )}
      </main>
    </div>
  );
}

async function enviar(token: string, dados: Record<string, unknown>): Promise<string | null> {
  const { error } = await supabase.rpc('formulario_responder', { p_token: token, p_dados: dados });
  return error ? mensagemErroFormulario(error.message) : null;
}

function Aviso({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl bg-zinc-100 p-4 text-xs leading-relaxed text-zinc-700" data-testid="formulario-lgpd">{children}</div>;
}

function Enviar({ enviando, erro, cor, rotuloBotao = 'Enviar respostas' }: { enviando: boolean; erro: string; cor: string; rotuloBotao?: string }) {
  return (
    <div className="space-y-3">
      {erro && <p role="alert" data-testid="formulario-erro" className="rounded-xl bg-rose-50 p-3 text-sm font-medium text-rose-800">{erro}</p>}
      <button type="submit" disabled={enviando} data-testid="formulario-enviar" className="w-full rounded-2xl px-4 py-3 font-bold text-white disabled:opacity-60" style={{ background: cor, color: corDoTexto(cor) }}>
        {enviando ? 'Enviando…' : rotuloBotao}
      </button>
    </div>
  );
}

interface Filho { nome: string; nascimento: string; gosta: string }

function PosSinal({ token, o, cor, onEnviado }: { token: string; o: Publico; cor: string; onEnviado: () => void }) {
  const inicial = valoresIniciais(o.atual);
  const temLocal = inicial.local !== '';
  const [f, setF] = useState({
    rua: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '', homenageado_nasc: '', dor_desejo: '',
    local: inicial.local, horario: inicial.horario, horario_fim: inicial.horario_fim, tema: inicial.tema, homenageado: inicial.homenageado,
    criancas: inicial.criancas, faixa_etaria: inicial.faixa_etaria,
  });
  const comFilhos = mostraFilhos(o.segmento, f.faixa_etaria);
  const [filhos, setFilhos] = useState<Filho[]>([{ nome: '', nascimento: '', gosta: '' }]);
  const [usaCpf, setUsaCpf] = useState(false);
  const [cpf, setCpf] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const set = (k: keyof typeof f, v: string) => setF(x => ({ ...x, [k]: v }));
  const hoje = hojeISO();

  const submeter = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    const digitos = soDigitos(cpf);
    if (usaCpf && digitos && !cpfValido(digitos)) { setErro('CPF inválido. Confira os números ou desmarque a opção.'); return; }
    const dados: Record<string, unknown> = soMudancas(f, inicial);
    if ('criancas' in dados) dados.criancas = Math.max(0, Math.floor(Number(f.criancas)) || 0);
    if (temLocal) { for (const k of ['rua', 'numero', 'complemento', 'bairro', 'cidade', 'uf']) delete dados[k]; } else delete dados.local;
    if (!ehAniversario(o.segmento)) delete dados.homenageado_nasc;
    const kids = !comFilhos ? [] : filhos.filter(k => k.nome.trim()).map(k => ({ nome: k.nome.trim(), nascimento: k.nascimento || undefined, gosta: k.gosta.trim() || undefined }));
    if (kids.length) dados.filhos = kids;
    if (usaCpf && digitos) { dados.cpf = digitos; dados.cpf_consentimento = true; }
    if (Object.keys(dados).length === 0) { setErro('Preencha pelo menos um campo para enviar.'); return; }
    setEnviando(true);
    const msg = await enviar(token, dados);
    setEnviando(false);
    if (msg) setErro(msg); else onEnviado();
  };

  return (
    <form onSubmit={submeter} className="space-y-5" data-testid="form-pos-sinal-publico">
      <Aviso>
        <strong>O que pedimos e para quê:</strong> {avisoDados(o.segmento, f.faixa_etaria, o.empresa)}
      </Aviso>
      {o.atual && Object.values(o.atual).some(v => v != null && v !== '') && (
        <p className="rounded-2xl bg-sky-50 p-3 text-sm text-sky-900" data-testid="formulario-preenchido">
          Já deixamos preenchido o que a {o.empresa} tem anotado. Confira e corrija só o que estiver diferente.
        </p>
      )}

      <section className="space-y-3 rounded-3xl border border-zinc-200 bg-white p-5">
        <h2 className="font-bold">Onde será a festa</h2>
        {temLocal ? (
          <div><label htmlFor="f-local" className={rotulo}>Endereço da festa</label><textarea id="f-local" className={`${campo} min-h-20`} maxLength={200} value={f.local} onChange={e => set('local', e.target.value)} /></div>
        ) : (<>
        <div><label htmlFor="f-rua" className={rotulo}>Rua</label><input id="f-rua" className={campo} maxLength={120} value={f.rua} onChange={e => set('rua', e.target.value)} autoComplete="street-address" /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label htmlFor="f-numero" className={rotulo}>Número</label><input id="f-numero" className={campo} maxLength={20} value={f.numero} onChange={e => set('numero', e.target.value)} /></div>
          <div><label htmlFor="f-comp" className={rotulo}>Complemento</label><input id="f-comp" className={campo} maxLength={60} value={f.complemento} onChange={e => set('complemento', e.target.value)} placeholder="Salão, bloco, apto" /></div>
        </div>
        <div><label htmlFor="f-bairro" className={rotulo}>Bairro</label><input id="f-bairro" className={campo} maxLength={80} value={f.bairro} onChange={e => set('bairro', e.target.value)} /></div>
        <div className="grid grid-cols-[1fr_6rem] gap-3">
          <div><label htmlFor="f-cidade" className={rotulo}>Cidade</label><input id="f-cidade" className={campo} maxLength={80} value={f.cidade} onChange={e => set('cidade', e.target.value)} /></div>
          <div><label htmlFor="f-uf" className={rotulo}>UF</label>
            <select id="f-uf" className={campo} value={f.uf} onChange={e => set('uf', e.target.value)}><option value="">—</option>{UFS.map(u => <option key={u}>{u}</option>)}</select></div>
        </div>
        </>)}
      </section>

      <section className="space-y-3 rounded-3xl border border-zinc-200 bg-white p-5">
        <h2 className="font-bold">Sobre a festa</h2>
        <div className="grid grid-cols-2 gap-3">
          <div><label htmlFor="f-ini" className={rotulo}>Começa às</label><input id="f-ini" type="time" className={campo} value={f.horario} onChange={e => set('horario', e.target.value)} /></div>
          <div><label htmlFor="f-fim" className={rotulo}>Termina às</label><input id="f-fim" type="time" className={campo} value={f.horario_fim} onChange={e => set('horario_fim', e.target.value)} /></div>
        </div>
        <div><label htmlFor="f-tema" className={rotulo}>Tema</label><input id="f-tema" className={campo} maxLength={80} value={f.tema} onChange={e => set('tema', e.target.value)} /></div>
        <div><label htmlFor="f-home" className={rotulo}>{rotuloHomenageado(o.segmento)}</label><input id="f-home" className={campo} maxLength={80} value={f.homenageado} onChange={e => set('homenageado', e.target.value)} /></div>
        {ehAniversario(o.segmento) && (
          <div><label htmlFor="f-hnasc" className={rotulo}>Nascimento do homenageado</label><input id="f-hnasc" type="date" max={hoje} className={campo} value={f.homenageado_nasc} onChange={e => set('homenageado_nasc', e.target.value)} /></div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div><label htmlFor="f-criancas" className={rotulo}>{rotuloQuantidade(o.segmento, f.faixa_etaria)}</label><input id="f-criancas" type="number" min={0} max={1000} inputMode="numeric" className={campo} value={f.criancas} onChange={e => set('criancas', e.target.value)} /></div>
          <div><label htmlFor="f-faixa" className={rotulo}>Faixa etária da festa</label>
            <select id="f-faixa" className={campo} value={f.faixa_etaria} onChange={e => set('faixa_etaria', e.target.value)}><option value="">—</option>{FAIXAS_ETARIAS.map(x => <option key={x}>{x}</option>)}</select></div>
        </div>
        <div><label htmlFor="f-dor" className={rotulo}>O que é mais importante para você nesta festa?</label>
          <textarea id="f-dor" className={`${campo} min-h-24`} maxLength={1000} value={f.dor_desejo} onChange={e => set('dor_desejo', e.target.value)} placeholder={placeholderImportante(o.segmento)} /></div>
      </section>

      {comFilhos && <section className="space-y-3 rounded-3xl border border-zinc-200 bg-white p-5" data-testid="secao-filhos">
        <h2 className="font-bold">Seus filhos</h2>
        <p className="text-sm text-zinc-600">Conte quem são e do que gostam. Podemos usar para deixar as brincadeiras mais especiais e lembrar do próximo aniversário.</p>
        {filhos.map((k, i) => (
          <div key={i} className="space-y-2 rounded-2xl bg-zinc-50 p-3" data-testid="filho-publico">
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <div><label htmlFor={`k-nome-${i}`} className={rotulo}>Nome do filho(a) {i + 1}</label><input id={`k-nome-${i}`} className={campo} maxLength={80} value={k.nome} onChange={e => setFilhos(l => l.map((x, j) => j === i ? { ...x, nome: e.target.value } : x))} /></div>
              {filhos.length > 1 && <button type="button" aria-label={`Remover filho ${i + 1}`} onClick={() => setFilhos(l => l.filter((_, j) => j !== i))} className="mt-6 rounded-xl p-3 text-rose-600"><Trash2 className="h-4 w-4" /></button>}
            </div>
            <div><label htmlFor={`k-nasc-${i}`} className={rotulo}>Nascimento</label><input id={`k-nasc-${i}`} type="date" min="1990-01-01" max={hoje} className={campo} value={k.nascimento} onChange={e => setFilhos(l => l.map((x, j) => j === i ? { ...x, nascimento: e.target.value } : x))} /></div>
            <div><label htmlFor={`k-gosta-${i}`} className={rotulo}>Do que gosta (personagens, brincadeiras)</label><input id={`k-gosta-${i}`} className={campo} maxLength={300} value={k.gosta} onChange={e => setFilhos(l => l.map((x, j) => j === i ? { ...x, gosta: e.target.value } : x))} /></div>
          </div>
        ))}
        {filhos.length < 10 && (
          <button type="button" onClick={() => setFilhos(l => [...l, { nome: '', nascimento: '', gosta: '' }])} data-testid="filho-adicionar" className="inline-flex items-center gap-1 rounded-xl border border-zinc-300 px-3 py-2 text-sm font-semibold"><Plus className="h-4 w-4" /> Adicionar outro filho</button>
        )}
      </section>}

      <section className="space-y-3 rounded-3xl border border-zinc-200 bg-white p-5">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={usaCpf} onChange={e => setUsaCpf(e.target.checked)} className="mt-1 h-4 w-4" data-testid="cpf-consentimento" />
          <span>Quero informar meu CPF. <span className="text-zinc-600">Autorizo a {o.empresa} a guardar meu CPF apenas para contrato e emissão de recibo/nota. É opcional e posso pedir a exclusão quando quiser.</span></span>
        </label>
        {usaCpf && <div><label htmlFor="f-cpf" className={rotulo}>CPF</label><input id="f-cpf" inputMode="numeric" className={campo} value={cpf} onChange={e => setCpf(formatarCpf(e.target.value))} placeholder="000.000.000-00" /></div>}
      </section>

      <Enviar enviando={enviando} erro={erro} cor={cor} />
    </form>
  );
}

function PosFesta({ token, empresa, segmento, cor, onEnviado }: { token: string; empresa: string; segmento: string | null; cor: string; onEnviado: () => void }) {
  const [nota, setNota] = useState(0);
  const [gostou, setGostou] = useState('');
  const [melhorar, setMelhorar] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  const submeter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (nota < 1) { setErro('Escolha uma nota de 1 a 5 estrelas.'); return; }
    setErro(''); setEnviando(true);
    const msg = await enviar(token, { nota, gostou: gostou.trim() || undefined, melhorar: melhorar.trim() || undefined });
    setEnviando(false);
    if (msg) setErro(msg); else onEnviado();
  };

  return (
    <form onSubmit={submeter} className="space-y-5" data-testid="form-pos-festa-publico">
      <section className="space-y-3 rounded-3xl border border-zinc-200 bg-white p-5">
        <h2 className="font-bold">Que nota você dá para a festa?</h2>
        <div role="radiogroup" aria-label="Nota da festa" className="flex gap-1">
          {[1, 2, 3, 4, 5].map(n => (
            <button key={n} type="button" role="radio" aria-checked={nota === n} aria-label={`${n} ${n === 1 ? 'estrela' : 'estrelas'}`} onClick={() => setNota(n)} data-testid={`nota-${n}`} className="rounded-lg p-1">
              <Star className={`h-9 w-9 ${n <= nota ? 'fill-amber-400 text-amber-400' : 'text-zinc-300'}`} />
            </button>
          ))}
        </div>
        <div><label htmlFor="pf-gostou" className={rotulo}>O que você mais gostou?</label><textarea id="pf-gostou" className={`${campo} min-h-20`} maxLength={450} value={gostou} onChange={e => setGostou(e.target.value)} /></div>
        <div><label htmlFor="pf-melhorar" className={rotulo}>O que podemos melhorar?</label><textarea id="pf-melhorar" className={`${campo} min-h-20`} maxLength={450} value={melhorar} onChange={e => setMelhorar(e.target.value)} /></div>
      </section>
      <Aviso>
        <strong>Seus dados:</strong> sua nota e seus comentários ficam com a {empresa} para melhorar as próximas festas e para entrar em contato no futuro
        {perfilFesta(segmento) === 'infantil' ? '(por exemplo, lembrar do próximo aniversário)' : '(por exemplo, lembrar de você numa próxima festa)'}. Não são divulgados com o seu nome. Você pode pedir a exclusão quando quiser.
      </Aviso>
      <Enviar enviando={enviando} erro={erro} cor={cor} />
    </form>
  );
}

function Monitor({ token, empresa, cor, onEnviado }: { token: string; empresa: string; cor: string; onEnviado: () => void }) {
  const [nome, setNome] = useState('');
  const [correu, setCorreu] = useState('');
  const [melhorar, setMelhorar] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  const submeter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correu.trim() && !melhorar.trim()) { setErro('Conte como foi a festa ou o que melhorar.'); return; }
    setErro(''); setEnviando(true);
    const msg = await enviar(token, { nome: nome.trim() || undefined, correu: correu.trim() || undefined, melhorar: melhorar.trim() || undefined });
    setEnviando(false);
    if (msg) setErro(msg); else onEnviado();
  };

  return (
    <form onSubmit={submeter} className="space-y-5" data-testid="form-monitor-publico">
      <section className="space-y-3 rounded-3xl border border-zinc-200 bg-white p-5">
        <div><label htmlFor="m-nome" className={rotulo}>Seu nome</label><input id="m-nome" className={campo} maxLength={60} value={nome} onChange={e => setNome(e.target.value)} /></div>
        <div><label htmlFor="m-correu" className={rotulo}>Como foi a festa?</label><textarea id="m-correu" className={`${campo} min-h-24`} maxLength={400} value={correu} onChange={e => setCorreu(e.target.value)} placeholder="Crianças, local, imprevistos, o que funcionou" /></div>
        <div><label htmlFor="m-melhorar" className={rotulo}>O que melhorar na próxima?</label><textarea id="m-melhorar" className={`${campo} min-h-24`} maxLength={400} value={melhorar} onChange={e => setMelhorar(e.target.value)} /></div>
      </section>
      <Aviso>Seu feedback fica só com a {empresa}, para melhorar as próximas festas. O nome informado aparece junto do comentário no registro interno da festa.</Aviso>
      <Enviar enviando={enviando} erro={erro} cor={cor} rotuloBotao="Enviar feedback" />
    </form>
  );
}
