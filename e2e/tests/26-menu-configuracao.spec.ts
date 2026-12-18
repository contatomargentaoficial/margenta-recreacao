import { test, expect } from '@playwright/test';
import { criarEmpresa } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

test.describe('Menu do CRM', () => {
  test('abre na Agenda, na ordem pedida, e Configuração reúne serviços, cadastro e assinatura', async ({ page }) => {
    const emp = await criarEmpresa();
    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm');

    const nomes = await page.getByRole('navigation', { name: 'Seções do CRM' }).getByRole('button').allTextContents();
    expect(nomes.slice(0, 9)).toEqual(['Agenda', 'Funil', 'Captação', 'Clientes', 'Equipe', 'Escalas', 'Financeiro', 'Vitrine', 'Configuração']);
    await expect(page.getByRole('button', { name: 'Agenda', exact: true })).toHaveAttribute('aria-pressed', 'true');

    await page.getByRole('button', { name: 'Configuração', exact: true }).click();
    await expect(page.getByTestId('config-servicos')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('config-cadastro').click();
    await expect(page.getByTestId('marca-card')).toBeVisible();
    // Pix e "Meus dados e privacidade" ficam junto do cadastro da empresa
    await expect(page.locator('#pix-chave')).toBeVisible();
    await expect(page.getByTestId('meus-dados')).toBeVisible();
    await page.getByTestId('config-assinatura').click();
    await expect(page.getByTestId('aba-assinatura')).toContainText('Meus pagamentos');

    // O Painel agora fica dentro do Financeiro, e o endereço antigo (?aba=painel) abre ali.
    await page.goto('/proprietario/crm?aba=painel');
    await expect(page.getByTestId('fin-painel')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('painel-receber')).toBeVisible();

    // O link antigo do painel continua levando à assinatura.
    await page.goto('/proprietario/crm?aba=assinatura');
    await expect(page.getByTestId('aba-assinatura')).toBeVisible();
  });
});
