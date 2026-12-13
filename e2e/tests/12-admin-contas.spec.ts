import { test, expect } from '@playwright/test';
import { comoUsuario, criarAdmin, criarEmpresa, criarRecreador, criarTalento } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

test.describe('Admin: visão das contas', () => {
  test('só admin lê as funções; empresa e recreador comuns são recusados e não há telefone nem PIX', async () => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const rec = await criarRecreador({ talentos: [talento] });
    const adm = await criarAdmin();

    for (const email of [empresa.email, rec.email]) {
      const c = await comoUsuario(email);
      expect((await c.rpc('admin_listar_contas', { p_tipo: 'empresa' })).error?.message).toContain('Apenas administradores');
      expect((await c.rpc('admin_resumo_contas', { p_dias: 30 })).error?.message).toContain('Apenas administradores');
    }

    const c = await comoUsuario(adm.email);
    const emp = await c.rpc('admin_listar_contas', { p_tipo: 'empresa' });
    expect(emp.error).toBeNull();
    expect((emp.data as { email: string }[]).some(e => e.email === empresa.email)).toBe(true);
    const recs = await c.rpc('admin_listar_contas', { p_tipo: 'recreador' });
    const meu = (recs.data as Record<string, unknown>[]).find(r => r.email === rec.email)!;
    expect(meu.talentos).toEqual([talento]);
    expect(Object.keys(meu)).not.toEqual(expect.arrayContaining(['telefone']));
    expect(Object.keys(meu)).not.toEqual(expect.arrayContaining(['pix_chave']));
    expect((await c.rpc('admin_listar_contas', { p_tipo: 'outro' })).error?.message).toContain('TIPO_INVALIDO');

    const resumo = (await c.rpc('admin_resumo_contas', { p_dias: 30 })).data;
    expect(resumo.cadastros).toHaveLength(30);
    expect(resumo.totais.empresas).toBeGreaterThanOrEqual(2);
  });

  test('tela: abas Empresas/Recreadores, busca na lista e gráficos', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const rec = await criarRecreador({ talentos: [talento] });
    const adm = await criarAdmin();

    await entrarComoEmpresa(page, adm.email);
    await page.goto('/admin');
    await page.getByRole('tab', { name: 'Contas' }).click();

    const contas = page.getByTestId('admin-contas');
    await contas.getByLabel('Buscar conta').fill(empresa.empresa_nome);
    await expect(page.getByTestId('lista-empresas')).toContainText(empresa.empresa_nome);
    await expect(page.getByTestId('lista-empresas')).toContainText('Teste');

    await contas.getByRole('tab', { name: /Recreadores/ }).click();
    await contas.getByLabel('Buscar conta').fill(talento);
    await expect(page.getByTestId('lista-recreadores')).toContainText(rec.nome);

    await contas.getByRole('button', { name: 'Gráficos' }).click();
    await expect(page.getByTestId('grafico-cadastros')).toBeVisible();
    await expect(page.getByText('Recreadores por talento (top 8)')).toBeVisible();
    await contas.getByRole('tab', { name: /Empresas/ }).click();
    await expect(page.getByText('Empresas por situação da assinatura')).toBeVisible();
  });
});
