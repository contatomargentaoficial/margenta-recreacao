import Link from 'next/link';

export const metadata = {
  title: 'Termos de uso | Margenta Recreação',
};

// RASCUNHO em linguagem simples. Revisar com um advogado antes de publicar/escalar. Ao mudar o texto, subir VERSAO_TERMOS (lib/lgpd.ts).
export default function Termos() {
  return (
    <main className="min-h-screen bg-gray-50 px-4 py-12">
      <article className="mx-auto max-w-2xl space-y-6 rounded-2xl bg-white p-8 text-gray-700 shadow-sm">
        <header>
          <h1 className="text-3xl font-black text-gray-900">Termos de uso</h1>
          <p className="text-sm text-gray-500 mt-1">Margenta Soluções &amp; Sistemas · dezembro de 2026</p>
        </header>

        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="note">
          Rascunho em revisão jurídica. O texto pode mudar antes da versão final; avisaremos quando mudar.
        </p>

        <section className="space-y-2">
          <h2 className="text-xl font-bold text-gray-900">1. O serviço</h2>
          <p>A Margenta Recreação é um sistema para empresas de recreação montarem a escala de cada evento e para recreadores responderem aos convites. A Margenta não é empregadora nem agenciadora: o acordo de trabalho, o cachê e o pagamento são combinados entre a empresa e o recreador.</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold text-gray-900">2. Sua conta</h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>Use dados verdadeiros e mantenha sua senha em segredo. Você responde pelo que acontece na sua conta.</li>
            <li>Você precisa ter 18 anos ou mais.</li>
            <li>Você pode excluir a conta quando quiser, em &ldquo;Meus dados e privacidade&rdquo;.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold text-gray-900">3. Regras de uso</h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>Não envie documentos falsos nem de outra pessoa, nem se passe por outra pessoa ou empresa.</li>
            <li>Os dados de contato que você vê (como WhatsApp e PIX) servem só para o evento em que você está envolvido. Não use para outra finalidade nem repasse a terceiros.</li>
            <li>Não use o sistema para assédio, fraude ou qualquer ato ilegal. Podemos suspender ou encerrar contas que descumprirem estas regras.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold text-gray-900">4. Preços e pagamento</h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>Recreador: grátis.</li>
            <li>Empresa: 1 evento grátis para testar; depois, R$ 150 por mês, com eventos ilimitados e sem fidelidade. Com a mensalidade em atraso, a empresa não cria novos eventos até regularizar.</li>
            <li>Mudanças de preço serão avisadas antes de valerem.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold text-gray-900">5. Selo Verificado</h2>
          <p>O selo indica que a Margenta conferiu os documentos enviados pelo recreador. Não é garantia da qualidade do trabalho nem recomendação da Margenta.</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold text-gray-900">6. Responsabilidade</h2>
          <p>Fazemos o possível para o sistema ficar no ar e correto, mas ele é oferecido como está, e pode ter interrupções. A Margenta não responde pela relação entre empresa e recreador, pelo evento em si, nem por combinados feitos fora do sistema.</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold text-gray-900">7. Seus dados</h2>
          <p>Como tratamos seus dados está na <Link href="/privacidade" className="text-indigo-600 underline">Política de Privacidade</Link>. Dúvidas ou pedidos: <a className="text-indigo-600 underline" href="mailto:contatomargentaoficial@gmail.com">contatomargentaoficial@gmail.com</a>.</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold text-gray-900">8. Mudanças e foro</h2>
          <p>Podemos atualizar estes termos e avisaremos pelo sistema. Fica eleito o foro da comarca do domicílio do usuário (a confirmar na revisão jurídica).</p>
        </section>

        <p className="pt-4 text-sm"><Link href="/privacidade" className="text-indigo-600 underline">Política de Privacidade</Link> · <Link href="/" className="text-indigo-600 underline">Voltar para o início</Link></p>
      </article>
    </main>
  );
}
