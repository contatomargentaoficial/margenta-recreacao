import Link from 'next/link';

export const metadata = {
  title: 'Termos de uso e privacidade | Margenta Recreação',
};

// RASCUNHO em linguagem simples. Revisar com um advogado antes de publicar/escalar. Ao mudar o texto, subir VERSAO_TERMOS (lib/lgpd.ts).
export default function Privacidade() {
  return (
    <main className="min-h-screen bg-gray-50 px-4 py-12">
      <article className="mx-auto max-w-2xl space-y-6 rounded-2xl bg-white p-8 text-gray-700 shadow-sm">
        <header>
          <h1 className="text-3xl font-black text-gray-900">Termos de uso e privacidade</h1>
          <p className="text-sm text-gray-500 mt-1">Margenta Soluções &amp; Sistemas · atualizado em dezembro de 2026</p>
        </header>

        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="note">
          Rascunho em revisão jurídica. O texto pode mudar antes da versão final; avisaremos quando mudar.
        </p>

        <section className="space-y-2">
          <h2 className="text-xl font-bold text-gray-900">Quem é o responsável pelos seus dados</h2>
          <p>A Margenta Soluções &amp; Sistemas decide como os dados são usados (na LGPD, é a controladora). Para falar sobre seus dados, escreva para <a className="text-indigo-600 underline" href="mailto:contatomargentaoficial@gmail.com">contatomargentaoficial@gmail.com</a>. Esse e-mail é o canal do titular e do encarregado de dados.</p>
        </section>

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
            <li>Empresa: nome, nome da empresa, e-mail, CPF ou CNPJ, endereço (CEP, rua, número, complemento, bairro, cidade e estado), eventos criados e situação da assinatura.</li>
            <li>Recreador: nome, e-mail, WhatsApp, chave PIX (opcional), apresentação, talentos, foto e respostas aos convites.</li>
            <li>Documentos do recreador (RG ou CNH, frente e verso, e CPF), enviados por ele para a conferência do selo Verificado.</li>
            <li>Avisos no celular: o código do aparelho, se você ligar os avisos.</li>
            <li>Seu aceite destes termos: data e versão do texto.</li>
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
            <li>O CPF ou CNPJ e o endereço da empresa ficam guardados com acesso restrito: só a própria empresa e a equipe da Margenta veem. Recreadores e outras empresas não veem esses dados.</li>
            <li>Todo recreador começa privado: só aparece para as empresas da rede se escolher. Quem entra pelo link de uma empresa fica visível para ela.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold text-gray-900">Foto e documentos</h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>Os documentos ficam em armazenamento privado. Só você e a equipe da Margenta que faz a conferência conseguem abrir. Nenhuma empresa vê seus documentos.</li>
            <li>Usamos os documentos só para conferir quem você é e liberar o selo Verificado. Eles não são usados para outra finalidade.</li>
            <li>A foto aparece para as empresas que podem ver seu perfil. Não usamos reconhecimento facial nem biometria.</li>
            <li>Você apaga a foto e os documentos quando quiser, ou todos de uma vez ao excluir a conta.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold text-gray-900">Para que usamos os dados</h2>
          <p>Só para fazer o sistema funcionar: enviar convites, mostrar a escala, cobrar a assinatura e dar suporte. Não vendemos dados.</p>
          <p>O CPF ou CNPJ e o endereço da empresa servem para identificar quem contrata o serviço, emitir cobrança e nota, evitar cadastros duplicados ou falsos e, no futuro, ajudar a empresa a ser encontrada por cidade ou bairro (mostraremos só cidade e bairro, nunca o número do documento).</p>
          <p>Base legal: execução do serviço que você pediu ao criar a conta (convites, escala, assinatura) e, para foto e selo Verificado, o seu consentimento, que você pode retirar a qualquer momento.</p>
          <p>Os dados ficam guardados no Supabase (servidores no Brasil, em São Paulo), e o site roda na Vercel. Eles tratam os dados só para nos prestar o serviço.</p>
          <p>Guardamos seus dados enquanto a conta existir. Ao excluir a conta, apagamos seus dados e arquivos; podemos guardar só o que a lei exigir (por exemplo, registros de cobrança).</p>
          <p>Taxa de intermediação: quando existir a contratação pela vitrine pública, a empresa pagará 10% sobre o valor contratado por ela. Isso será avisado antes de valer e nunca é descontado do cachê do recreador.</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-bold text-gray-900">Seus direitos (LGPD)</h2>
          <p>Você pode pedir para ver, corrigir, baixar ou apagar seus dados e retirar o consentimento a qualquer momento. No app, em &ldquo;Meus dados e privacidade&rdquo;, você baixa seus dados e exclui a conta sozinho. O recreador também corrige telefone, PIX e talentos no Perfil.</p>
          <p>Para os outros pedidos, ou se algo der errado, escreva para: <a className="text-indigo-600 underline" href="mailto:contatomargentaoficial@gmail.com">contatomargentaoficial@gmail.com</a></p>
        </section>

        <p className="pt-4 text-sm"><Link href="/termos" className="text-indigo-600 underline">Termos de uso</Link> · <Link href="/" className="text-indigo-600 underline">Voltar para o início</Link></p>
      </article>
    </main>
  );
}
