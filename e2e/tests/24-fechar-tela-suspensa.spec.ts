import { test, expect } from '@playwright/test';
import { criarEmpresa, unico } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

test.describe('Telas suspensas', () => {
  test('clicar fora fecha; se digitou algo, pergunta antes de fechar', async ({ page }) => {
    const emp = await criarEmpresa();
    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm');
    await page.getByRole('button', { name: 'Clientes', exact: true }).click();

    // Sem mudar nada: clicar fora fecha direto.
    await page.getByRole('button', { name: 'Novo cliente' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.mouse.click(4, 4);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Digitou: clicar fora pergunta; continuar mantém o que foi digitado.
    await page.getByRole('button', { name: 'Novo cliente' }).click();
    await page.locator('#cli-nome').fill(unico('Rascunho'));
    await page.mouse.click(4, 4);
    await expect(page.getByTestId('confirmar-fechar')).toBeVisible();
    await page.getByTestId('continuar-editando').click();
    await expect(page.getByTestId('confirmar-fechar')).toHaveCount(0);
    await expect(page.locator('#cli-nome')).toHaveValue(/Rascunho/);

    // Descartar fecha de vez, sem salvar o cliente.
    await page.mouse.click(4, 4);
    await page.getByTestId('descartar-e-fechar').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});
