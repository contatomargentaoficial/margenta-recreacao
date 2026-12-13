import Link from 'next/link';

export const metadata = {
  title: 'Termos de uso e privacidade | Margenta Recreação',
};

// Versão inicial em linguagem simples. Revisar com um advogado antes de escalar a operação.
export default function Privacidade() {
  return (
    <main className="min-h-screen bg-gray-50 px-4 py-12">
      <article className="mx-auto max-w-2xl space-y-6 rounded-2xl bg-white p-8 text-gray-700 shadow-sm">
        <header>
          <h1 className="text-3xl font-black text-gray-900">Termos de uso e privacidade</h1>
          <p className="text-sm text-gray-500 mt-1">Margenta Soluções &amp; Sistemas · atualizado em dezembro de 2026</p>
        </header>

        <section className="space-y-2">
          <h2 className="text-xl font-bold text-gray-900">O que é a Margenta Recreação</h2>
          <p>Um sistema que ajuda empresas de recreação a montar a equipe de cada evento. A empresa cria o evento e convida recreadores; o recreador vê os detalhes e aceita ou recusa.</p>
          <p>A Margenta não contrata recreadores nem organiza os eventos. O acordo de trabalho, o cachê e o pagamento são combinados entre a empresa e o recreador.</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold text-gray-900">Preços</h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>Recreador: grátis.</li>
            <li>Empresa: 1 evento grátis para testar. Depois, R$ 150 por mês, com eventos ilimitados. Sem fidelidade.</li>
            <li>Com a mensalidade em atraso, a empresa não cria novos eventos até regularizar.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold text-gray-900">Quais dados guardamos</h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>Empresa: nome, nome da empresa, e-mail, eventos criados e situação da assinatura.</li>
            <li>Recreador: nome, e-mail, WhatsApp, chave PIX (opcional), talentos e respostas aos convites.</li>
            <li>Evento: data, horário, endereço, cachê, instruções e o nome do cliente.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold text-gray-900">Quem vê o quê</h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>Empresas veem o nome e os talentos dos recreadores que podem convidar.</li>
            <li>O WhatsApp do recreador só aparece para a empresa depois que ele aceita um evento dela (ou se ele faz parte da equipe dela).</li>
            <li>A chave PIX do recreador só aparece para a empresa do evento que ele confirmou, para ela pagar o cachê. O e-mail não aparece para nenhuma empresa.</li>
            <li>O recreador convidado vê os detalhes do evento, mas não o nome do cliente. O contato do dia só aparece para quem confirmou.</li>
            <li>Todo recreador começa privado: só aparece para as empresas da rede se escolher. Quem entra pelo link de uma empresa fica visível para ela.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold text-gray-900">Para que usamos os dados</h2>
          <p>Só para fazer o sistema funcionar: enviar convites, mostrar a escala, cobrar a assinatura e dar suporte. Não vendemos dados.</p>
          <p>Os dados ficam guardados no Supabase (servidores no Brasil, em São Paulo).</p>
          <p>Taxa de intermediação: quando existir a contratação pela vitrine pública, a empresa pagará 10% sobre o valor contratado por ela. Isso será avisado antes de valer e nunca é descontado do cachê do recreador.</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold text-gray-900">Seus direitos (LGPD)</h2>
          <p>Você pode pedir para ver, corrigir ou apagar seus dados a qualquer momento. O recreador também corrige telefone, PIX e talentos direto no Perfil do app.</p>
          <p>Contato: <a className="text-indigo-600 underline" href="mailto:contatomargentaoficial@gmail.com">contatomargentaoficial@gmail.com</a></p>
        </section>

        <p className="pt-4 text-sm"><Link href="/" className="text-indigo-600 underline">Voltar para o início</Link></p>
      </article>
    </main>
  );
}
