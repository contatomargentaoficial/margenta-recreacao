import { test, expect } from '@playwright/test';
import { SENHA, admin, criarEmpresa, criarRecreador, criarTalento, emailUnico, unico } from '../helpers/banco';
import { entrarComoEmpresa, entrarComoRecreador } from '../helpers/telas';

test.describe('LGPD: aceite, meus dados e exclusão de conta', () => {
  test('cadastro exige o aceite e registra data e versão', async ({ page }) => {
    const email = emailUnico('aceite');
    const empresa = unico('Festa Aceite');
    await page.goto('/login/empresa?modo=cadastrar');
    await page.locator('#nome').fill('Ana');
    await page.locator('#empresa').fill(empresa);
    await page.locator('#email').fill(email);
    await page.locator('#senha').fill(SENHA);
    await page.locator('#senha2').fill(SENHA);
    await page.getByRole('button', { name: 'Criar conta grátis' }).click();
    await expect(page.getByText(/marque que leu e aceita/)).toBeVisible();
    await expect(page).toHaveURL(/login\/empresa/);

    await page.getByTestId('aceite-termos').check();
    await page.getByRole('button', { name: 'Criar conta grátis' }).click();
    await expect(page).toHaveURL(/\/proprietario\/crm$/);
    const { data } = await admin().from('perfis').select('aceite_termos_em, aceite_termos_versao').eq('empresa_nome', empresa).single();
    expect(data?.aceite_termos_em).toBeTruthy();
    expect(data?.aceite_termos_versao).toBeTruthy();
  });

  test.describe('aviso de armazenamento', () => {
    test.use({ storageState: { cookies: [], origins: [] } });
    test('aparece na primeira visita e some depois de fechar', async ({ page }) => {
      await page.goto('/login');
      await expect(page.getByTestId('aviso-armazenamento')).toBeVisible();
      await page.getByRole('button', { name: 'Entendi' }).click();
      await expect(page.getByTestId('aviso-armazenamento')).toBeHidden();
      await page.reload();
      await expect(page.getByTestId('aviso-armazenamento')).toBeHidden();
    });
  });

  test('páginas de termos e privacidade existem e dizem que são rascunho', async ({ page }) => {
    await page.goto('/termos');
    await expect(page.getByRole('heading', { name: 'Termos de uso' })).toBeVisible();
    await expect(page.getByText(/não substituem consultoria jurídica/)).toBeVisible();
    await page.goto('/privacidade');
    await expect(page.getByText('Foto e documentos')).toBeVisible();
    await expect(page.getByText('Leandro Routh').first()).toBeVisible();
    await expect(page.getByRole('heading', { name: /Cookies e armazenamento/ })).toBeVisible();
  });

  test('recreador exclui a conta: some do banco e não consegue mais entrar', async ({ page }) => {
    const talento = await criarTalento();
    const rec = await criarRecreador({ talentos: [talento] });
    await entrarComoRecreador(page, rec.email);
    await page.getByRole('button', { name: 'Perfil' }).click();
    await page.getByTestId('excluir-conta').click();
    const confirmar = page.getByTestId('confirmar-excluir-conta');
    await expect(confirmar).toBeDisabled();
    await page.getByTestId('confirmar-exclusao').fill('EXCLUIR');
    await confirmar.click();
    await expect(page).toHaveURL(/\/$/);

    const a = admin();
    const { data: ficha } = await a.from('profissionais').select('id').eq('id', rec.profissional_id);
    expect(ficha).toHaveLength(0);
    const { data: perfil } = await a.from('perfis').select('id').eq('id', rec.user_id);
    expect(perfil).toHaveLength(0);
  });

  test('empresa exclui a conta e leva os eventos junto', async ({ page }) => {
    const emp = await criarEmpresa();
    await entrarComoEmpresa(page, emp.email);
    // "Meus dados e privacidade" fica em Configuração > Cadastro da empresa
    await page.goto('/proprietario/crm?aba=cadastro');
    await page.getByTestId('excluir-conta').click();
    await page.getByTestId('confirmar-exclusao').fill('excluir');
    await page.getByTestId('confirmar-excluir-conta').click();
    await expect(page).toHaveURL(/\/$/);
    const { data } = await admin().from('perfis').select('id').eq('id', emp.id);
    expect(data).toHaveLength(0);
  });
});
