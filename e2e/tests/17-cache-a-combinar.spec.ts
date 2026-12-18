/** Cachê "a combinar" (valor definido só no dia da festa) e mensagem de WhatsApp sem valores. */
import { test, expect } from '@playwright/test';
import { admin, comoUsuario, convidar, criarEmpresa, criarEvento, criarRecreador, criarTalento, daquiADias } from '../helpers/banco';
import { entrarComoEmpresa, entrarComoRecreador, preencherLinha } from '../helpers/telas';

async function ativarPlano(empresaId: string) {
  const { error } = await admin().from('assinaturas').upsert({ empresa_id: empresaId, status: 'ativa', proximo_vencimento: daquiADias(30) }, { onConflict: 'empresa_id' });
  if (error) throw error;
}
const reais = (v: number) => new RegExp(`R\\$\\s*${v.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`);

test.describe('Cachê a combinar', () => {
  test('mensagem do WhatsApp não mostra valores; vaga "a combinar" é criada sem valor', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    await entrarComoEmpresa(page, empresa.email);

    await page.getByRole('button', { name: 'Novo', exact: true }).click();
    const titulo = `Festa combinar ${Date.now()}`;
    await page.locator('#titulo').fill(titulo);
    await page.locator('#cliente').fill('Cliente E2E');
    await page.locator('#data').fill(daquiADias(10));
    await page.locator('#inicio').fill('14:00');
    await page.locator('#fim').fill('18:00');
    await page.locator('#local').fill('Rua das Festas, 10, Jundiaí');
    await preencherLinha(page, 1, { qtd: 2, talento });   // sem cachê: a linha nova já vem "A combinar"
    await expect(page.getByLabel('Cachê a combinar na linha 1')).toBeChecked();
    await page.locator('#convidar-rede').check();
    await page.getByRole('button', { name: 'Criar e convidar' }).click();

    const link = page.getByRole('link', { name: /Avisar no WhatsApp/ });
    await expect(link).toBeVisible();
    const texto = decodeURIComponent((await link.getAttribute('href'))!.split('?text=')[1]);
    expect(texto).toContain(`2× ${talento}`);
    expect(texto).not.toMatch(/R\$/);
    expect(texto).not.toContain('💰');

    const { data: ev } = await admin().from('eventos').select('id, valor_cache').eq('titulo', titulo).single();
    expect(Number(ev!.valor_cache)).toBe(0);
    const { data: vaga } = await admin().from('evento_vagas').select('cache, a_combinar').eq('evento_id', ev!.id).single();
    expect(vaga).toEqual({ cache: null, a_combinar: true });
  });

  test('recreador aceita sem ver valor e a empresa define o valor depois, na aba Equipe', async ({ page, browser }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    await ativarPlano(empresa.id);
    const r = await criarRecreador({ talentos: [talento] });
    const ev = await criarEvento(empresa.id, talento, { data_evento: daquiADias(0), hora_inicio: '00:00', hora_fim: '23:59', vagas_por_talento: [{ talento, vagas: 1, a_combinar: true }] });
    await convidar(ev.id, [r.profissional_id]);

    // recreador: vê "A combinar" e confirma normalmente
    const ctx = await browser.newContext();
    const paginaRec = await ctx.newPage();
    await entrarComoRecreador(paginaRec, r.email);
    await expect(paginaRec.getByText('A combinar').first()).toBeVisible();
    const recr = await comoUsuario(r.email);
    const visto = ((await recr.rpc('meus_convites')).data as { convite_id: string; valor_cache: number | null }[])[0];
    expect(visto.valor_cache).toBeNull();
    const resp = await recr.rpc('responder_convite', { p_convite: visto.convite_id, p_resposta: 'confirmado' });
    expect(resp.error).toBeNull();
    await ctx.close();

    // empresa: a pagar mostra "a definir", sem somar zero; não deixa marcar pago
    const c = await comoUsuario(empresa.email);
    const semValor = await c.rpc('cache_pagamento_salvar', { p_evento: ev.id, p_profissional: r.profissional_id, p_pago: true });
    expect(semValor.error?.message).toContain('CACHE_SEM_VALOR');

    await entrarComoEmpresa(page, empresa.email);
    await page.goto('/proprietario/crm');
    await page.getByRole('button', { name: 'Equipe', exact: true }).click();
    await expect(page.getByTestId('equipe-a-definir')).toBeVisible();
    await expect(page.getByTestId('equipe-a-pagar')).toContainText(reais(0));
    await page.getByTestId('sino').click();
    await expect(page.getByTestId('lembrete').filter({ hasText: `Definir o cachê a combinar de ${r.nome}` })).toBeVisible();
    await page.keyboard.press('Escape');

    // empresa define o valor combinado no dia da festa
    await page.getByRole('button', { name: 'Equipe', exact: true }).click();
    await page.getByRole('button', { name: new RegExp(`Definir valor de ${r.nome} em ${ev.titulo}`) }).click();
    await page.locator('#def-valor').fill('150');
    await page.getByRole('button', { name: 'Salvar valor' }).click();
    await expect(page.getByTestId('equipe-a-pagar')).toContainText(reais(150));
    await page.getByRole('button', { name: new RegExp(`Marcar como pago ${r.nome} em ${ev.titulo}`) }).click();
    await expect(page.getByTestId('equipe-pago-mes')).toContainText(reais(150));

    // o recreador passa a ver o valor definido
    const a = ((await (await comoUsuario(r.email)).rpc('meus_a_receber')).data as { total: number }[])[0];
    expect(Number(a.total)).toBe(150);
  });
});
