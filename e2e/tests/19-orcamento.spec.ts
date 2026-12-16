import { test, expect } from '@playwright/test';
import { comoUsuario, criarEmpresa, unico, admin } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

test.describe('Orçamento com itens e preços', () => {
  test('cadastra preços, monta o orçamento, total sai certo e a festa recebe o valor e o sinal', async ({ page }) => {
    const emp = await criarEmpresa();
    const { data: cli } = await admin().from('crm_clientes').insert({ empresa_id: emp.id, nome: unico('Ana'), telefone: '11977776666' }).select('id').single();
    await admin().from('crm_negocios').insert({ empresa_id: emp.id, cliente_id: cli!.id, titulo: 'Aniversário da Bia', valor: 0, status: 'contato', pedido_novo: true, servicos: ['Inflável'] });

    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm');
    await page.getByRole('button', { name: 'Serviços e preços', exact: true }).click();
    await page.getByTestId('servicos-padrao').click();
    const linha = page.getByTestId('servico').filter({ hasText: 'Inflável' });
    await expect(linha).toBeVisible();
    await linha.getByLabel('Preço de Inflável').fill('300,50');
    await linha.getByRole('button', { name: 'Salvar' }).click();
    await expect.poll(async () => Number((await admin().from('crm_servicos').select('preco').eq('empresa_id', emp.id).eq('nome', 'Inflável')).data?.[0]?.preco)).toBe(300.5);

    await page.getByRole('button', { name: /^Funil/ }).click();
    await page.getByTestId('montar-orcamento').click();
    const form = page.getByTestId('form-orcamento');
    // A ficha trouxe "Inflável" já com o preço da lista.
    await expect(form.getByTestId('orc-item')).toHaveCount(1);
    await expect(form.getByLabel('Preço')).toHaveValue('300,5');
    await form.getByLabel('Quantidade').fill('2');
    await form.getByTestId('orc-adicionar').selectOption({ label: 'Outro item (digitar)' });
    const novo = form.getByTestId('orc-item').nth(1);
    await novo.getByLabel('Nome do item').fill('Mesa de doces');
    await novo.getByLabel('Preço').fill('100');
    await form.locator('#orc-desconto').fill('1,00');
    await form.locator('#orc-sinal').fill('200');
    await expect(form.getByTestId('orc-total')).toContainText('700,00');

    await form.locator('#orc-desconto').fill('99999');
    await form.getByTestId('orc-salvar').click();
    await expect(page.getByText('O desconto não pode ser maior')).toBeVisible();
    await form.locator('#orc-desconto').fill('1');
    await form.getByTestId('orc-salvar').click();
    await expect(page.getByText('Orçamento salvo.')).toBeVisible();

    const { data: neg } = await admin().from('crm_negocios').select('valor, sinal_valor, status, pedido_novo').eq('empresa_id', emp.id).single();
    expect(neg).toEqual({ valor: 700, sinal_valor: 200, status: 'orcamento', pedido_novo: false });
    const { data: orc } = await admin().from('crm_orcamentos').select('total, itens').eq('empresa_id', emp.id);
    expect(orc).toHaveLength(1);
    expect(Number(orc![0].total)).toBe(700);
  });

  test('outra empresa não vê preços nem orçamentos', async () => {
    const dona = await criarEmpresa();
    const outra = await criarEmpresa();
    await admin().from('crm_servicos').insert({ empresa_id: dona.id, nome: 'Secreto', preco: 10, unidade: 'por festa' });
    const o = await comoUsuario(outra.email);
    expect((await o.from('crm_servicos').select('id')).data).toEqual([]);
    expect((await o.from('crm_orcamentos').select('id')).data).toEqual([]);
    expect((await o.from('crm_servicos').insert({ empresa_id: dona.id, nome: 'X', preco: 1, unidade: 'por festa' })).error).not.toBeNull();
  });
});
