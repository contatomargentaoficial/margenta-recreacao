import { test, expect } from '@playwright/test';
import { comoUsuario, criarEmpresa, daquiADias, unico, admin } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

async function cliente(empId: string, nome: string, extra: Record<string, unknown> = {}) {
  const { data } = await admin().from('crm_clientes').insert({ empresa_id: empId, nome, telefone: '11955554444', ...extra }).select('id').single();
  return data!.id as string;
}

test.describe('Busca e filtros de clientes', () => {
  test('filtra por cidade, festa (segmento, valor, nota) e guarda o filtro', async ({ page }) => {
    const emp = await criarEmpresa();
    const ana = unico('Ana'), bia = unico('Bia'), cris = unico('Cris');
    const a = await cliente(emp.id, ana, { cidade: 'Jundiaí', bairro: 'Centro' });
    const b = await cliente(emp.id, bia, { cidade: 'Campinas' });
    const c = await cliente(emp.id, cris, { cidade: 'Jundiaí' });
    const base = { empresa_id: emp.id, status: 'realizado', data_evento: daquiADias(-15) };
    await admin().from('crm_negocios').insert([
      { ...base, cliente_id: a, titulo: 'Festa A', valor: 1500, segmento: 'Aniversário', nota_festa: 5, tema: 'Sereia' },
      { ...base, cliente_id: b, titulo: 'Festa B', valor: 900, segmento: 'Aniversário', nota_festa: 3 },
      { ...base, cliente_id: c, titulo: 'Festa C', valor: 2000, segmento: 'Casamento', nota_festa: 5 },
    ]);

    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm?aba=clientes');
    await expect(page.getByTestId('cliente')).toHaveCount(3);

    await page.getByTestId('filtros-abrir').click();
    await page.getByLabel('Cidade').selectOption('Jundiaí');
    await expect(page.getByTestId('cliente')).toHaveCount(2);
    await page.getByLabel('Segmento').selectOption('Aniversário');
    await expect(page.getByTestId('cliente')).toHaveCount(1);
    await expect(page.getByTestId('cliente')).toContainText(ana);
    await expect(page.getByTestId('filtros-contagem')).toHaveText('2');

    // os filtros de festa valem juntos na mesma festa
    await page.getByLabel('Segmento').selectOption('');
    await page.getByLabel('Nota mínima').selectOption('5');
    await page.getByLabel('Valor mínimo (R$)').fill('1800');
    await expect(page.getByTestId('cliente')).toHaveCount(1);
    await expect(page.getByTestId('cliente')).toContainText(cris);
    await page.getByLabel('Valor mínimo (R$)').fill('5000');
    await expect(page.getByTestId('filtros-vazio')).toBeVisible();

    // guardar e reaplicar
    await page.getByLabel('Valor mínimo (R$)').fill('');
    await page.getByLabel('Guardar este filtro como').fill('Jundiaí nota 5');
    await page.getByRole('button', { name: 'Guardar filtro' }).click();
    await expect(page.getByTestId('filtro-salvo')).toContainText('Jundiaí nota 5');
    await page.getByRole('button', { name: 'Limpar' }).click();
    await expect(page.getByTestId('cliente')).toHaveCount(3);
    await page.getByTestId('filtro-salvo').getByRole('button', { name: 'Jundiaí nota 5', exact: true }).click();
    await expect(page.getByTestId('cliente')).toHaveCount(2);
    expect((await admin().from('crm_filtros').select('nome').eq('empresa_id', emp.id)).data).toEqual([{ nome: 'Jundiaí nota 5' }]);
  });

  test('busca por nome e e-mail, e filtro de ficha pendente', async ({ page }) => {
    const emp = await criarEmpresa();
    const completo = unico('Lia'), pendente = unico('Rui');
    await cliente(emp.id, completo, { email: 'lia@example.com' });
    await cliente(emp.id, pendente);
    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm?aba=clientes');
    await page.getByLabel('Buscar cliente').fill('lia@example');
    await expect(page.getByTestId('cliente')).toHaveCount(1);
    await expect(page.getByTestId('cliente')).toContainText(completo);
    await page.getByLabel('Buscar cliente').fill('');
    await page.getByTestId('filtros-abrir').click();
    // sem festa fechada, a ficha cobra só nome e celular: os dois estão completos
    await page.getByLabel('Ficha', { exact: true }).selectOption('pendente');
    await expect(page.getByTestId('filtros-vazio')).toBeVisible();
    await page.getByLabel('Ficha', { exact: true }).selectOption('completa');
    await expect(page.getByTestId('cliente')).toHaveCount(2);
  });

  test('privacidade: filtros salvos só da empresa dona', async () => {
    const dona = await criarEmpresa();
    const outra = await criarEmpresa();
    await admin().from('crm_filtros').insert({ empresa_id: dona.id, nome: 'Meu filtro', filtros: { cidade: 'X' } });
    const o = await comoUsuario(outra.email);
    expect((await o.from('crm_filtros').select('id')).data).toEqual([]);
    expect((await o.from('crm_filtros').insert({ empresa_id: dona.id, nome: 'Invasor', filtros: {} })).error).not.toBeNull();
  });
});
