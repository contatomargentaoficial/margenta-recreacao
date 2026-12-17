import { test, expect } from '@playwright/test';
import { criarEmpresa, daquiADias, unico, admin } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

test.describe('Financeiro geral', () => {
  test('resumo do ano com receita da festa, despesa mensal repetida e "não informado"', async ({ page }) => {
    const emp = await criarEmpresa();
    const nome = unico('Rita');
    const { data: c } = await admin().from('crm_clientes').insert({ empresa_id: emp.id, nome, telefone: '11955554444' }).select('id').single();
    const dia = daquiADias(-1);
    const { error } = await admin().from('crm_negocios').insert({
      empresa_id: emp.id, cliente_id: c!.id, titulo: 'Festa do financeiro', status: 'realizado', data_evento: dia, valor: 1000, sinal_valor: 300, sinal_pago: true, saldo_pago: false,
    });
    expect(error).toBeNull();

    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm?aba=financeiro');
    const resumo = page.getByTestId('resumo-tabela');
    await expect(resumo).toBeVisible();
    await expect(page.getByTestId('resumo-receita--1')).toContainText('1.000,00');
    // depreciação ainda não informada: não vira zero
    await expect(page.getByTestId('resumo-depreciacao--1')).toContainText('não informado');
    await expect(page.getByTestId('resumo-avisos')).toContainText('depreciação (%) não informada');

    // receitas vêm dos pagamentos da festa
    await page.getByTestId('fin-receitas').click();
    await expect(page.getByTestId('receita-linha')).toContainText('recebido');

    // despesa geral que repete todo mês
    await page.getByTestId('fin-despesas').click();
    await page.getByTestId('despesa-nova').click();
    const form = page.getByTestId('despesa-geral-form');
    await form.getByLabel('Descrição da despesa').fill('Assinatura do sistema');
    await form.getByLabel('Valor da despesa (R$)').fill('100,00');
    await form.getByLabel('Data da despesa').fill(`${dia.slice(0, 4)}-01-10`);
    await form.getByLabel('Categoria da despesa').selectOption('assinatura');
    await form.getByLabel('Repete todo mês (no mesmo dia)').check();
    await form.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByTestId('despesa-geral').first()).toContainText('todo mês');

    await page.getByTestId('fin-resumo').click();
    await page.getByLabel('Depreciação (% por festa)').fill('5');
    await page.getByLabel('Imposto da nota fiscal (%)').fill('8');
    await page.getByRole('button', { name: 'Salvar ajustes' }).click();
    await expect(page.getByTestId('resumo-depreciacao--1')).not.toContainText('não informado');

    const { data: g } = await admin().from('crm_despesas_gerais').select('valor, categoria, recorrente').eq('empresa_id', emp.id);
    expect(g).toEqual([{ valor: 100, categoria: 'assinatura', recorrente: true }]);
  });
});
