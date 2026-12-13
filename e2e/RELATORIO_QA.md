# Relatório de QA ponta a ponta · Margenta Recreação (12/12/2026)

**Como foi feito:** 35 verificações automáticas (Playwright) rodando o app de verdade (empresa, recreador e admin, cada um num navegador separado) contra um banco Supabase **descartável**, montado do zero com `schema.sql` + todas as migrações, dentro do GitHub Actions. Nada tocou a produção. Um segundo agente, independente, auditou os testes (achou 5 asserções fracas, já reforçadas) e leu o código atrás de bugs; cada bug apontado foi **reproduzido de verdade** antes de entrar nesta lista.

Versão testada: commit `8e51143` (branch `feat/mvp-escala-real`).

## Resultado

**30 de 30 fluxos críticos funcionam.** 5 bugs confirmados, nenhum bloqueia o lançamento sozinho.

### O que funciona (verificado)

- Cadastro e login de empresa e recreador, erros claros (senha errada, área errada), páginas protegidas.
- Empresa cria evento → só quem tem o talento recebe o convite → recreador aceita, recusa, muda de ideia, desiste (a vaga volta).
- **Limite de vagas**: o 2º recreador não fura a vaga, nem com a tela desatualizada, nem chamando a API, nem os dois ao mesmo tempo.
- **Teste grátis de 1 evento**: a tela pede para assinar, o banco barra o 2º evento mesmo pela API, apagar não "reseta".
- **/admin**: só o admin entra; "Já paguei" aparece para o admin; "Liberar 1 mês" ativa, registra o pagamento de R$ 150 e o vencimento +1 mês; "Bloquear" impede novos eventos; a empresa não consegue se liberar sozinha nem virar admin.
- Mudança de cachê/data devolve os confirmados a "pendente" com aviso; cancelamento avisa e trava o aceite; tirar da escala reabre a vaga.
- Choque de horário barrado; recreador pausado não recebe convite; evento com data passada é recusado pelo banco.
- Privacidade: link da equipe deixa o recreador privado e ligado à empresa; concorrente não vê recreador privado; telefone e PIX só aparecem para a empresa depois do aceite; visitante sem login não lê nada.

### Bugs confirmados (por prioridade)

| # | Gravidade | O que acontece | Onde |
|---|---|---|---|
| 1 | **Média** | Evento que pede muitos talentos (ex.: os 4 padrão + 1 com nome longo) **não salva**, e a mensagem é genérica ("Não foi possível salvar"). A soma dos nomes passa de 100 letras na coluna `perfil_exigido`. | `app/proprietario/page.tsx` (`talentos.join`) + `schema.sql` `VARCHAR(100)` |
| 2 | **Média** | No teste grátis, a empresa **não consegue adiar um evento no próprio dia** (ex.: festa às 18h adiada de manhã). Recebe "Este evento já aconteceu", o que é falso. | `20261212_escala_real.sql` (`OLD.data_evento <= hoje_br()`) |
| 3 | Baixa | Mudar a data **e** reduzir vagas na mesma edição é recusado ("já há mais confirmados"), mesmo que a mudança de data vá devolver todos para pendente. Contorno: salvar em duas vezes. | `trg_evento_antes_update` |
| 4 | Baixa | O contador "Convites (n)" do recreador conta evento já lotado (que ele não pode aceitar). | `app/recreador/page.tsx` |
| 5 | Cosmético | Recreador com conta que entra pelo link da equipe vê o aviso "Agora você faz parte da equipe" **duas vezes** (a função roda 2x, sem dano aos dados). | `components/auth/LoginForm.tsx` (submit + `SIGNED_IN`) |

Cada bug tem um teste em `e2e/tests/06-bugs-conhecidos.spec.ts` marcado como "falha esperada". Quando for corrigido, o CI avisa e basta tirar a marca.

### Achado já resolvido durante o QA

- O commit `80a2051` **não compilava** (faltava a biblioteca `sonner` no `package.json`). Se tivesse ido para a `main`, o deploy da Vercel quebraria. O commit seguinte (`8e51143`) corrigiu.

### Riscos de produto (não são bugs, precisam de decisão)

- **/admin "Liberar 1 mês" não pede confirmação nem tem desfazer.** Um clique errado registra R$ 150 de receita falsa e mais 1 mês de plano. Sugestão: confirmação + botão de estorno.
- Avisos no celular (push) na edição de evento podem não chegar a recém-convidados ou repetir para quem já foi avisado (lido no código, não reproduzido: push não roda no CI).
- "Chamar de novo" não confere se o recreador pausou os convites ou saiu da equipe (lido no código).
- A empresa não tem tela para ver a própria equipe (a função `minha_equipe()` existe, mas nenhuma tela usa).

## Como rodar de novo

Automático a cada push e pull request (`.github/workflows/e2e.yml`). Instruções locais em `e2e/README.md`.
