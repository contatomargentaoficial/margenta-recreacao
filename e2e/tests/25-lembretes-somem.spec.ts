import { test, expect } from '@playwright/test';
import { criarEmpresa, unico, admin } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

test.describe('Lembretes vistos', () => {
  test('depois de vistos, o lembrete some em 24 horas', async ({ page }) => {
    const emp = await criarEmpresa();
    const { data: cli } = await admin().from('crm_clientes').insert({ empresa_id: emp.id, nome: unico('Bia'), telefone: '11922221111' }).select('id').single();
    await admin().from('crm_negocios').insert({ empresa_id: emp.id, cliente_id: cli!.id, titulo: 'Festa da Sol', valor: 0, status: 'contato', pedido_novo: true });

    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm');
    await page.getByRole('button', { name: /^Lembretes/ }).click();
    await expect(page.getByTestId('lembrete')).toHaveCount(1);

    // Mesmo dia: continua. Depois de 25 horas "vistos": some da lista e do número da aba.
    await page.reload();
    await page.getByRole('button', { name: /^Lembretes/ }).click();
    await expect(page.getByTestId('lembrete')).toHaveCount(1);
    await page.evaluate((id) => {
      const k = `margenta-lembretes-vistos:${id}`;
      const v = JSON.parse(localStorage.getItem(k) ?? '{}');
      for (const c of Object.keys(v)) v[c] = Date.now() - 25 * 3600 * 1000;
      localStorage.setItem(k, JSON.stringify(v));
    }, emp.id);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Lembretes', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Lembretes', exact: true }).click();
    await expect(page.getByTestId('lembrete')).toHaveCount(0);
  });
});
