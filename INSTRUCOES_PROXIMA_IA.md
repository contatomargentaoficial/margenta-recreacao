# MARGENTA RECREAÇÃO - GUIA E CONTEXTO DE TRANSFERÊNCIA PARA NOVA IA / CONTA

> **Atenção para a nova IA:** Este arquivo contém todo o histórico, decisões estratégicas, regras de negócio e contexto técnico do projeto Margenta Recreação. Leia atentamente antes de responder ao usuário.

---

## 1. SOBRE A EMPRESA E VISÃO DO NEGÓCIO
- **Empresa:** Margenta Soluções & Sistemas (Produto: **Margenta Recreação**).
- **Público-Alvo:** 
  1. **Proprietários de empresas de recreação** (gestão de eventos, escalas e contratação).
  2. **Freelancers / Recreadores** (aplicativo mobile gratuito para receber convites e gerenciar agenda).
  3. **Cliente Final** (vitrine pública para contratação direta de recreadores ou empresas).
- **Premissa Fundamental:** O sistema é **100% gratuito para o recreador**.
- **Regra de Privacidade do Recreador:** No cadastro, o recreador escolhe se quer ser **privado** (visível apenas para a empresa que o cadastrou) ou **aberto para a rede Margenta** (visível para todas as empresas da rede).

---

## 2. ARQUITETURA TÉCNICA E STACK
- **Framework:** Next.js 15 (App Router), React 19, TypeScript.
- **Estilização:** Tailwind CSS (v4 via `@tailwindcss/postcss`).
- **Backend & Banco de Dados:** Supabase (PostgreSQL + Auth + Realtime + RLS).
- **PWA:** Service Worker configurado (`public/sw.js` e `components/PWAProvider.tsx`) para notificações push e funcionamento offline.
- **Hospedagem / Deploy:** Vercel com DNS gerenciado via Cloudflare (CNAME).
- **Repositório GitHub:** `https://github.com/contatomargentaoficial/margenta-recreacao.git`

---

## 3. ESTRUTURA DE ARQUIVOS CHAVE
- `app/proprietario/page.tsx`: Painel de Gestão do Proprietário (Criar, Editar, Excluir Eventos, Estatísticas de Cachê, Filtro por perfil).
- `app/recreador/page.tsx`: App Mobile-first para Recreadores (Visualizar convites, Aceitar/Recusar com 1 clique, Agenda).
- `lib/supabase.ts`: Instância do cliente Supabase.
- `lib/api.ts`: Funções de API tipadas (`fetchEventos`, `criarEvento`, `registrarProfissional`, `responderConvite`, `dispararConvitesParaEvento`).
- `supabase/schema.sql`: Definição das tabelas `eventos`, `profissionais` e `convites_escala`.
- `public/sw.js`: Service worker do PWA com suporte a Notificações Push.

---

## 4. O QUE JÁ FOI FEITO E TESTADO
- ✅ Setup inicial do Next.js 15 + Tailwind v4 + Lucide React.
- ✅ Conexão completa com Supabase real (sem dados mockados).
- ✅ Painel do Proprietário com integração ao Supabase (Criação de evento dispara convites para recreadores compatíveis).
- ✅ Modal de "Novo Evento" com contraste corrigido (`text-gray-900`) e select de perfil responsivo.
- ✅ App do Recreador com aceite/recusa instantâneos.
- ✅ Service Worker e suporte a PWA registrados no Layout base.

---

## 5. PENDÊNCIAS E PRÓXIMOS PASSOS (PARA A NOVA IA CONTINUAR)
1. **Autenticação Supabase Auth:**
   - Criar tela de Login/Cadastro para Proprietários.
   - Criar tela de Login/Cadastro para Recreadores (incluindo o checkbox "Privado" vs "Disponível na Rede").
2. **Vitrine Pública (Cliente Final):**
   - Página para cliente final buscar e contratar serviços de recreação ou profissionais autônomos.
3. **Notificações Push:**
   - Finalizar fluxo de envio de notificações via Web Push API quando um evento for criado.
4. **Reformulação do site (pendente, aguardando respostas do Leandro em 12/12/2026):**
   - [ ] Objetivo: vender a ferramenta a empresas de recreação ou divulgar a Margenta a quem contrata festas (buffets, hotéis, pais)?
   - [ ] Público principal: donos de empresa, recreadores ou contratantes?
   - [ ] Seções desejadas (serviços, fotos, depoimentos, preços, contato/WhatsApp, "trabalhe conosco").
   - [ ] Identidade visual: logo, cores, fotos próprias e sites de referência.
   - Depois das respostas: propor Opção A (rápida) e Opção B (completa) com prazo e recomendação, antes de construir.

5. **Mensalidade da empresa por PIX (EM ESPERA a pedido do Leandro, 12/12/2026):**
   - Código pronto na branch `feat/assinatura-empresa` (detalhes em `docs/ASSINATURA.md`). NÃO aplicar a migração `20261212_assinaturas.sql` nem fazer merge/publicar sem aprovação dele.
   - Decisões: R$ 150/mês plano único; teste = 1 evento grátis; atraso bloqueia novos eventos na hora; sai da vitrine após 5 dias; comissão futura de 10% paga pela empresa; agora PIX direto com conferência manual em `/admin`; depois Mercado Pago (Asaas descartado).
   - Pendências do Leandro:
     - [x] Chave PIX definida: `recmargenta@margenta.com.br` (Cloudflare Email Routing → contatomargentaoficial@gmail.com).
     - [x] Avisos de pagamento chegam no Gmail da Margenta (via recmargenta@).
     - [x] Recebedor: `Leandro Routh`, cidade: `Jundiai` → `NEXT_PUBLIC_PIX_NOME`, `NEXT_PUBLIC_PIX_CIDADE`, e `NEXT_PUBLIC_PIX_CHAVE=recmargenta@margenta.com.br` na Vercel.
     - [ ] Leandro cadastrar a chave no app do banco.
     - [x] Admin do `/admin`: `contatomargentaoficial@gmail.com` (já incluído na migração).
     - [ ] Aprovar: rodar a migração no Supabase, marcar o admin e fazer merge na main.

> Nota (12/12/2026): o service worker (`public/sw.js`) passou a usar network-first para páginas e cache-first só para `/_next/static/`. Antes ele servia páginas velhas para sempre. Ao mudar o SW, sempre trocar `CACHE_NAME`.

---

## 6. PROMPT PARA COPIAR E COLAR NA NOVA IA / CONTA CLAUDE

Ao iniciar uma nova sessão ou usar outra conta do Claude, copie e cole o texto abaixo no primeiro chat:

```text
Olá! Estou continuando o desenvolvimento do projeto "Margenta Recreação".
Por favor, leia o arquivo `INSTRUCOES_PROXIMA_IA.md` na raiz do projeto para ter todo o contexto das decisões tomadas até aqui.

Principais diretrizes:
1. Mantenha todas as decisões estratégicas (sistema gratuito para recreadores, opção de conta privada vs aberta na rede, vitrine para cliente final).
2. Continue exatamente de onde paramos: implementação do fluxo de autenticação (Login/Cadastro com Supabase Auth).
3. Sempre me consulte lembrando do histórico do projeto.
```
