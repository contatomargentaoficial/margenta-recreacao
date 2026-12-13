import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Zap, Calendar, Users, CheckCircle, Smartphone, Shield, ArrowRight, Star, Clock } from 'lucide-react';

const features = [
  { icon: Zap, title: 'Só convite que combina com você', desc: 'Quando uma equipe cria um evento, o convite chega no seu celular se você tem o talento procurado (garçom, mágico, pintor de rosto...). Você vê data, local e cachê antes de decidir.' },
  { icon: CheckCircle, title: 'Resposta em 1 Toque', desc: 'Gostou? Aceite com um toque. Não pode? Recuse e pronto. Sem ligação, sem grupo de WhatsApp para rolar.' },
  { icon: Calendar, title: 'Quem vai, em um só lugar', desc: 'Veja quem confirmou, quantas vagas faltam e fale com cada um no WhatsApp com um toque.' },
  { icon: Smartphone, title: 'App sem instalar', desc: 'Funciona direto no navegador como PWA. Instala na tela inicial sem passar pela loja.' },
  { icon: Users, title: 'Sua equipe organizada', desc: 'Convide seu time por link. Os talentos de cada um ficam no app, e sua equipe fica só com você.' },
  { icon: Shield, title: '100% grátis para você', desc: 'Receba convites de várias equipes, entre para quantas quiser e escolha quando quer ficar visível. Você nunca paga mensalidade nem taxa.' }
];

export default function Home() {
  return (
    <div className="min-h-screen bg-gray-50">
      {/* Hero */}
      <header className="relative overflow-hidden bg-gradient-to-br from-violet-700 via-indigo-700 to-indigo-900 text-white">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(255,255,255,0.3),transparent_50%)] opacity-30" />
        <div className="relative container px-4 py-24 md:py-36">
          <div className="max-w-3xl mx-auto text-center">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/10 backdrop-blur border border-white/20 mb-6">
              <span className="w-2 h-2 bg-emerald-400 rounded-full animate-pulse" />
              <span className="text-xs font-bold tracking-wide uppercase">Margenta Recreação</span>
            </div>
            <h1 className="text-5xl md:text-6xl font-black tracking-tight leading-[1.1] mb-6">
              Escale recreadores<br />em <span className="text-amber-300">30 segundos</span>
            </h1>
            <p className="text-xl md:text-2xl text-indigo-100 mb-10 max-w-2xl mx-auto leading-relaxed">
              Crie o evento e o app convida na hora os recreadores com o talento certo.<br />Eles veem data, local e cachê e confirmam com um toque.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link href="/login/empresa"><Button size="lg" className="w-full sm:w-auto px-10">Quero escalar minha equipe <ArrowRight className="w-5 h-5 ml-2" /></Button></Link>
              <Link href="/login/recreador"><Button size="lg" variant="outline" className="w-full sm:w-auto px-10 bg-white/10 border-white/30 text-white hover:bg-white/20">Entrar como recreador</Button></Link>
            </div>
            <div className="mt-8 flex flex-wrap justify-center gap-4 text-sm text-indigo-200">
              <span className="flex items-center gap-1"><Shield className="w-4 h-4" /> Teste com 1 evento</span>
              <span className="flex items-center gap-1"><Clock className="w-4 h-4" /> Convite por talento</span>
              <span className="flex items-center gap-1"><CheckCircle className="w-4 h-4" /> Funciona no celular</span>
            </div>
          </div>
        </div>
        <div className="absolute bottom-0 left-0 right-0 h-20 bg-gradient-to-t from-gray-50 to-transparent" />
      </header>

      {/* Features */}
      <section className="container px-4 -mt-10 relative z-10 mb-24">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {features.map((f, i) => (
            <Card key={i} className="p-7 hover:shadow-xl hover:-translate-y-1.5 border-none shadow-lg shadow-gray-100/50">
              <div className="w-14 h-14 rounded-2xl bg-indigo-600 text-white flex items-center justify-center mb-5 shadow-lg shadow-indigo-200">
                <f.icon className="w-7 h-7" />
              </div>
              <h3 className="text-xl font-bold text-gray-900 mb-2">{f.title}</h3>
              <p className="text-gray-600 leading-relaxed">{f.desc}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="bg-white border-y border-gray-100 py-20">
        <div className="container px-4">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <h2 className="text-3xl md:text-5xl font-black text-gray-900 mb-4">Como funciona?</h2>
            <p className="text-lg text-gray-600">Três passos. Menos de um minuto.</p>
          </div>
          <div className="grid md:grid-cols-3 gap-8 max-w-5xl mx-auto">
            {[
              { n: '1', t: 'Você cria o evento', d: 'Informe data, horário, local, tipo de profissional e valor do cachê.' },
              { n: '2', t: 'O recreador confirma', d: 'Ele vê data, local, cachê e instruções no celular. Quem confirma primeiro fica com a vaga.' },
              { n: '3', t: 'Escala fechada!', d: 'Você vê quem confirmou, com o WhatsApp de cada um. Alguém desistiu? A vaga reabre para os outros.' }
            ].map(s => (
              <div key={s.n} className="text-center">
                <div className="w-16 h-16 bg-indigo-600 text-white rounded-full flex items-center justify-center text-2xl font-black mx-auto mb-5 ring-8 ring-indigo-100">{s.n}</div>
                <h3 className="text-xl font-bold text-gray-900 mb-2">{s.t}</h3>
                <p className="text-gray-600 max-w-xs mx-auto">{s.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Free banner */}
      <section className="container px-4 py-20">
        <div className="max-w-4xl mx-auto bg-indigo-600 rounded-[2rem] p-8 md:p-12 text-center text-white shadow-2xl shadow-indigo-200 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full -mr-20 -mt-20 blur-2xl" />
          <div className="relative">
            <Star className="w-12 h-12 mx-auto mb-4 text-amber-300 fill-amber-300" />
            <h2 className="text-3xl md:text-4xl font-black mb-4">Para empresas: teste e depois assine</h2>
            <p className="text-indigo-100 text-lg mb-8 max-w-xl mx-auto">Crie 1 evento para testar. Gostou? R$ 150/mês, com eventos ilimitados e sem fidelidade.</p>
            <div className="flex flex-col sm:flex-row justify-center gap-4">
              <Link href="/login/empresa"><Button size="lg" className="bg-white text-indigo-600 hover:bg-indigo-50 px-10 shadow-xl">Começar agora</Button></Link>
              <Link href="/login/recreador"><Button size="lg" variant="outline" className="border-white text-white hover:bg-white/10 px-10">Sou recreador</Button></Link>
            </div>
          </div>
        </div>
      </section>

      <footer className="bg-gray-900 text-gray-400 py-10">
        <div className="container px-4 flex flex-col md:flex-row items-center justify-between gap-4">
          <p className="font-bold text-white">Margenta Recreação</p>
          <p className="text-sm">Escalação de recreadores • <Link href="/termos" className="underline hover:text-white">Termos de uso</Link> • <Link href="/privacidade" className="underline hover:text-white">Privacidade</Link></p>
          <div className="flex gap-4 text-sm">
            <Link href="/login/empresa" className="hover:text-white">Proprietário</Link>
            <Link href="/recreador" className="hover:text-white">Recreador</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
