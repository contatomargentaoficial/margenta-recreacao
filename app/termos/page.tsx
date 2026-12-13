import Link from 'next/link';

export const metadata = {
  title: 'Termos de uso | Margenta Recreação',
};

// Texto em linguagem simples, sem revisão de advogado (ver aviso na página). Revisar quando houver orçamento. Ao mudar o texto, subir VERSAO_TERMOS (lib/lgpd.ts).
export default function Termos() {
  return (
    <main className="min-h-screen bg-gray-50 px-4 py-12">
      <article className="mx-auto max-w-2xl space-y-6 rounded-2xl bg-white p-8 text-gray-700 shadow-sm">
        <header>
          <h1 className="text-3xl font-black text-gray-900">Termos de uso</h1>
          <p className="text-sm text-gray-500 mt-1">Margenta Soluções &amp; Sistemas · dezembro de 2026</p>
        </header>

        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="note">
          Estes textos usam linguagem simples e foram preparados sem advogado; não substituem consultoria jurídica e podem mudar. Avisaremos quando mudarem.
        </p>

        <section className="space-y-2">
          <h2 className="text-xl font-bold text-gray-900">1. O serviço</h2>
          <p>A Margenta Recreação é um sistema para empresas de recreação montarem a escala de cada evento e para recreadores responderem aos convites. A Margenta é apenas uma intermediadora de tecnologia: não é empregadora, agenciadora nem parte do contrato entre empresa e recreador. O acordo de trabalho, o cachê e o pagamento são combinados entre eles. Não há vínculo de emprego entre a Margenta e o recreador.</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold text-gray-900">2. Sua conta</h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>Use dados verdadeiros e mantenha sua senha em segredo. Você responde pelo que acontece na sua conta.</li>
            <li>Você precisa ter 18 anos completos ou mais. Não é permitido criar conta para menor de 18 anos; se descobrirmos, a conta pode ser encerrada.</li>
            <li>Empresa: quem cria a conta declara ter poderes para representar a empresa.</li>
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
            <li>Empresa: 1 evento grátis para testar; depois, R$ 150 por mês (plano único), com eventos ilimitados e sem fidelidade. Você pode cancelar quando quiser; o cancelamento vale para as próximas mensalidades, e o que já foi pago não é devolvido, salvo o que a lei garantir.</li>
            <li>Mensalidade em atraso: a empresa não cria novos eventos até regularizar e, depois de 5 dias de atraso, deixa de aparecer na vitrine pública (quando ela existir). Eventos já confirmados continuam valendo.</li>
            <li>Comissão: em eventos fechados pela vitrine pública (quando existir), a empresa paga à Margenta 10% do valor contratado. A comissão é paga pela empresa, nunca é descontada do cachê do recreador, e será avisada antes de valer.</li>
            <li>O recreador não paga nada à Margenta. O cachê é combinado e pago diretamente pela empresa, fora do sistema; a Margenta não recebe nem repassa o cachê.</li>
            <li>Mudanças de preço serão avisadas antes de valerem.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold text-gray-900">5. Selo Verificado</h2>
          <p>O selo indica que a Margenta conferiu os documentos enviados pelo recreador. Não é garantia da qualidade do trabalho nem recomendação da Margenta.</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold text-gray-900">6. Responsabilidade</h2>
          <p>Fazemos o possível para o sistema ficar no ar e correto, mas ele é oferecido como está, e pode ter interrupções. A Margenta não responde pela relação entre empresa e recreador, pelo evento em si (qualidade, atrasos, faltas, acidentes), pelo pagamento do cachê, pelas obrigações trabalhistas, fiscais e de segurança de cada um, nem por combinados feitos fora do sistema. Cada empresa e cada recreador responde pelos seus atos e pelo que contrata. Nada aqui afasta direitos que a lei garante ao consumidor.</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold text-gray-900">7. Seus dados</h2>
          <p>Como tratamos seus dados está na <Link href="/privacidade" className="text-indigo-600 underline">Política de Privacidade</Link>. Dúvidas ou pedidos: <a className="text-indigo-600 underline" href="mailto:contatomargentaoficial@gmail.com">contatomargentaoficial@gmail.com</a>.</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold text-gray-900">8. Mudanças e foro</h2>
          <p>Podemos atualizar estes termos e avisaremos pelo sistema. Estes termos seguem as leis do Brasil. Para resolver conflitos, fica eleito o foro da comarca do domicílio do consumidor, quando houver relação de consumo; nos demais casos (como entre empresas), o foro da comarca onde a Margenta tem sede.</p>
        </section>

        <p className="pt-4 text-sm"><Link href="/privacidade" className="text-indigo-600 underline">Política de Privacidade</Link> · <Link href="/" className="text-indigo-600 underline">Voltar para o início</Link></p>
      </article>
    </main>
  );
}
