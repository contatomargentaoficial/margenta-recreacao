import { test, expect, type Browser } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { criarEmpresa, unico, admin } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

const PORTA = Number(process.env.E2E_PORTA ?? 3000);

/** Visitante: outro navegador, sem login, que só abre o link público. */
async function visitante(browser: Browser) {
  const origin = `http://localhost:${PORTA}`;
  const ctx = await browser.newContext({
    locale: 'pt-BR',
    storageState: { cookies: [], origins: [{ origin, localStorage: [{ name: 'margenta-aviso-armazenamento', value: '1' }] }] },
  });
  return { ctx, page: await ctx.newPage() };
}

test.describe('Captação: página pública "Peça seu orçamento"', () => {
  test('empresa pega o link, o cliente pede orçamento e o pedido cai no funil com a origem', async ({ page, browser }) => {
    const emp = await criarEmpresa();
    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm');
    await page.getByRole('button', { name: 'Captação', exact: true }).click();
    const link = await page.getByTestId('captacao-link').inputValue();
    expect(link).toMatch(/\/o\/[a-z0-9-]+$/);
    await expect(page.getByTestId('captacao-qr')).toBeVisible();
    await expect(page.getByTestId('captacao-resultado')).toContainText('Nenhum pedido');

    const { ctx, page: cliente } = await visitante(browser);
    const nome = unico('Joana');
    await cliente.goto(`${link}?c=qr`);
    await expect(cliente.getByTestId('pagina-pedido')).toContainText(emp.empresa_nome);
    await cliente.locator('#ped-nome').fill(nome);
    await cliente.locator('#ped-tel').fill('(11) 97777-6666');
    await cliente.locator('#ped-tipo').selectOption('Aniversário');
    await cliente.locator('#ped-criancas').fill('15');
    await cliente.locator('#ped-cidade').fill('Moema');
    await cliente.locator('#ped-recado').fill('Tema super-heróis');
    await cliente.getByTestId('pedido-enviar').click();
    await expect(cliente.getByTestId('pedido-erro')).toContainText('aviso de privacidade');
    await cliente.locator('#ped-ok').check();
    await cliente.getByTestId('pedido-enviar').click();
    await expect(cliente.getByTestId('pedido-enviado')).toBeVisible();
    await ctx.close();

    const { data: clientes } = await admin().from('crm_clientes').select('id, nome, origem').eq('empresa_id', emp.id);
    expect(clientes).toEqual([expect.objectContaining({ nome, origem: 'qr_code' })]);
    const { data: negocios } = await admin().from('crm_negocios').select('status, pedido_novo, criancas, segmento').eq('empresa_id', emp.id);
    expect(negocios).toEqual([{ status: 'contato', pedido_novo: true, criancas: 15, segmento: 'Aniversário' }]);

    await page.goto('/proprietario/crm?aba=funil');
    await expect(page.getByRole('button', { name: /^Funil \(1 novo\)/ })).toBeVisible();
    const coluna = page.getByTestId('coluna-contato');
    await expect(coluna.getByTestId('cartao')).toContainText('novo pedido');
    await expect(coluna.getByTestId('cartao')).toContainText('QR code');
    await expect(coluna.getByTestId('responder-whatsapp')).toBeVisible();
    await page.getByTestId('sino').click();
    await expect(page.getByTestId('lembrete')).toContainText('Novo pedido de orçamento');
    await page.keyboard.press('Escape');

    // Abrir o cartão tira o selo
    await page.getByRole('button', { name: 'Funil', exact: false }).first().click();
    await coluna.getByRole('button', { name: /Abrir/ }).click();
    await page.getByRole('button', { name: 'Fechar' }).click();
    await expect.poll(async () => (await admin().from('crm_negocios').select('pedido_novo').eq('empresa_id', emp.id)).data?.[0]?.pedido_novo).toBe(false);

    await page.getByRole('button', { name: 'Captação', exact: true }).click();
    await expect(page.getByTestId('captacao-resultado')).toContainText('1 pedido');
  });

  test('endereço inexistente e página pausada mostram "indisponível"', async ({ page, browser }) => {
    const { ctx, page: v } = await visitante(browser);
    await v.goto('/o/nao-existe-mesmo');
    await expect(v.getByTestId('pedido-indisponivel')).toBeVisible();

    const emp = await criarEmpresa();
    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm');
    await page.getByRole('button', { name: 'Captação', exact: true }).click();
    const link = await page.getByTestId('captacao-link').inputValue();
    await page.getByTestId('captacao-alternar').click();
    await expect(page.getByTestId('captacao-status')).toHaveText('Pausada');
    await v.goto(link);
    await expect(v.getByTestId('pedido-indisponivel')).toBeVisible();
    await ctx.close();
  });

  test('privacidade: visitante sem login não lê nada e o campo-isca não grava pedido', async () => {
    const emp = await criarEmpresa();
    await admin().from('crm_pagina_pedido').insert({ empresa_id: emp.id, slug: unico('priv').toLowerCase() });
    const { data: pagina } = await admin().from('crm_pagina_pedido').select('slug').eq('empresa_id', emp.id).single();
    const anon = createClient(process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321', process.env.SUPABASE_ANON_KEY ?? '');

    for (const tabela of ['crm_clientes', 'crm_negocios', 'crm_pagina_pedido']) {
      const r = await anon.from(tabela).select('*');
      expect(r.data ?? []).toHaveLength(0);
    }
    const pub = await anon.rpc('pagina_pedido_publica', { p_slug: pagina!.slug });
    expect(pub.data).toEqual([{ empresa_nome: emp.empresa_nome }]);

    const robo = await anon.rpc('pedido_orcamento_enviar', { p_slug: pagina!.slug, p_nome: 'Robô', p_telefone: '11966665555', p_data: null, p_tipo: null, p_criancas: null, p_cidade: null, p_recado: null, p_consentimento: true, p_canal: 'link', p_site: 'spam' });
    expect(robo.error).toBeNull();
    const semAceite = await anon.rpc('pedido_orcamento_enviar', { p_slug: pagina!.slug, p_nome: 'Ana', p_telefone: '11966665555', p_data: null, p_tipo: null, p_criancas: null, p_cidade: null, p_recado: null, p_consentimento: false, p_canal: 'link', p_site: '' });
    expect(semAceite.error?.message).toContain('PEDIDO_CONSENTIMENTO');
    const { data } = await admin().from('crm_clientes').select('id').eq('empresa_id', emp.id);
    expect(data).toHaveLength(0);
  });
});
