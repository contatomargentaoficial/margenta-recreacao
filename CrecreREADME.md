# Margenta Recreação 🎪

Sistema de gestão e escalação instantânea de recreadores para eventos — **100% Gratuito, Open Source, Sem Taxas**.

## 🚀 Visão Geral

O **Margenta Recreação** resolve o caos da escalação de equipes via WhatsApp. O proprietário cria o evento em segundos, e os recreadores recebem notificações push no celular com um botão único para **Aceitar** ou **Recusar**.

### Funcionalidades Principais

| Painel do Proprietário | App do Recreador |
|------------------------|------------------|
| ✅ Criação de eventos em 30s | ✅ Notificação push instantânea |
| ✅ Dashboard visual (semáforo de vagas) | ✅ Resposta em 1 clique (Aceitar/Recusar) |
| ✅ Gestão de perfis e especialidades | ✅ Agenda pessoal com navegação GPS |
| ✅ Controle de cachês e faturamento | ✅ Histórico de eventos e ganhos |
| ✅ Substituição de última hora | ✅ Perfil com avaliação e PIX |

## 🛠 Stack Tecnológica (Custo Zero)

- **Frontend:** Next.js 15 + React 19 + TypeScript + Tailwind CSS
- **PWA:** Service Worker nativo (offline-first, instala como app)
- **Backend/DB:** Supabase (PostgreSQL + Auth + Realtime) — Free Tier
- **Hospedagem:** Vercel — Free Tier
- **Notificações:** Web Push API + Service Worker

## 📦 Instalação Rápida

```bash
# Clone e entre no diretório
git clone https://github.com/seu-usuario/margenta-recreacao.git
cd margenta-recreacao

# Instale dependências
npm install

# Configure variáveis de ambiente
cp .env.local.example .env.local
# Edite .env.local com suas credenciais do Supabase

# Rode o banco no Supabase (SQL em supabase/schema.sql)
# Depois inicie o dev server
npm run dev
```

Acesse `http://localhost:3000`

## 🗄 Configuração do Banco (Supabase)

1. Crie um projeto gratuito em [supabase.com](https://supabase.com)
2. Vá em **SQL Editor** e execute o conteúdo de `supabase/schema.sql`
3. Copie a **URL** e **Anon Key** do projeto (Settings > API)
4. Cole no arquivo `.env.local`

## 📱 Como Instalar como App (PWA)

### Android (Chrome/Edge)
1. Abra o site no navegador
2. Toque no menu ⋮ → **"Instalar app"** ou **"Adicionar à tela inicial"**

### iOS (Safari)
1. Abra o site no Safari
2. Toque no botão **Compartilhar** (quadrado com seta)
3. Role para baixo → **"Adicionar à Tela de Início"**

## 📁 Estrutura do Projeto

```
margenta-recreacao/
├── app/
│   ├── page.tsx                 # Landing Page
│   ├── proprietario/page.tsx    # Painel do Proprietário
│   ├── recreador/page.tsx       # App do Recreador (Mobile-first)
│   ├── layout.tsx               # Root Layout + PWA Provider
│   └── globals.css              # Estilos globais + Tailwind
├── components/
│   ├── ui/                      # Button, Card, Input
│   └── PWAProvider.tsx          # Service Worker + Notifications
├── lib/
│   ├── supabase.ts              # Cliente Supabase
│   └── utils.ts                 # Formatters, helpers
├── supabase/
│   └── schema.sql               # Schema PostgreSQL completo
├── public/
│   ├── manifest.json            # PWA Manifest
│   ├── sw.js                    # Service Worker
│   └── icon-*.svg               # Ícones PWA
└── next.config.mjs              # Config Next.js + Headers PWA
```

## 🔄 Fluxo de Trabalho

```mermaid
sequenceDiagram
    participant P as Proprietário
    participant S as Sistema
    participant R as Recreador

    P->>S: Cria evento (data, hora, perfil, cachê)
    S->>R: Push Notification: "Novo evento: Pintura Facial - R$ 180"
    R->>S: Clica "Aceitar" (1 toque)
    S->>P: Atualiza dashboard: "1/2 vagas preenchidas" 🟡
    R->>S: Segundo recreador aceita
    S->>P: Dashboard fica verde: "Equipe completa" 🟢
```

## 💰 Modelo de Negócio: **Zero Custo**

| Item | Custo |
|------|-------|
| Hospedagem (Vercel) | $0/mês |
| Banco de Dados (Supabase) | $0/mês (500MB) |
| Autenticação | $0/mês |
| Notificações Push | $0/mês (Web Push API) |
| Domínio personalizado | Opcional (~R$ 40/ano) |
| **Total** | **R$ 0,00** |

## 🤝 Contribuindo

1. Fork o projeto
2. Crie uma branch: `git checkout -b feature/nova-funcionalidade`
3. Commit: `git commit -m 'feat: adiciona nova funcionalidade'`
4. Push: `git push origin feature/nova-funcionalidade`
5. Abra um Pull Request

## 📄 Licença

MIT License — Use livremente, inclusive comercialmente.

---

**Feito com ❤️ pela equipe Margenta**

*Sistema de escalação de recreadores — Simples, Rápido, Gratuito.*
