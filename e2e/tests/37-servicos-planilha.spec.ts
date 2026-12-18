import { test, expect } from '@playwright/test';
import { criarEmpresa, admin } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

async function semear(empresaId: string) {
  await admin().from('crm_servicos').insert([
    { empresa_id: empresaId, nome: 'Pintura facial', preco: 0, unidade: 'por festa' },
    { empresa_id: empresaId, nome: 'Inflável', preco: 0, unidade: 'por festa' },
    { empresa_id: empresaId, nome: 'Mesa de doces', preco: 0, unidade: 'por festa' },
  ]);
}
const precos = async (empresaId: string) => Object.fromEntries(((await admin().from('crm_servicos').select('nome, preco, unidade').eq('empresa_id', empresaId)).data ?? []).map(s => [s.nome, `${Number(s.preco)}|${s.unidade}`]));

test.describe('Serviços e preços: salvar tudo e planilha', () => {
  test('salvar uma linha não apaga o que foi digitado nas outras, e "Salvar tudo" grava o resto', async ({ page }) => {
    const emp = await criarEmpresa();
    await semear(emp.id);
    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm?aba=servicos');
    const linha = (n: string) => page.getByTestId('servico').filter({ hasText: n });

    await linha('Pintura facial').getByLabel('Preço de Pintura facial').fill('120');
    await linha('Inflável').getByLabel('Preço de Inflável').fill('300,50');
    await linha('Mesa de doces').getByLabel('Preço de Mesa de doces').fill('80');
    await expect(page.getByTestId('servicos-salvar-tudo')).toContainText('3 alteradas');

    // Salva só uma: as outras duas continuam digitadas e pendentes.
    await linha('Pintura facial').getByTestId('servico-salvar').click();
    await expect(page.getByText('Preço salvo.')).toBeVisible();
    await expect(linha('Inflável').getByLabel('Preço de Inflável')).toHaveValue('300,50');
    await expect(linha('Mesa de doces').getByLabel('Preço de Mesa de doces')).toHaveValue('80');
    await expect(page.getByTestId('servicos-salvar-tudo')).toContainText('2 alteradas');
    await expect.poll(async () => (await precos(emp.id))['Pintura facial']).toBe('120|por festa');
    expect((await precos(emp.id))['Inflável']).toBe('0|por festa');

    await page.getByTestId('servicos-salvar-tudo').click();
    await expect(page.getByText('2 preços salvos.')).toBeVisible();
    await expect(page.getByTestId('servicos-salvar-tudo')).toHaveCount(0);
    await expect.poll(async () => JSON.stringify(await precos(emp.id))).toContain('"Inflável":"300.5|por festa"');
    expect((await precos(emp.id))['Mesa de doces']).toBe('80|por festa');
  });

  test('exporta a lista em Excel e CSV', async ({ page }) => {
    const emp = await criarEmpresa();
    await semear(emp.id);
    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm?aba=servicos');

    const [csv] = await Promise.all([page.waitForEvent('download'), page.getByTestId('servicos-exportar-csv').click()]);
    expect(csv.suggestedFilename()).toMatch(/^servicos-e-precos-.*\.csv$/);
    const texto = (await import('node:fs')).readFileSync((await csv.path())!, 'utf8');
    expect(texto).toContain('Serviço;Preço (R$);Cobrança');
    expect(texto).toContain('Pintura facial;0;por festa');

    const [xlsx] = await Promise.all([page.waitForEvent('download'), page.getByTestId('servicos-exportar-xlsx').click()]);
    expect(xlsx.suggestedFilename()).toMatch(/\.xlsx$/);
    expect((await import('node:fs')).readFileSync((await xlsx.path())!).subarray(0, 2).toString()).toBe('PK'); // .xlsx é um zip
  });

  test('importa planilha com prévia e erros, atualiza o que existe e não apaga nada', async ({ page }) => {
    const emp = await criarEmpresa();
    await semear(emp.id);
    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm?aba=servicos');

    await page.getByTestId('servicos-importar').click();
    const csv = [
      'Serviço;Preço (R$);Cobrança',
      'Inflável;450,00;por festa',        // existe: atualiza o preço
      'Cama elástica;1.200,50;por hora',  // novo
      'Oficina de slime;35;por criança',  // novo
      'Brinde;abc;por festa',             // erro: preço
      'Palhaço;100;por mês',              // erro: cobrança
      ';10;por festa',                    // erro: sem nome
    ].join('\r\n');
    await page.getByTestId('servicos-arquivo').setInputFiles({ name: 'servicos.csv', mimeType: 'text/csv', buffer: Buffer.from('\uFEFF' + csv, 'utf8') });

    await expect(page.getByTestId('servicos-previa')).toContainText('2 novo(s), 1 para atualizar');
    await expect(page.getByTestId('servicos-erros')).toContainText('Linha 5: preço inválido');
    await expect(page.getByTestId('servicos-erros')).toContainText('Linha 6: cobrança "por mês" não reconhecida');
    await expect(page.getByTestId('servicos-erros')).toContainText('Linha 7: sem nome do serviço');
    // Nada foi gravado antes de confirmar.
    expect((await precos(emp.id))['Cama elástica']).toBeUndefined();
    expect((await precos(emp.id))['Inflável']).toBe('0|por festa');

    await page.getByTestId('servicos-importar-confirmar').click();
    await expect(page.getByText('2 novo(s) e 1 atualizado(s).')).toBeVisible();
    const final = await precos(emp.id);
    expect(final['Inflável']).toBe('450|por festa');
    expect(final['Cama elástica']).toBe('1200.5|por hora');
    expect(final['Oficina de slime']).toBe('35|por criança');
    // o que não estava na planilha continua lá
    expect(final['Pintura facial']).toBe('0|por festa');
    expect(final['Mesa de doces']).toBe('0|por festa');
    expect(final['Brinde']).toBeUndefined();
  });
});
