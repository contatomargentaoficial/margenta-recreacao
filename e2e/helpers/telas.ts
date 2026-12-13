/** Ações de tela reaproveitadas pelos testes (como um usuário de verdade faria). */
import { expect, type Page } from '@playwright/test';
import { SENHA } from './banco';

export async function entrarComoEmpresa(page: Page, email: string, senha = SENHA) {
  await page.goto('/login/empresa');
  await page.locator('#email').fill(email);
  await page.locator('#senha').fill(senha);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/proprietario$/);
}

export async function entrarComoRecreador(page: Page, email: string, senha = SENHA) {
  await page.goto('/login/recreador');
  await page.locator('#email').fill(email);
  await page.locator('#senha').fill(senha);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/recreador$/);
}

export interface DadosEvento {
  titulo: string;
  talento: string;
  data: string;
  vagas?: number;
}

/** Abre "Novo", preenche o formulário e cria o evento (dispara os convites). */
export async function criarEventoPelaTela(page: Page, d: DadosEvento) {
  await page.getByRole('button', { name: 'Novo', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Novo Evento' })).toBeVisible();
  await page.locator('#titulo').fill(d.titulo);
  await page.locator('#cliente').fill('Cliente E2E');
  await page.locator('#data').fill(d.data);
  await page.locator('#cache').fill('180');
  await page.locator('#inicio').fill('14:00');
  await page.locator('#fim').fill('18:00');
  await page.locator('#local').fill('Rua das Festas, 10, Jundiaí');
  await page.getByRole('button', { name: d.talento, exact: true }).click();
  await page.getByLabel(`Vagas de ${d.talento}`).fill(String(d.vagas ?? 1));
  await page.getByRole('button', { name: 'Criar e convidar' }).click();
}
