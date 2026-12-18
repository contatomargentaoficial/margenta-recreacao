import { test, expect } from '@playwright/test';
import { criarEmpresa, daquiADias, unico, admin } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

test.describe('Histórico e margem por cliente', () => {
  test('mostra receita x despesas, não inventa margem sem custo e guarda despesa e imposto', async ({ page }) => {
    const emp = await criarEmpresa();
    const nome = unico('Marta');
    const { data: c } = await admin().from('crm_clientes').insert({ empresa_id: emp.id, nome, telefone: '11955554444' }).select('id').single();
    const base = { empresa_id: emp.id, cliente_id: c!.id };
    // as duas linhas com as mesmas colunas: o insert em lote põe NULL no que falta e quebra os NOT NULL
    const { error: erroFestas } = await admin().from('crm_negocios').insert([
      { ...base, titulo: 'Festa sem custo', status: 'realizado', data_evento: daquiADias(-30), valor: 1000, sinal_valor: 0, sinal_pago: false, saldo_pago: true },
      { ...base, titulo: 'Festa futura', status: 'fechado', data_evento: daquiADias(20), valor: 2000, sinal_valor: 500, sinal_pago: true, saldo_pago: false },
    ]);
    expect(erroFestas).toBeNull();

    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm?aba=clientes');
    await page.getByRole('button', { name: `Histórico e margem de ${nome}` }).click();
    const modal = page.getByTestId('margem-cliente');
    await expect(modal.getByTestId('margem-festa')).toHaveCount(2);

    // sem custo informado: nada de margem
    const sem = modal.getByTestId('margem-festa').filter({ hasText: 'Festa sem custo' });
    await expect(sem.getByTestId('custo-nao-informado')).toBeVisible();
    await expect(sem.getByTestId('margem')).toHaveCount(0);
    await expect(modal.getByTestId('total-lucro')).toHaveText('não informado');
    await expect(modal.getByTestId('total-ticket')).toContainText('1.000,00');
    await expect(modal.getByTestId('total-futuras')).toContainText('2.000,00');

    // despesa direta + imposto da nota
    await modal.getByLabel('Imposto da nota fiscal (%)').fill('8');
    await modal.getByRole('button', { name: 'Salvar imposto' }).click();
    await modal.getByLabel('Depreciação (% por festa)').fill('5');
    await modal.getByRole('button', { name: 'Salvar depreciação' }).click();
    await sem.getByLabel('Nota fiscal emitida em Festa sem custo').check();
    await sem.getByRole('button', { name: 'Despesa' }).click();
    await sem.getByLabel('Descrição da despesa').fill('Comissão da indicação');
    await sem.getByLabel('Valor da despesa (R$)').fill('120,00');
    await sem.getByLabel('Categoria da despesa').selectOption('comissao');
    await sem.getByRole('button', { name: 'Salvar despesa' }).click();

    await expect(sem.getByTestId('despesa')).toHaveCount(1);
    await expect(sem.getByTestId('custo-imposto')).toContainText('80,00');
    await expect(sem.getByTestId('custo-depreciacao')).toContainText('50,00');
    await expect(sem.getByTestId('custo-total')).toContainText('250,00');
    await expect(sem.getByTestId('resultado')).toContainText('750,00');
    await expect(sem.getByTestId('margem')).toContainText('75,0%');
    await expect(modal.getByTestId('total-lucro')).toContainText('750,00');

    // clicar no custo mostra o que foi lançado e a soma bate
    await modal.getByTestId('total-custo').click();
    const det = modal.getByTestId('custo-detalhe');
    await expect(det).toContainText('Comissão da indicação');
    await expect(det).toContainText('Imposto da nota');
    await expect(det).toContainText('Depreciação');
    await expect(det.getByTestId('custo-detalhe-total')).toContainText('250,00');

    const { data: d } = await admin().from('crm_despesas_festa').select('valor, categoria').eq('empresa_id', emp.id);
    expect(d).toEqual([{ valor: 120, categoria: 'comissao' }]);
  });
});
