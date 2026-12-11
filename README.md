# Margenta Recreação 🎪

Sistema de gestão e escalação instantânea de recreadores para eventos — **100% Gratuito, Open Source, Sem Taxas**.

## 🚀 Visão do Produto

O **Margenta Recreação** resolve o caos da escalação de equipes via WhatsApp. O proprietário cria o evento em segundos, e os recreadores recebem notificações push no celular com um botão único para **Aceitar** ou **Recusar**.

### Funcionalidades Principais

| Painel do Proprietário | App do Recreador |
|------------------------|------------------|
| ✅ Criação de eventos em 30s | ✅ Notificação push instantânea |
| ✅ Dashboard visual (semáforo de vagas) | ✅ Resposta em 1 clique (Aceitar/Recusar) |
| ✅ Gestão de perfis e especialidades | ✅ Agenda pessoal com navegação GPS |
| ✅ Controle de cachês e faturamento | ✅ Histórico de eventos e ganhos |
| ✅ Substituição de última hora | ✅ Perfil com avaliação e PIX |

## 🔄 Fluxo de Trabalho

1. **Dono cria evento** → Informa data, horário, local, tipo de profissional, cachê e vagas
2. **Recreador recebe alerta** → Notificação push com todos os detalhes em destaque
3. **Resposta em 1 clique** → "Aceitar" ou "Recusar"
4. **Escala fecha** → Quando todas as vagas são preenchidas, o evento fica **verde/preenchido**

## 📋 Regras de Negócio (Regras de Ouro)

- **Escala completa:** Um evento só fica "preenchido" quando `vagas_confirmadas === vagas_totais`. Ao fechar, convites pendentes restantes são encerrados.
- **Sem conflito de horário:** Um recreador não pode ser convidado/confirmado em evento que se sobrepõe a outro já confirmado (mesma data, horário overlapping).
- **Cachê transparente:** Valor é por pessoa/evento, exibido em destaque no convite e no painel do proprietário.
- **Expiração de convite:** Convite pendente expira após **24 horas** sem resposta (ou 2h antes do evento, o que ocorrer primeiro) — status vira `recusado`/`expirado` e vaga volta ao pool se necessário.
- **Cancelamento:** Se um recreador confirmado cancela, a vaga é reaberta e novos convites são disparados; se o dono cancela o evento, todos os convites confirmados são notificados.

Validações completas e mensagens amigáveis: veja [`REGRAS_DE_NEGOCIO.md`](REGRAS_DE_NEGOCIO.md).

## 🗺️ Fluxo de Telas

- **Tela inicial (`/`)** → Escolher "Sou o dono" ou "Sou recreador"
- **Dono (`/proprietario`)** → Lista de eventos → Criar evento (formulário) → Salvar → Dashboard atualiza (semáforo + barra de progresso)
- **Recreador (`/recreador`)** → Convites pendentes → Aceitar/Recusar → Minha Agenda (confirmados) → Perfil (especialidades, PIX, avaliação)

Detalhes: [`FLUXO_DE_TELAS.md`](FLUXO_DE_TELAS.md) • Design: [`design-system.md`](design-system.md)

## 🛠️ Stack Tecnológica (Custo Zero)

- **Frontend:** Next.js 15 + React 19 + TypeScript + Tailwind CSS
- **PWA:** Service Worker nativo (offline-first, instala como app)
- **Backend/DB:** Supabase (PostgreSQL + Auth + Realtime) — Free Tier, região São Paulo
- **Hospedagem:** Vercel — Free Tier
- **Notificações:** Web Push API + Service Worker

## 📦 Como Rodar Localmente

```bash
npm install
npm run dev
# Acesse http://localhost:3000
```

## 🗄️ Como Conectar ao Supabase

1. Crie um projeto gratuito em [supabase.com](https://supabase.com) (região São Paulo, se disponível no Free Tier)
2. Vá em **SQL Editor** e execute o conteúdo de [`supabase/schema.sql`](supabase/schema.sql)
3. Em **Settings → API**, copie a **Project URL** e a chave **`anon` `public`**
4. Configure as variáveis de ambiente:

```bash
cp .env.local.example .env.local
# Edite .env.local:
# NEXT_PUBLIC_SUPABASE_URL=https://seu-projeto.supabase.co
# NEXT_PUBLIC_SUPABASE_ANON_KEY=sua-anon-key
```

5. Reinicie o dev server: `npm run dev`

> Tabelas: `profissionais`, `eventos`, `convites_escala`

## 📱 Como Instalar como App (PWA)

- **Android (Chrome):** Menu ⋮ → "Instalar app" / "Adicionar à tela inicial"
- **iOS (Safari):** Compartilhar → "Adicionar à Tela de Início"

## 📁 Estrutura

```
app/                  # / (landing), /proprietario, /recreador
components/ui/        # Button, Card, Input, Badge, StatCard
lib/                  # supabase.ts, api.ts, utils.ts
supabase/schema.sql   # Schema PostgreSQL
public/sw.js          # Service Worker (PWA + Push)
```

## 💰 Modelo de Custo

| Item | Custo |
|------|-------|
| Hospedagem (Vercel) | $0/mês |
| Banco (Supabase Free) | $0/mês (500MB) |
| Notificações Push | $0/mês |
| **Total** | **R$ 0,00** |

## 📄 Licença

MIT License — Use livremente, inclusive comercialmente.

---

**Feito com ❤️ pela equipe Margenta** — *Simples, Rápido, Gratuito.*
