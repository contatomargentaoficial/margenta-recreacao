# Testes E2E (Playwright)

Testam, como um usuário de verdade, os fluxos que não podem quebrar:

| Arquivo | O que cobre |
|---|---|
| `01-cadastro-login` | Cadastro/login de empresa e recreador, erros de login, área errada, páginas protegidas |
| `02-evento-convite` | Empresa cria evento → convite chega ao recreador com o talento → aceite, recusa, desistência, **limite de vagas** (inclusive dois aceitando ao mesmo tempo) |
| `03-plano-admin` | **Teste grátis de 1 evento** e bloqueio (tela e banco), "Já paguei", **/admin libera e bloqueia**, empresa não consegue se liberar sozinha |
| `04-link-equipe-privacidade` | Link de convite da equipe, recreador privado invisível para concorrentes, telefone/PIX protegidos, visitante sem login |
| `13-avisos-desistencia-recusa` | Avisos de desistência (empresa) e de recusa pela empresa (recreador); vaga que abre reavisa/reconvida sem reenviar a quem recusou |

## Banco de teste (nunca produção)

Os testes sobem um **Supabase local e descartável** em Docker (`e2e/supabase/config.toml`)
e montam o banco com `supabase/schema.sql` + migrações (`e2e/scripts/preparar-banco.sh`).
O código de apoio (`helpers/banco.ts`) **se recusa a rodar** contra um Supabase que não seja local.

Migração nova: entra sozinha (ordem de nome). Se ela depender de outra que vem depois
no nome, ponha na lista `ORDEM` do `preparar-banco.sh`.

## No GitHub Actions

`.github/workflows/e2e.yml` roda a cada push e pull request. Se falhar, baixe o artefato
`relatorio-playwright` (vídeo, print e trace de cada teste que quebrou).

## Na sua máquina (precisa de Docker e Supabase CLI)

```bash
npx supabase@2.122.1 start --workdir e2e
bash e2e/scripts/preparar-banco.sh
npx supabase@2.122.1 status --workdir e2e -o env   # copie API_URL, ANON_KEY e SERVICE_ROLE_KEY
export SUPABASE_URL=... SUPABASE_ANON_KEY=... SUPABASE_SERVICE_ROLE_KEY=...
cd e2e && npm ci && npx playwright install chromium && npx playwright test
npx supabase@2.122.1 stop --workdir e2e --no-backup   # apaga tudo no fim
```
