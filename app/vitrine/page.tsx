import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, BadgeCheck, MessageCircle, Search, ShieldCheck, Store } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Vitrine | Margenta',
  description: 'A Vitrine vai mostrar ao cliente final as empresas de recreação cadastradas na Margenta. Em breve.',
};

const itens = [
  { icon: Search, t: 'Encontre a recreação certa', d: 'Quem está organizando uma festa poderá conhecer empresas de recreação pela cidade, pelo tipo de festa e pelos serviços oferecidos.' },
  { icon: Store, t: 'Página de cada empresa', d: 'Nome, cidade, serviços e uma apresentação curta, montados com o que a empresa já cadastrou na Margenta.' },
  { icon: MessageCircle, t: 'Pedido de orçamento', d: 'O cliente poderá chamar a empresa direto para pedir um orçamento.' },
  { icon: BadgeCheck, t: 'Mais confiança', d: 'Empresas com cadastro completo poderão ganhar destaque.' },
];

export default function Vitrine() {
  return (
    <div className="min-h-screen bg-white text-zinc-900">
      <nav className="container px-4 py-5 flex items-center justify-between max-w-6xl mx-auto">
        <Link href="/" className="text-xl font-black tracking-tight text-zinc-900">
          Margenta<span className="text-[#ff3d9a]">.</span>
        </Link>
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-zinc-600 hover:text-zinc-900">
          <ArrowLeft className="w-4 h-4" /> Voltar ao início
        </Link>
      </nav>
      <main className="container px-4 pt-10 pb-20 max-w-4xl mx-auto" data-testid="vitrine-publica">
        <span className="inline-block rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">Em breve</span>
        <h1 className="mt-4 text-4xl md:text-6xl font-black tracking-tight leading-[1.05]">
          Vitrine <span className="text-[#d6006f]">Margenta</span>
        </h1>
        <p className="mt-5 text-lg md:text-xl text-zinc-600 leading-relaxed max-w-2xl">
          A Vitrine vai ser o lugar onde o cliente final conhece as empresas de recreação cadastradas na Margenta.
          Ela ainda está em construção e não está no ar.
        </p>
        <ul className="mt-10 grid sm:grid-cols-2 gap-4">
          {itens.map(i => (
            <li key={i.t} className="rounded-3xl border border-zinc-200 bg-white p-6">
              <div className="w-11 h-11 rounded-2xl bg-pink-50 text-[#d6006f] flex items-center justify-center mb-4"><i.icon className="w-5 h-5" /></div>
              <h2 className="text-lg font-bold mb-1">{i.t}</h2>
              <p className="text-zinc-500 leading-relaxed">{i.d}</p>
            </li>
          ))}
        </ul>
        <div className="mt-8 flex items-start gap-3 rounded-3xl border border-zinc-200 bg-zinc-50 p-5 text-sm text-zinc-700">
          <ShieldCheck className="w-5 h-5 shrink-0 text-emerald-600 mt-0.5" aria-hidden />
          <p>
            <strong>Nada é publicado hoje.</strong> Nenhuma empresa aparece ao público por enquanto. Quando a Vitrine abrir,
            cada empresa escolherá se quer aparecer. Dados de clientes e da equipe nunca vão para a Vitrine.
          </p>
        </div>
        <div className="mt-10 flex flex-col sm:flex-row gap-3">
          <Link href="/login/empresa" className="inline-flex items-center justify-center gap-2 rounded-full bg-[#d6006f] px-8 py-4 font-bold text-white hover:bg-[#ec0a82]">
            Cadastrar minha empresa <ArrowRight className="w-5 h-5" />
          </Link>
          <Link href="/" className="inline-flex items-center justify-center rounded-full border border-zinc-300 px-8 py-4 font-bold text-zinc-800 hover:bg-zinc-100">
            Voltar ao início
          </Link>
        </div>
      </main>
    </div>
  );
}
