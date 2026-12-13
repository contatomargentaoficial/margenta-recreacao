import { defineConfig, devices } from '@playwright/test';

const CI = !!process.env.CI;
const PORTA = Number(process.env.E2E_PORTA ?? 3000);

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  workers: CI ? 2 : undefined,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: CI ? [['github'], ['list'], ['html', { open: 'never' }]] : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${PORTA}`,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    // Aviso de armazenamento já aceito, para não cobrir botões nos testes (11-lgpd testa o aviso em si).
    storageState: { cookies: [], origins: [{ origin: `http://localhost:${PORTA}`, localStorage: [{ name: 'margenta-aviso-armazenamento', value: '1' }] }] },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
  ],
  // Sobe o site apontando para o Supabase LOCAL de teste (variáveis vindas do CI ou do seu terminal).
  webServer: {
    command: CI ? `npm run start -- -p ${PORTA}` : `npm run dev -- -p ${PORTA}`,
    cwd: '..',
    url: `http://localhost:${PORTA}/login`,
    reuseExistingServer: !CI,
    timeout: 180_000,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY ?? '',
      NEXT_PUBLIC_PIX_CHAVE: 'pix-teste@example.com',
      NEXT_PUBLIC_PIX_NOME: 'Margenta Teste',
      NEXT_PUBLIC_PIX_CIDADE: 'Jundiai',
    },
  },
});
