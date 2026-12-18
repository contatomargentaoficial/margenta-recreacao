/** Ações de tela reaproveitadas pelos testes (como um usuário de verdade faria). */
import { expect, type Page } from '@playwright/test';
import { SENHA, gerarCNPJ } from './banco';

export async function entrarComoEmpresa(page: Page, email: string, senha = SENHA) {
  await page.goto('/login/empresa');
  await page.locator('#email').fill(email);
  await page.locator('#senha').fill(senha);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  // Depois do login a empresa abre no CRM; os testes de escala trabalham no painel de eventos.
  await expect(page).toHaveURL(/\/proprietario\/crm$/);
  await page.goto('/proprietario');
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
  cache?: number;
  /** Por padrão o teste convida a rede (marca a caixinha); false = cria sem convidar ninguém. */
  convidarRede?: boolean;
}

/** Preenche a linha n (1, 2, ...) da tabela "quantidade - talento - cachê". */
export async function preencherLinha(page: Page, n: number, d: { qtd: number; talento: string; cache?: number }) {
  if (n > 1) await page.getByRole('button', { name: 'Adicionar função' }).click();
  await page.getByLabel(`Quantidade da linha ${n}`).fill(String(d.qtd));
  await page.getByLabel(`Talento da linha ${n}`).selectOption({ label: d.talento });
  // A linha nova já vem com "A combinar" marcado; com valor, desmarca e preenche
  if (d.cache !== undefined) {
    await page.getByLabel(`Cachê a combinar na linha ${n}`).uncheck();
    await page.getByLabel(`Cachê da linha ${n}`).fill(String(d.cache));
  }
}

/** Abre "Novo", preenche o formulário e cria o evento (dispara os convites). */
export async function criarEventoPelaTela(page: Page, d: DadosEvento) {
  await page.getByRole('button', { name: 'Novo', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Novo Evento' })).toBeVisible();
  await page.locator('#titulo').fill(d.titulo);
  await page.locator('#cliente').fill('Cliente E2E');
  await page.locator('#data').fill(d.data);
  await page.locator('#inicio').fill('14:00');
  await page.locator('#fim').fill('18:00');
  await page.locator('#local').fill('Rua das Festas, 10, Jundiaí');
  await preencherLinha(page, 1, { qtd: d.vagas ?? 1, talento: d.talento, cache: d.cache ?? 180 });
  if (d.convidarRede !== false) {
    await page.locator('#convidar-rede').check();
    await page.getByRole('button', { name: 'Criar e convidar' }).click();
  } else {
    await page.getByRole('button', { name: 'Criar evento' }).click();
  }
}

/** Preenche CPF/CNPJ e endereço do cadastro da empresa (ViaCEP simulado, sem depender da internet). */
export async function preencherDadosEmpresa(page: Page, documento = gerarCNPJ()) {
  await page.route('https://viacep.com.br/ws/01001000/json/', (r) =>
    r.fulfill({ json: { logradouro: 'Praça da Sé', bairro: 'Sé', localidade: 'São Paulo', uf: 'SP' } }));
  await page.locator('#documento').fill(documento);
  await page.locator('#cep').fill('01001000');
  await expect(page.locator('#cidade')).toHaveValue('São Paulo');
  await page.locator('#numero').fill('100');
}
