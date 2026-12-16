import Link from 'next/link';
import {
  ArrowRight, BellRing, CalendarPlus, CheckCircle, ChevronDown, MessageCircle,
  ClipboardList, Star, UserCheck, Users, X, Check, Wallet, Gift
} from 'lucide-react';

const btnBase = 'inline-flex items-center justify-center gap-2 rounded-full px-8 py-4 text-base font-bold transition-all duration-300 hover:-translate-y-0.5 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400 focus-visible:ring-offset-2 focus-visible:ring-offset-white';
const btnPrimary = `${btnBase} bg-[#d6006f] text-white shadow-lg shadow-pink-200 hover:bg-[#ec0a82]`;
const btnGhost = `${btnBase} border border-zinc-300 text-zinc-800 hover:bg-zinc-100`;

// Link para o site principal; ?origem=recreacao só identifica de onde veio a visita.
const SITE_PRINCIPAL = 'https://margenta.com.br/?origem=recreacao';

function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`font-black tracking-tight text-zinc-900 ${className}`}>
      Margenta<span className="text-[#ff3d9a]">.</span>
    </span>
  );
}

const problems = [
  'Grupo de WhatsApp com dezenas de mensagens para fechar uma escala',
  'Ligar um por um até achar quem pode no sábado',
  'Descobrir na véspera que o garçom não vem e a vaga está aberta',
  'Planilha desatualizada e ninguém sabe quem confirmou'
];

const empresaBenefits = [
  { icon: BellRing, title: 'Convite só para quem tem o talento', desc: 'Você informa o que precisa (garçom, mágico, pintor de rosto, monitor...) e o convite chega só para os recreadores com aquele talento.' },
  { icon: CheckCircle, title: 'Confirmação com um toque', desc: 'O recreador vê data, local e cachê e aceita ou recusa na hora. Você acompanha quantas vagas já foram preenchidas.' },
  { icon: CalendarPlus, title: 'Desistiu? A vaga reabre e você é avisado', desc: 'Se alguém desiste ou você o tira da escala, a vaga reabre sozinha e você é avisado no app. Os já convidados são avisados da vaga e quem ainda não foi e combina com ela recebe o convite. Quem já recusou ou desistiu não é convidado de novo.' },
  { icon: MessageCircle, title: 'WhatsApp quando precisar', desc: 'Veja o contato de quem confirmou e fale com um toque. O WhatsApp continua sendo seu, só que sem virar bagunça.' },
  { icon: Users, title: 'Sua equipe, só sua', desc: 'Convide seu time por link. Os talentos de cada um ficam salvos e sua equipe fica só com você. Ninguém de fora enxerga seus recreadores.' },
  { icon: ClipboardList, title: 'Organização de clientes (em breve)', desc: 'Estamos preparando um módulo básico de CRM para acompanhar clientes e eventos. Empresas fundadoras ajudam a decidir o que entra primeiro.' },
];

const steps = [
  { n: '1', t: 'Crie o evento', d: 'Data, horário, local, talentos necessários e cachê. Leva menos de um minuto.' },
  { n: '2', t: 'Recreadores recebem o convite', d: 'Quem tem o talento certo é avisado no celular e vê tudo antes de decidir.' },
  { n: '3', t: 'Escala fechada', d: 'Você vê quem confirmou, com o contato de cada um. Alguém desistiu? A vaga reabre e você é avisado.' }
];

const faqs = [
  { q: 'Preciso pagar para começar?', a: 'Não. Cada empresa pode criar 1 evento de teste sem pagar nada. Se gostar, a assinatura é R$ 150 por mês, plano único, com eventos ilimitados e sem fidelidade.' },
  { q: 'O recreador paga alguma coisa?', a: 'Nunca. O cadastro, os convites e o uso do app são 100% gratuitos para o recreador.' },
  { q: 'O sistema cobra taxa sobre o cachê?', a: 'Hoje não. O cachê é combinado entre a empresa e o recreador, sem taxa do sistema sobre ele.' },
  { q: 'O que é ser empresa fundadora?', a: 'São as primeiras equipes a usar o sistema. Você entra com o plano único de R$ 150/mês depois de testar 1 evento e ajuda a definir o que construímos a seguir, como o módulo de CRM.' },
  { q: 'Preciso instalar um aplicativo?', a: 'Não. O sistema funciona direto no navegador do celular e você pode adicioná-lo à tela inicial se quiser.' },
  { q: 'O que é “talento”?', a: 'É o que o recreador sabe fazer: garçom, mágico, pintor de rosto, monitor, animador e o que mais sua equipe precisar. É por ele que o convite chega só a quem combina com a vaga.' },
  { q: 'Como pago a assinatura?', a: 'No começo o pagamento é por PIX e a liberação é feita pela nossa equipe. Depois do período de teste, falamos com você pelo próprio sistema.' },
  { q: 'Meus dados estão seguros?', a: 'Sim. Cada empresa só enxerga os próprios eventos e equipe, e o acesso é protegido por login. Veja os detalhes nos Termos de uso e na Política de privacidade.' }
];

export default function Home() {
  return (
    <div className="min-h-screen bg-white text-zinc-900">
      {/* Topo */}
      <header className="relative overflow-hidden">
        <div className="absolute -top-40 right-0 h-[28rem] w-[28rem] rounded-full bg-[#d6006f]/10 blur-[120px]" />
        <nav className="relative container px-4 py-5 flex items-center justify-between max-w-6xl mx-auto">
          <Logo className="text-xl" />
          <div className="flex items-center gap-5 text-sm">
            <a href="#como-funciona" className="hidden md:inline text-zinc-600 hover:text-zinc-900">Como funciona</a>
            <a href="#preco" className="hidden md:inline text-zinc-600 hover:text-zinc-900">Preço</a>
            <a href="#faq" className="hidden md:inline text-zinc-600 hover:text-zinc-900">Dúvidas</a>
            <Link href="/vitrine" data-testid="nav-vitrine" className="text-zinc-600 hover:text-zinc-900">Vitrine</Link>
            <Link href="/login" className="text-zinc-600 hover:text-zinc-900">Entrar</Link>
            <Link href="/login/empresa" className="rounded-full bg-[#d6006f] px-4 py-2 font-bold text-white hover:bg-[#ec0a82]">Começar grátis</Link>
          </div>
        </nav>
        <div className="relative container px-4 pt-14 pb-20 md:pt-24 md:pb-28 max-w-6xl mx-auto">
          <div className="max-w-3xl">
            <p className="text-xs font-bold tracking-widest uppercase text-[#d6006f] mb-4">Vagas para empresas fundadoras</p>
            <h1 className="text-4xl sm:text-5xl md:text-7xl font-black tracking-tight leading-[1.05] mb-6">
              Feche a escala do evento <span className="text-[#d6006f]">sem correr atrás</span> de ninguém.
            </h1>
            <p className="text-lg md:text-xl text-zinc-600 mb-6 max-w-2xl leading-relaxed">
              Organize a sua equipe de recreação em um só lugar: crie o evento, convide por talento e veja quem confirmou. Sem grupo de WhatsApp e sem planilha.
            </p>
            <p className="font-semibold text-[#d6006f] mb-8">Dando margem pro seu negócio.</p>
            <div className="flex flex-col sm:flex-row gap-3">
              <Link href="/login/empresa" className={`${btnPrimary} w-full sm:w-auto`}>Testar grátis com 1 evento <ArrowRight className="w-5 h-5" /></Link>
              <Link href="#como-funciona" className={`${btnGhost} w-full sm:w-auto`}>Veja como funciona</Link>
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-zinc-500">
              <li className="flex items-center gap-1.5"><Check className="w-4 h-4 text-[#d6006f]" /> 1 evento grátis para testar</li>
              <li className="flex items-center gap-1.5"><Check className="w-4 h-4 text-[#d6006f]" /> Sem fidelidade</li>
              <li className="flex items-center gap-1.5"><Check className="w-4 h-4 text-[#d6006f]" /> Funciona no celular</li>
            </ul>
          </div>
        </div>
      </header>

      {/* Dor */}
      <section className="bg-zinc-50 border-y border-zinc-200 py-16 md:py-20">
        <div className="container px-4 max-w-6xl mx-auto">
          <div className="max-w-3xl mb-10">
            <h2 className="text-3xl md:text-5xl font-black tracking-tight mb-4">Escalar recreador não precisa ser um <span className="text-[#d6006f]">perrengue</span></h2>
            <p className="text-lg text-zinc-500">Se isso soa familiar, o sistema foi feito para você:</p>
          </div>
          <ul className="grid sm:grid-cols-2 gap-4">
            {problems.map(p => (
              <li key={p} className="flex items-start gap-3 rounded-3xl border border-zinc-200 bg-white p-5">
                <span className="mt-0.5 flex-none w-6 h-6 rounded-full bg-pink-50 text-[#d6006f] flex items-center justify-center"><X className="w-4 h-4" /></span>
                <span className="text-zinc-700">{p}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Como funciona */}
      <section id="como-funciona" className="py-16 md:py-24">
        <div className="container px-4 max-w-6xl mx-auto">
          <h2 className="text-3xl md:text-5xl font-black tracking-tight mb-3">Como funciona</h2>
          <p className="text-lg text-zinc-500 mb-12">Três passos, do evento criado à escala fechada.</p>
          <div className="grid md:grid-cols-3 gap-6">
            {steps.map(s => (
              <div key={s.n} className="rounded-3xl border border-zinc-200 bg-white p-7">
                <div className="w-12 h-12 bg-[#d6006f] text-white rounded-full flex items-center justify-center text-xl font-black mb-5">{s.n}</div>
                <h3 className="text-xl font-bold mb-2">{s.t}</h3>
                <p className="text-zinc-500">{s.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Para empresas */}
      <section id="empresas" className="bg-zinc-50 border-y border-zinc-200 py-16 md:py-24">
        <div className="container px-4 max-w-6xl mx-auto">
          <p className="text-xs font-bold tracking-widest uppercase text-[#d6006f] mb-3">Para empresas</p>
          <h2 className="text-3xl md:text-5xl font-black tracking-tight mb-12 max-w-3xl">Tudo o que sua equipe precisa para escalar com segurança</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {empresaBenefits.map(f => (
              <div key={f.title} className="rounded-3xl border border-zinc-200 bg-white p-7 transition-all hover:-translate-y-1 hover:border-[#d6006f]/50 hover:shadow-lg hover:shadow-pink-100">
                <div className="w-12 h-12 rounded-2xl bg-pink-50 text-[#d6006f] flex items-center justify-center mb-5"><f.icon className="w-6 h-6" /></div>
                <h3 className="text-xl font-bold mb-2">{f.title}</h3>
                <p className="text-zinc-500 leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
          <div className="mt-10">
            <Link href="/login/empresa" className={`${btnPrimary} w-full sm:w-auto`}>Criar minha conta de empresa <ArrowRight className="w-5 h-5" /></Link>
          </div>
        </div>
      </section>

      {/* Perfil do recreador */}
      <section id="perfil" className="py-16 md:py-24">
        <div className="container px-4 max-w-6xl mx-auto">
          <p className="text-xs font-bold tracking-widest uppercase text-[#d6006f] mb-3">Perfil do recreador</p>
          <h2 className="text-3xl md:text-5xl font-black tracking-tight mb-4 max-w-3xl">Não conhece o recreador? Vai conhecer pela apresentação e pela nota.</h2>
          <p className="text-lg text-zinc-500 mb-10 max-w-2xl">Antes de contar com alguém, veja quem é a pessoa e o que outras equipes acharam do trabalho dela.</p>
          <div className="grid md:grid-cols-3 gap-6">
            {[
              { icon: UserCheck, t: 'Apresentação', d: 'O próprio recreador escreve um texto curto sobre o que faz e como trabalha, além dos talentos que ele tem.' },
              { icon: Star, t: 'Nota e comentários', d: 'Empresas que já trabalharam com ele dão uma nota de 1 a 5 e podem deixar um comentário. Só avalia quem teve a pessoa confirmada em um evento que já aconteceu.' },
              { icon: Users, t: 'Sem expor contato', d: 'O perfil mostra apresentação, talentos e avaliações. Telefone, PIX e e-mail não aparecem nele.' }
            ].map(i => (
              <div key={i.t} className="rounded-3xl border border-zinc-200 bg-white p-7">
                <div className="w-12 h-12 rounded-2xl bg-pink-50 text-[#d6006f] flex items-center justify-center mb-5"><i.icon className="w-6 h-6" /></div>
                <h3 className="text-xl font-bold mb-2">{i.t}</h3>
                <p className="text-zinc-500 leading-relaxed">{i.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Para recreadores */}
      <section id="recreadores" className="bg-zinc-50 border-y border-zinc-200 py-16 md:py-24">
        <div className="container px-4 max-w-6xl mx-auto grid md:grid-cols-2 gap-10 items-center">
          <div>
            <p className="text-xs font-bold tracking-widest uppercase text-[#d6006f] mb-3">Para recreadores</p>
            <h2 className="text-3xl md:text-5xl font-black tracking-tight mb-4">Receba convites de eventos. De graça, sempre.</h2>
            <p className="text-lg text-zinc-600 mb-6">Cadastre seus talentos uma vez e receba no celular só os convites que combinam com você, com data, local e cachê à vista.</p>
            <Link href="/login/recreador" className={`${btnGhost} w-full sm:w-auto`}>Quero receber convites <ArrowRight className="w-5 h-5" /></Link>
          </div>
          <ul className="space-y-3">
            {[
              { icon: Gift, t: '100% gratuito', d: 'Sem mensalidade e sem taxa para o recreador.' },
              { icon: UserCheck, t: 'Você decide', d: 'Aceite ou recuse cada convite com um toque, sem ligação nem grupo.' },
              { icon: BellRing, t: 'Avisos no app', d: 'Se abrir uma vaga para você, ou se a empresa tirar você da escala, você fica sabendo.' },
              { icon: Wallet, t: 'Cachê claro antes de aceitar', d: 'Valor, horário e local aparecem no convite.' },
              { icon: Users, t: 'Várias equipes, um só perfil', d: 'Entre para quantas equipes quiser.' }
            ].map(i => (
              <li key={i.t} className="flex items-start gap-4 rounded-3xl border border-zinc-200 bg-white p-4">
                <span className="flex-none w-10 h-10 rounded-xl bg-pink-50 text-[#d6006f] flex items-center justify-center"><i.icon className="w-5 h-5" /></span>
                <div><p className="font-bold">{i.t}</p><p className="text-sm text-zinc-500">{i.d}</p></div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Preço */}
      <section id="preco" className="py-16 md:py-24">
        <div className="container px-4 max-w-6xl mx-auto">
          <h2 className="text-3xl md:text-5xl font-black tracking-tight mb-3 text-center">Preço simples, um plano só</h2>
          <p className="text-lg text-zinc-500 mb-10 text-center">Teste antes de pagar. Cancele quando quiser.</p>
          <div className="grid md:grid-cols-2 gap-6 max-w-3xl mx-auto">
            <div className="rounded-[2rem] border-2 border-[#d6006f] bg-white p-8 shadow-2xl shadow-pink-200">
              <p className="text-sm font-bold uppercase tracking-widest text-[#d6006f] mb-2">Empresa fundadora</p>
              <p className="text-5xl font-black">R$ 150<span className="text-xl font-semibold text-zinc-500"> /mês</span></p>
              <ul className="mt-6 space-y-3 text-zinc-700">
                {['Eventos ilimitados', 'Convites por talento', 'Sua equipe e seus recreadores no mesmo lugar', 'Sem fidelidade'].map(i => (
                  <li key={i} className="flex items-start gap-2"><Check className="w-5 h-5 flex-none text-[#d6006f] mt-0.5" />{i}</li>
                ))}
              </ul>
              <Link href="/login/empresa" className={`${btnPrimary} w-full mt-8`}>Começar com 1 evento grátis</Link>
            </div>
            <div className="rounded-[2rem] border border-zinc-200 bg-white p-8">
              <p className="text-sm font-bold uppercase tracking-widest text-zinc-500 mb-2">Recreador</p>
              <p className="text-5xl font-black">Grátis</p>
              <ul className="mt-6 space-y-3 text-zinc-600">
                {['Cadastro gratuito', 'Convites de várias equipes', 'Sem taxa, sem mensalidade'].map(i => (
                  <li key={i} className="flex items-start gap-2"><Check className="w-5 h-5 flex-none text-[#d6006f] mt-0.5" />{i}</li>
                ))}
              </ul>
              <Link href="/login/recreador" className={`${btnGhost} w-full mt-8`}>Criar perfil de recreador</Link>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="bg-zinc-50 border-y border-zinc-200 py-16 md:py-24">
        <div className="container px-4 max-w-3xl mx-auto">
          <h2 className="text-3xl md:text-5xl font-black tracking-tight text-center mb-10">Perguntas frequentes</h2>
          <div className="space-y-3">
            {faqs.map(f => (
              <details key={f.q} className="group rounded-3xl border border-zinc-200 bg-white px-6 py-4 open:shadow-sm">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-bold">
                  {f.q}
                  <ChevronDown className="w-5 h-5 flex-none text-[#d6006f] transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-3 text-zinc-500 leading-relaxed">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* CTA final */}
      <section className="container px-4 pb-16 md:pb-24 max-w-6xl mx-auto">
        <div className="rounded-[2rem] bg-gradient-to-br from-[#d6006f] to-[#7a0a4a] p-8 md:p-14 text-white">
          <h2 className="text-3xl md:text-5xl font-black tracking-tight mb-4 max-w-2xl">Sua próxima escala pode ficar pronta hoje</h2>
          <p className="text-pink-100 text-lg mb-8 max-w-xl">Crie sua conta, cadastre 1 evento e veja o convite chegando nos recreadores certos. Sem cartão e sem compromisso.</p>
          <div className="flex flex-col sm:flex-row gap-3">
            <Link href="/login/empresa" className={`${btnBase} bg-white text-[#b0005a] hover:bg-pink-50 w-full sm:w-auto`}>Testar grátis agora <ArrowRight className="w-5 h-5" /></Link>
            <Link href="/login/recreador" className={`${btnBase} border border-white/40 text-white hover:bg-white/10 w-full sm:w-auto`}>Sou recreador</Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-zinc-200 py-10 text-zinc-500">
        <div className="container px-4 max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4 text-center">
          <div>
            <a href={SITE_PRINCIPAL} data-testid="footer-site-principal" aria-label="Margenta: ir para o site principal" className="hover:opacity-80"><Logo className="text-lg" /></a> <span className="text-sm">Recreação</span>
            <p className="text-xs mt-1">Um produto da <a href={SITE_PRINCIPAL} className="underline hover:text-zinc-900">Margenta (margenta.com.br)</a></p>
          </div>
          <p className="text-sm"><Link href="/termos" className="underline hover:text-zinc-900">Termos de uso</Link> • <Link href="/privacidade" className="underline hover:text-zinc-900">Privacidade</Link></p>
          <div className="flex gap-4 text-sm">
            <Link href="/login/empresa" className="hover:text-zinc-900">Empresa</Link>
            <Link href="/login/recreador" className="hover:text-zinc-900">Recreador</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
