import { test, expect, type Browser } from '@playwright/test';
import { comoUsuario, criarEmpresa, daquiADias, unico, admin } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

const PORTA = Number(process.env.E2E_PORTA ?? 3000);
// PNG 1x1 (vermelho), só para ter uma logo de verdade.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function visitante(browser: Browser) {
  const origin = `http://localhost:${PORTA}`;
  const ctx = await browser.newContext({
    locale: 'pt-BR',
    storageState: { cookies: [], origins: [{ origin, localStorage: [{ name: 'margenta-aviso-armazenamento', value: '1' }] }] },
  });
  return { ctx, page: await ctx.newPage() };
}

test.describe('Marca da empresa no orçamento', () => {
  test('empresa envia logo e cor; o PDF e a página do cliente saem com a marca', async ({ page, browser }) => {
    const emp = await criarEmpresa();
    const { data: cli } = await admin().from('crm_clientes').insert({ empresa_id: emp.id, nome: unico('Bia'), telefone: '11922221111' }).select('id').single();
    const { data: neg } = await admin().from('crm_negocios').insert({ empresa_id: emp.id, cliente_id: cli!.id, titulo: 'Festa da Sol', valor: 0, status: 'contato', data_evento: daquiADias(30), local: 'Buffet Sol' }).select('id').single();

    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm');
    await page.getByRole('button', { name: 'Assinatura', exact: true }).click();
    const card = page.getByTestId('marca-card');
    await card.getByTestId('marca-arquivo').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PNG });
    await expect(page.getByText('Logo enviada')).toBeVisible();
    await expect(card.getByTestId('marca-logo')).toBeVisible();
    await card.getByLabel('Código da cor').fill('#CC0066');
    await card.locator('#marca-nome').fill('Festa Sol Recreação');
    await card.locator('#marca-telefone').fill('(11) 4000-1234');
    await card.locator('#marca-instagram').fill('@festasol');
    await card.locator('#marca-rodape').fill('Obrigado pela confiança!');
    await card.getByTestId('marca-salvar').click();
    await expect(page.getByText('Marca salva.')).toBeVisible();

    const { data: m } = await admin().from('crm_marca').select('logo_path, cor, telefone').eq('empresa_id', emp.id).single();
    expect(m!.logo_path).toMatch(new RegExp(`^${emp.id}/.+\\.png$`));
    expect(m!.cor).toBe('#CC0066');

    // Folha de impressão (escondida na tela) já leva marca e contatos.
    await page.getByRole('button', { name: /^Funil/ }).click();
    await page.getByTestId('montar-orcamento').click();
    const form = page.getByTestId('form-orcamento');
    await form.getByTestId('orc-adicionar').selectOption({ label: 'Outro item (digitar)' });
    await form.getByLabel('Nome do item').fill('Recreação 3 horas');
    await form.getByLabel('Preço').fill('900');
    await form.getByTestId('orc-salvar').click();
    await expect(page.getByText('Orçamento salvo.')).toBeVisible();
    const folha = await page.locator('#folha-orcamento').textContent();
    expect(folha).toContain('(11) 4000-1234');
    expect(folha).toContain('@festasol');
    expect(folha).toContain('Festa Sol Recreação');
    expect(folha).toContain('Obrigado pela confiança!');
    expect(folha).toContain('Recreação 3 horas');
    await expect(page.locator('#folha-orcamento img')).toHaveAttribute('src', /logos-empresa/);

    // Página que o cliente abre.
    const { data: o } = await admin().from('crm_orcamentos').select('token').eq('negocio_id', neg!.id).single();
    const { ctx, page: cliente } = await visitante(browser);
    await cliente.goto(`/orcamento/${o!.token}`);
    await expect(cliente.getByTestId('orcamento-logo')).toHaveAttribute('src', /logos-empresa/);
    await expect(cliente.getByTestId('orcamento-cabecalho')).toHaveCSS('background-color', 'rgb(204, 0, 102)');
    await expect(cliente.getByTestId('orcamento-rodape')).toContainText('Obrigado pela confiança!');
    await expect(cliente.getByTestId('orcamento-rodape')).toContainText('@festasol');
    await expect(cliente.getByTestId('orcamento-cabecalho')).toContainText('Festa Sol Recreação');
    await ctx.close();
  });

  test('empresa sem marca ainda tem orçamento normal, e outra empresa não mexe na marca alheia', async ({ browser }) => {
    const dona = await criarEmpresa();
    const outra = await criarEmpresa();
    await admin().from('crm_marca').insert({ empresa_id: dona.id, cor: '#112233', telefone: '1133334444' });
    const o = await comoUsuario(outra.email);
    expect((await o.from('crm_marca').select('cor')).data).toEqual([]);
    expect((await o.from('crm_marca').update({ cor: '#FF0000' }).eq('empresa_id', dona.id)).data).toBeNull();
    expect((await admin().from('crm_marca').select('cor').eq('empresa_id', dona.id).single()).data?.cor).toBe('#112233');
    expect((await o.from('crm_marca').insert({ empresa_id: outra.id, cor: '#000000', logo_path: `${dona.id}/roubada.png` })).error).not.toBeNull();
    const { ctx, page } = await visitante(browser);
    await page.goto(`/orcamento/${'b'.repeat(64)}`);
    await expect(page.getByTestId('orcamento-indisponivel')).toBeVisible();
    await ctx.close();
  });
});
