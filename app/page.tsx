import Link from 'next/link';
import {
  ArrowRight, BellRing, CalendarPlus, CheckCircle, ChevronDown, MessageCircle,
  ClipboardList, Sparkles, UserCheck, Users, X, Check, Wallet, Gift
} from 'lucide-react';

const btnBase = 'inline-flex items-center justify-center gap-2 rounded-xl px-8 py-4 text-lg font-semibold transition-all duration-300 hover:-translate-y-0.5 active:scale-95 focus:outline-none focus:ring-2 focus:ring-offset-2';
const btnPrimary = `${btnBase} bg-amber-400 text-indigo-950 shadow-lg shadow-black/20 hover:bg-amber-300 focus:ring-amber-300`;
const btnGhost = `${btnBase} border border-white/30 bg-white/10 text-white hover:bg-white/20 focus:ring-white`;
const btnSolid = `${btnBase} bg-indigo-600 text-white shadow-md shadow-indigo-200 hover:bg-indigo-700 focus:ring-indigo-500`;
const btnOutline = `${btnBase} border-2 border-indigo-600 text-indigo-600 hover:bg-indigo-50 focus:ring-indigo-500`;

const problems = [
  'Grupo de WhatsApp com dezenas de mensagens para fechar uma escala',
  'Ligar um por um até achar quem pode no sábado',
  'Descobrir na véspera que o garçom não vem e a vaga está aberta',
  'Planilha desatualizada e ninguém sabe quem confirmou'
];

const empresaBenefits = [
  { icon: BellRing, title: 'Convite só para quem tem o talento', desc: 'Você informa o que precisa (garçom, mágico, pintor de rosto, monitor...) e o convite chega só para os recreadores com aquele talento.' },
  { icon: CheckCircle, title: 'Confirmação com um toque', desc: 'O recreador vê data, local e cachê e aceita ou recusa na hora. Você acompanha quantas vagas já foram preenchidas.' },
  { icon: CalendarPlus, title: 'Vaga desistiu? Reabre sozinha', desc: 'Se alguém recusa ou sai, a vaga volta a ficar aberta para os outros. Sem refazer a escala do zero.' },
  { icon: MessageCircle, title: 'WhatsApp quando precisar', desc: 'Veja o contato de quem confirmou e fale com um toque. O WhatsApp continua sendo seu, só que sem virar bagunça.' },
  { icon: Users, title: 'Sua equipe, só sua', desc: 'Convide seu time por link. Os talentos de cada um ficam salvos e sua equipe fica só com você. Ninguém de fora enxerga seus recreadores.' },
  { icon: ClipboardList, title: 'Organização de clientes (em breve)', desc: 'Estamos preparando um módulo básico de CRM para acompanhar clientes e eventos. Empresas fundadoras ajudam a decidir o que entra primeiro.' },
];

const steps = [
  { n: '1', t: 'Crie o evento', d: 'Data, horário, local, talentos necessários e cachê. Leva menos de um minuto.' },
  { n: '2', t: 'Recreadores recebem o convite', d: 'Quem tem o talento certo é avisado no celular e vê tudo antes de decidir.' },
  { n: '3', t: 'Escala fechada', d: 'Você vê quem confirmou, com o contato de cada um. Faltou alguém? A vaga reabre.' }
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
    <div className="min-h-screen bg-gray-50 text-gray-900">
      {/* Topo */}
      <header className="relative overflow-hidden bg-gradient-to-br from-violet-700 via-indigo-700 to-indigo-900 text-white">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(255,255,255,0.3),transparent_50%)] opacity-30" />
        <nav className="relative container px-4 py-5 flex items-center justify-between">
          <span className="font-black tracking-tight text-lg">Margenta Recreação</span>
          <Link href="/login" className="text-sm font-semibold text-indigo-100 hover:text-white underline-offset-4 hover:underline">Entrar</Link>
        </nav>
        <div className="relative container px-4 pt-12 pb-24 md:pt-20 md:pb-32">
          <div className="max-w-3xl mx-auto text-center">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/10 border border-white/20 mb-6">
              <Sparkles className="w-4 h-4 text-amber-300" />
              <span className="text-xs font-bold tracking-wide uppercase">Vagas para empresas fundadoras</span>
            </div>
            <h1 className="text-4xl sm:text-5xl md:text-6xl font-black tracking-tight leading-[1.1] mb-6">
              Feche a escala do evento <span className="text-amber-300">sem correr atrás de ninguém</span>
            </h1>
            <p className="text-lg md:text-2xl text-indigo-100 mb-10 max-w-2xl mx-auto leading-relaxed">
              Organize a sua equipe de recreação em um só lugar: crie o evento, convide por talento e veja quem confirmou. Sem grupo de WhatsApp e sem planilha.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link href="/login/empresa" className={`${btnPrimary} w-full sm:w-auto`}>Testar grátis com 1 evento <ArrowRight className="w-5 h-5" /></Link>
              <Link href="/login/recreador" className={`${btnGhost} w-full sm:w-auto`}>Sou recreador</Link>
            </div>
            <ul className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-indigo-200">
              <li className="flex items-center gap-1.5"><Check className="w-4 h-4" /> 1 evento grátis para testar</li>
              <li className="flex items-center gap-1.5"><Check className="w-4 h-4" /> Sem fidelidade</li>
              <li className="flex items-center gap-1.5"><Check className="w-4 h-4" /> Funciona no celular</li>
            </ul>
          </div>
        </div>
      </header>

      {/* Dor */}
      <section className="container px-4 py-16 md:py-20">
        <div className="max-w-3xl mx-auto text-center mb-10">
          <h2 className="text-3xl md:text-4xl font-black mb-4">Escalar recreador não precisa ser um perrengue</h2>
          <p className="text-lg text-gray-600">Se isso soa familiar, o Margenta foi feito para você:</p>
        </div>
        <ul className="grid sm:grid-cols-2 gap-4 max-w-4xl mx-auto">
          {problems.map(p => (
            <li key={p} className="flex items-start gap-3 bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
              <span className="mt-0.5 flex-none w-6 h-6 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center"><X className="w-4 h-4" /></span>
              <span className="text-gray-700">{p}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* Como funciona */}
      <section id="como-funciona" className="bg-white border-y border-gray-100 py-16 md:py-20">
        <div className="container px-4">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-3xl md:text-4xl font-black mb-4">Como funciona</h2>
            <p className="text-lg text-gray-600">Três passos, do evento criado à escala fechada.</p>
          </div>
          <div className="grid md:grid-cols-3 gap-10 max-w-5xl mx-auto">
            {steps.map(s => (
              <div key={s.n} className="text-center">
                <div className="w-16 h-16 bg-indigo-600 text-white rounded-full flex items-center justify-center text-2xl font-black mx-auto mb-5 ring-8 ring-indigo-100">{s.n}</div>
                <h3 className="text-xl font-bold mb-2">{s.t}</h3>
                <p className="text-gray-600 max-w-xs mx-auto">{s.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Para empresas */}
      <section id="empresas" className="container px-4 py-16 md:py-20">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <span className="inline-block text-xs font-bold uppercase tracking-wide text-indigo-700 bg-indigo-100 rounded-full px-3 py-1 mb-4">Para empresas</span>
          <h2 className="text-3xl md:text-4xl font-black mb-4">Tudo o que sua equipe precisa para escalar com segurança</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {empresaBenefits.map(f => (
            <div key={f.title} className="bg-white rounded-2xl border border-gray-100 p-7 shadow-lg shadow-gray-100/50 hover:shadow-xl hover:-translate-y-1 transition-all">
              <div className="w-14 h-14 rounded-2xl bg-indigo-600 text-white flex items-center justify-center mb-5 shadow-lg shadow-indigo-200"><f.icon className="w-7 h-7" /></div>
              <h3 className="text-xl font-bold mb-2">{f.title}</h3>
              <p className="text-gray-600 leading-relaxed">{f.desc}</p>
            </div>
          ))}
        </div>
        <div className="mt-10 text-center">
          <Link href="/login/empresa" className={`${btnSolid} w-full sm:w-auto`}>Criar minha conta de empresa <ArrowRight className="w-5 h-5" /></Link>
        </div>
      </section>

      {/* Para recreadores */}
      <section id="recreadores" className="bg-emerald-50 border-y border-emerald-100 py-16 md:py-20">
        <div className="container px-4">
          <div className="max-w-4xl mx-auto grid md:grid-cols-2 gap-10 items-center">
            <div>
              <span className="inline-block text-xs font-bold uppercase tracking-wide text-emerald-800 bg-emerald-100 rounded-full px-3 py-1 mb-4">Para recreadores</span>
              <h2 className="text-3xl md:text-4xl font-black mb-4">Receba convites de eventos. De graça, sempre.</h2>
              <p className="text-lg text-gray-700 mb-6">Cadastre seus talentos uma vez e receba no celular só os convites que combinam com você, com data, local e cachê à vista.</p>
              <Link href="/login/recreador" className={`${btnBase} bg-emerald-600 text-white shadow-md shadow-emerald-200 hover:bg-emerald-700 focus:ring-emerald-500 w-full sm:w-auto`}>Quero receber convites <ArrowRight className="w-5 h-5" /></Link>
            </div>
            <ul className="space-y-4">
              {[
                { icon: Gift, t: '100% gratuito', d: 'Sem mensalidade e sem taxa para o recreador.' },
                { icon: UserCheck, t: 'Você decide', d: 'Aceite ou recuse cada convite com um toque, sem ligação nem grupo.' },
                { icon: Wallet, t: 'Cachê claro antes de aceitar', d: 'Valor, horário e local aparecem no convite.' },
                { icon: Users, t: 'Várias equipes, um só perfil', d: 'Entre para quantas equipes quiser.' }
              ].map(i => (
                <li key={i.t} className="flex items-start gap-4 bg-white rounded-2xl p-4 shadow-sm border border-emerald-100">
                  <span className="flex-none w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center"><i.icon className="w-5 h-5" /></span>
                  <div><p className="font-bold">{i.t}</p><p className="text-sm text-gray-600">{i.d}</p></div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Preço */}
      <section id="preco" className="container px-4 py-16 md:py-20">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <h2 className="text-3xl md:text-4xl font-black mb-4">Preço simples, um plano só</h2>
          <p className="text-lg text-gray-600">Teste antes de pagar. Cancele quando quiser.</p>
        </div>
        <div className="grid md:grid-cols-2 gap-6 max-w-3xl mx-auto">
          <div className="bg-indigo-600 text-white rounded-3xl p-8 shadow-2xl shadow-indigo-200">
            <p className="text-sm font-bold uppercase tracking-wide text-indigo-200 mb-2">Empresa fundadora</p>
            <p className="text-5xl font-black">R$ 150<span className="text-xl font-semibold text-indigo-200"> /mês</span></p>
            <ul className="mt-6 space-y-3 text-indigo-50">
              {['Eventos ilimitados', 'Convites por talento', 'Sua equipe e seus recreadores no mesmo lugar', 'Sem fidelidade'].map(i => (
                <li key={i} className="flex items-start gap-2"><Check className="w-5 h-5 flex-none text-amber-300 mt-0.5" />{i}</li>
              ))}
            </ul>
            <Link href="/login/empresa" className={`${btnPrimary} w-full mt-8`}>Começar com 1 evento grátis</Link>
          </div>
          <div className="bg-white rounded-3xl p-8 border border-emerald-200 shadow-lg">
            <p className="text-sm font-bold uppercase tracking-wide text-emerald-700 mb-2">Recreador</p>
            <p className="text-5xl font-black">Grátis</p>
            <ul className="mt-6 space-y-3 text-gray-700">
              {['Cadastro gratuito', 'Convites de várias equipes', 'Sem taxa, sem mensalidade'].map(i => (
                <li key={i} className="flex items-start gap-2"><Check className="w-5 h-5 flex-none text-emerald-600 mt-0.5" />{i}</li>
              ))}
            </ul>
            <Link href="/login/recreador" className={`${btnOutline} w-full mt-8 border-emerald-600 text-emerald-700 hover:bg-emerald-50 focus:ring-emerald-500`}>Criar perfil de recreador</Link>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="bg-white border-t border-gray-100 py-16 md:py-20">
        <div className="container px-4 max-w-3xl mx-auto">
          <h2 className="text-3xl md:text-4xl font-black text-center mb-10">Perguntas frequentes</h2>
          <div className="space-y-3">
            {faqs.map(f => (
              <details key={f.q} className="group bg-gray-50 rounded-2xl border border-gray-100 px-5 py-4 open:bg-white open:shadow-sm">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-bold">
                  {f.q}
                  <ChevronDown className="w-5 h-5 flex-none text-indigo-600 transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-3 text-gray-600 leading-relaxed">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* CTA final */}
      <section className="container px-4 py-16 md:py-20">
        <div className="max-w-4xl mx-auto bg-gradient-to-br from-violet-700 to-indigo-800 rounded-[2rem] p-8 md:p-12 text-center text-white shadow-2xl shadow-indigo-200">
          <h2 className="text-3xl md:text-4xl font-black mb-4">Sua próxima escala pode ficar pronta hoje</h2>
          <p className="text-indigo-100 text-lg mb-8 max-w-xl mx-auto">Crie sua conta, cadastre 1 evento e veja o convite chegando nos recreadores certos. Sem cartão e sem compromisso.</p>
          <div className="flex flex-col sm:flex-row justify-center gap-4">
            <Link href="/login/empresa" className={`${btnPrimary} w-full sm:w-auto`}>Testar grátis agora <ArrowRight className="w-5 h-5" /></Link>
            <Link href="/login/recreador" className={`${btnGhost} w-full sm:w-auto`}>Sou recreador</Link>
          </div>
        </div>
      </section>

      <footer className="bg-gray-900 text-gray-400 py-10">
        <div className="container px-4 flex flex-col md:flex-row items-center justify-between gap-4 text-center">
          <p className="font-bold text-white">Margenta Recreação</p>
          <p className="text-sm"><Link href="/termos" className="underline hover:text-white">Termos de uso</Link> • <Link href="/privacidade" className="underline hover:text-white">Privacidade</Link></p>
          <div className="flex gap-4 text-sm">
            <Link href="/login/empresa" className="hover:text-white">Empresa</Link>
            <Link href="/login/recreador" className="hover:text-white">Recreador</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
