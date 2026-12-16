import { test, expect, type Browser } from '@playwright/test';
import { criarEmpresa, unico, admin } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

const PORTA = Number(process.env.E2E_PORTA ?? 3000);

/** Cliente final: outro navegador, sem login, que só abre o link. */
async function visitante(browser: Browser) {
  const origin = `http://localhost:${PORTA}`;
  const ctx = await browser.newContext({
    locale: 'pt-BR',
    storageState: { cookies: [], origins: [{ origin, localStorage: [{ name: 'margenta-aviso-armazenamento', value: '1' }] }] },
  });
  return { ctx, page: await ctx.newPage() };
}

async function festaComOrcamento(emp: { id: string }) {
  const { data: cli } = await admin().from('crm_clientes').insert({ empresa_id: emp.id, nome: unico('Carla'), telefone: '11955554444' }).select('id').single();
  const { data: neg } = await admin().from('crm_negocios').insert({ empresa_id: emp.id, cliente_id: cli!.id, titulo: 'Festa da Lia', valor: 0, status: 'contato' }).select('id').single();
  return neg!.id as string;
}

test.describe('Link do orçamento para o cliente', () => {
  test('cliente abre sem login, pede ajuste, dono vê; orçamento novo e aceite movem a festa', async ({ page, browser, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const emp = await criarEmpresa();
    await festaComOrcamento(emp);
    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm?aba=funil');
    await page.getByTestId('montar-orcamento').click();
    const form = page.getByTestId('form-orcamento');
    await form.getByTestId('orc-adicionar').selectOption({ label: 'Outro item (digitar)' });
    await form.getByLabel('Nome do item').fill('Recreação 3 horas');
    await form.getByLabel('Preço').fill('800');
    await form.locator('#orc-sinal').fill('200');
    await form.getByTestId('orc-copiar-link').click();
    await expect(page.getByText('Link copiado')).toBeVisible();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link).toMatch(/\/orcamento\/[a-f0-9]{64}$/);
    await expect(form.getByTestId('orc-link-status')).toContainText('ainda não abriu');

    const { ctx, page: cliente } = await visitante(browser);
    await cliente.goto(link);
    await expect(cliente.getByTestId('pagina-orcamento')).toContainText(emp.empresa_nome);
    await expect(cliente.getByTestId('pagina-orcamento')).toContainText('Recreação 3 horas');
    await expect(cliente.getByTestId('orcamento-total')).toContainText('800,00');
    await expect(cliente.getByTestId('pagina-orcamento')).not.toContainText('11955554444');
    await cliente.getByTestId('orcamento-ajustar').click();
    await cliente.locator('#orc-recado').fill('Pode fazer por 700?');
    await cliente.getByTestId('orcamento-enviar-ajuste').click();
    await expect(cliente.getByTestId('orcamento-ajuste-enviado')).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('coluna-negociando').getByTestId('cartao')).toContainText('cliente pediu ajuste');
    await page.getByTestId('sino').click();
    await expect(page.getByTestId('lembrete')).toContainText('Pode fazer por 700?');
    await page.keyboard.press('Escape');

    // O dono ajusta o valor: a resposta antiga sai e o cliente aceita a nova versão.
    await page.getByRole('button', { name: /^Funil/ }).click();
    await page.getByTestId('montar-orcamento').click();
    await expect(page.getByTestId('orc-link-status')).toContainText('Pode fazer por 700?');
    await page.getByLabel('Preço').fill('700');
    await page.getByTestId('orc-salvar').click();
    await expect(page.getByText('Orçamento salvo.')).toBeVisible();
    await cliente.reload();
    await expect(cliente.getByTestId('orcamento-total')).toContainText('700,00');
    await cliente.getByTestId('orcamento-aceitar').click();
    await expect(cliente.getByTestId('orcamento-aceito')).toBeVisible();
    await ctx.close();

    const { data: neg } = await admin().from('crm_negocios').select('status').eq('empresa_id', emp.id).single();
    expect(neg!.status).toBe('negociando');
  });

  test('link desligado, vencido ou inventado não mostra nada e não aceita resposta', async ({ browser }) => {
    const emp = await criarEmpresa();
    const negId = await festaComOrcamento(emp);
    await admin().from('crm_orcamentos').insert({ empresa_id: emp.id, negocio_id: negId, itens: [{ nome: 'X', unidade: 'por festa', preco: 100, qtd: 1 }], total: 100 });
    const { data: o } = await admin().from('crm_orcamentos').select('token').eq('negocio_id', negId).single();
    const { ctx, page } = await visitante(browser);

    await page.goto(`/orcamento/${'a'.repeat(64)}`);
    await expect(page.getByTestId('orcamento-indisponivel')).toBeVisible();

    await admin().from('crm_orcamentos').update({ validade: '2020-01-01' }).eq('negocio_id', negId);
    await page.goto(`/orcamento/${o!.token}`);
    await expect(page.getByTestId('pagina-orcamento')).toContainText('venceu');
    await expect(page.getByTestId('orcamento-aceitar')).toHaveCount(0);

    await admin().from('crm_orcamentos').update({ link_ativo: false }).eq('negocio_id', negId);
    await page.goto(`/orcamento/${o!.token}`);
    await expect(page.getByTestId('orcamento-indisponivel')).toBeVisible();
    await ctx.close();
  });
});
