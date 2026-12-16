import { test, expect } from '@playwright/test';
import { comoUsuario, criarEmpresa, daquiADias, unico, admin } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

async function festa(empId: string, extra: Record<string, unknown>) {
  const { data: cli } = await admin().from('crm_clientes').insert({ empresa_id: empId, nome: unico('Lia'), telefone: '11933332222' }).select('id').single();
  const { data: neg } = await admin().from('crm_negocios').insert({ empresa_id: empId, cliente_id: cli!.id, titulo: 'Festa do Pedro', valor: 800, status: 'fechado', ...extra }).select('id').single();
  return neg!.id as string;
}

test.describe('Checklist da festa', () => {
  test('dono começa a lista, marca e acrescenta itens, e a véspera vira lembrete com WhatsApp', async ({ page }) => {
    const emp = await criarEmpresa();
    await festa(emp.id, { data_evento: daquiADias(1), horario: '15:00', local: 'Salão Alegria' });
    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm?aba=funil');

    await page.getByTestId('checklist-abrir').click();
    const form = page.getByTestId('form-checklist');
    await form.getByTestId('checklist-comecar').click();
    await expect(form.getByTestId('checklist-item')).toHaveCount(11);

    await form.getByRole('checkbox', { name: 'Confirmar data, horário e local com o cliente' }).click();
    await expect.poll(async () => (await admin().from('crm_checklist').select('id').eq('empresa_id', emp.id).eq('feito', true)).data?.length).toBe(1);

    await form.getByLabel('Novo item de Antes da festa').fill('Comprar bexigas');
    await form.getByLabel('Novo item de Antes da festa').press('Enter');
    await expect(form.getByTestId('checklist-item')).toHaveCount(12);

    const href = decodeURIComponent((await form.getByTestId('lembrar-cliente').getAttribute('href')) ?? '');
    expect(href).toContain('wa.me/5511933332222');
    expect(href).toContain('Salão Alegria');
    expect(href).toContain('15:00');
    await expect(form.getByTestId('agradecer-cliente')).toBeVisible();

    await page.goto('/proprietario/crm');
    await page.getByRole('button', { name: /^Lembretes/ }).click();
    await expect(page.getByTestId('lembrete').filter({ hasText: 'Amanhã tem Festa do Pedro' })).toContainText('Lembre o cliente');
  });

  test('outra empresa não vê nem mexe no checklist', async () => {
    const dona = await criarEmpresa();
    const outra = await criarEmpresa();
    const negId = await festa(dona.id, { data_evento: daquiADias(10) });
    await admin().from('crm_checklist').insert({ empresa_id: dona.id, negocio_id: negId, fase: 'antes', texto: 'Secreto' });
    const o = await comoUsuario(outra.email);
    expect((await o.from('crm_checklist').select('id')).data).toEqual([]);
    expect((await o.from('crm_checklist').insert({ empresa_id: outra.id, negocio_id: negId, fase: 'antes', texto: 'Invasão' })).error).not.toBeNull();
    expect((await o.from('crm_checklist').insert({ empresa_id: dona.id, negocio_id: negId, fase: 'antes', texto: 'Invasão' })).error).not.toBeNull();
  });
});
