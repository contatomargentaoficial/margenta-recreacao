import { test, expect } from '@playwright/test';
import { criarEmpresa, daquiADias, unico, admin } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

test.describe('Pró-labore dos sócios', () => {
  test('sem porcentagem diz "não informado"; com porcentagem divide entre os sócios cadastrados', async ({ page }) => {
    const emp = await criarEmpresa();
    const { data: c } = await admin().from('crm_clientes').insert({ empresa_id: emp.id, nome: unico('Bia'), telefone: '11955554444' }).select('id').single();
    const { error } = await admin().from('crm_negocios').insert({
      empresa_id: emp.id, cliente_id: c!.id, titulo: 'Festa do pró-labore', status: 'realizado', data_evento: daquiADias(-1), valor: 1000, sinal_valor: 0, sinal_pago: false, saldo_pago: true,
    });
    expect(error).toBeNull();

    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm?aba=financeiro');
    await page.getByTestId('fin-prolabore').click();
    await expect(page.getByTestId('prolabore-nao-informado')).toBeVisible();

    await page.getByLabel('Porcentagem do pró-labore').fill('50');
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(page.getByTestId('prolabore-nao-informado')).toHaveCount(0);

    for (const [nome, pro, com] of [['Sócio A', '90', '0'], ['Sócio B', '10', '100']]) {
      await page.getByTestId('socio-novo').click();
      const f = page.getByTestId('socio-form');
      await f.getByLabel('Nome do sócio').fill(nome);
      await f.getByLabel('Percentual do pró-labore').fill(pro);
      await f.getByLabel('Percentual da comissão').fill(com);
      await f.getByRole('button', { name: 'Salvar' }).click();
    }
    await expect(page.getByTestId('socio-linha')).toHaveCount(2);
    // 1000 de festa, sem custo informado: base 1000, 50% = 500; 90% = 450 e 10% = 50
    await expect(page.getByTestId('socio-linha').filter({ hasText: 'Sócio A' })).toContainText('450,00');
    await expect(page.getByTestId('socio-linha').filter({ hasText: 'Sócio B' })).toContainText('50,00');
    await expect(page.getByTestId('prolabore-avisos')).toHaveCount(0);
  });
});
