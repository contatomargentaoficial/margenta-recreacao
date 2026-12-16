import { test, expect } from '@playwright/test';
import { criarEmpresa, unico, admin } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

test.describe('Sininho de notificações', () => {
  test('contador de não lidas, clique leva ao cartão e marca como lido (no banco); lido some em 24 horas', async ({ page }) => {
    const emp = await criarEmpresa();
    const { data: cli } = await admin().from('crm_clientes').insert({ empresa_id: emp.id, nome: unico('Bia'), telefone: '11922221111' }).select('id').single();
    const { data: neg } = await admin().from('crm_negocios').insert({ empresa_id: emp.id, cliente_id: cli!.id, titulo: 'Festa da Sol', valor: 0, status: 'contato', pedido_novo: true }).select('id').single();

    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm');
    await expect(page.getByTestId('sino-contador')).toHaveText('1');
    await page.getByTestId('sino').click();
    await expect(page.getByTestId('lembrete')).toHaveCount(1);
    await expect(page.getByTestId('lembrete')).toHaveAttribute('data-lido', 'nao');

    // Clicar vai até o cartão da festa no funil, destacado, e marca como lido.
    await page.getByTestId('lembrete').click();
    await expect(page.getByRole('button', { name: /^Funil/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator(`[data-negocio="${neg!.id}"]`)).toHaveAttribute('data-destacado', 'sim');
    await expect(page.getByTestId('sino-contador')).toHaveCount(0);
    await expect.poll(async () => (await admin().from('crm_notificacoes_lidas').select('chave').eq('empresa_id', emp.id)).data?.length).toBe(1);

    // Vale depois de recarregar (está no banco): continua na lista, como lido.
    await page.reload();
    await expect(page.getByTestId('sino-contador')).toHaveCount(0);
    await page.getByTestId('sino').click();
    await expect(page.getByTestId('lembrete')).toHaveAttribute('data-lido', 'sim');

    // Lido há 25 horas: some da lista.
    await admin().from('crm_notificacoes_lidas').update({ lido_em: new Date(Date.now() - 25 * 3600 * 1000).toISOString() }).eq('empresa_id', emp.id);
    await page.reload();
    await page.getByTestId('sino').click();
    await expect(page.getByTestId('lembrete')).toHaveCount(0);
  });

  test('o sino também aparece na tela de eventos e leva ao cartão no CRM', async ({ page }) => {
    const emp = await criarEmpresa();
    const { data: cli } = await admin().from('crm_clientes').insert({ empresa_id: emp.id, nome: unico('Rita'), telefone: '11922223333' }).select('id').single();
    const { data: neg } = await admin().from('crm_negocios').insert({ empresa_id: emp.id, cliente_id: cli!.id, titulo: 'Festa da Lia', valor: 0, status: 'contato', pedido_novo: true }).select('id').single();
    await entrarComoEmpresa(page, emp.email);
    await expect(page).toHaveURL(/\/proprietario$/);
    await expect(page.getByTestId('sino-contador')).toHaveText('1');
    await page.getByTestId('sino').click();
    await page.getByTestId('lembrete').click();
    await expect(page).toHaveURL(new RegExp(`/proprietario/crm\\?aba=funil&negocio=${neg!.id}`));
    await expect(page.locator(`[data-negocio="${neg!.id}"]`)).toBeVisible();
  });
});
