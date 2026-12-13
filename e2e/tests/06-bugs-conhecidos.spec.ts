/**
 * BUGS CONHECIDOS (achados pelo QA em 12/12/2026).
 * Cada teste descreve o comportamento CERTO e está marcado com test.fail():
 * enquanto o bug existir, o teste "passa" (falha esperada). Quando alguém corrigir,
 * o Playwright avisa ("passou inesperadamente") e basta tirar o test.fail().
 */
import { test, expect } from '@playwright/test';
import {
  SENHA, admin, comoUsuario, convidar, criarEmpresa, criarEvento, criarRecreador, criarTalento, daquiADias, unico,
} from '../helpers/banco';
import { entrarComoEmpresa, entrarComoRecreador } from '../helpers/telas';

test.describe('Bugs conhecidos', () => {
  test('BUG-1: evento com vários talentos deveria salvar (hoje estoura o limite de 100 letras)', async ({ page }) => {
    test.fail(process.env.E2E_MOSTRAR_BUGS !== '1');
    const longo = `Contação de Histórias e Teatro ${unico('x')}`; // ~40 letras
    await admin().from('talentos').insert({ nome: longo, criado_por: null });
    const empresa = await criarEmpresa();
    await entrarComoEmpresa(page, empresa.email);

    const titulo = unico('Festa Completa');
    await page.getByRole('button', { name: 'Novo', exact: true }).click();
    await page.locator('#titulo').fill(titulo);
    await page.locator('#cliente').fill('Cliente');
    await page.locator('#data').fill(daquiADias(30));
    await page.locator('#cache').fill('200');
    await page.locator('#inicio').fill('14:00');
    await page.locator('#fim').fill('18:00');
    await page.locator('#local').fill('Rua A, 1');
    await page.locator('#vagas').fill('3');
    for (const t of ['Recreação Geral', 'Pintura Facial', 'Escultura em Balões', 'Mágico', longo]) {
      await page.getByRole('button', { name: t, exact: true }).click();
    }
    await page.getByRole('button', { name: 'Criar e convidar' }).click();
    await expect(page.getByRole('heading', { name: titulo })).toBeVisible();
  });

  test('BUG-2: no teste grátis, adiar o evento no próprio dia deveria funcionar', async () => {
    test.fail(process.env.E2E_MOSTRAR_BUGS !== '1');
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    // Evento hoje, mais tarde (ainda não aconteceu)
    const ev = await criarEvento(empresa.id, talento, { data_evento: daquiADias(0), hora_inicio: '23:00', hora_fim: '23:59' });
    const c = await comoUsuario(empresa.email);
    const r = await c.from('eventos').update({ data_evento: daquiADias(7) }).eq('id', ev.id).select('id');
    expect(r.error).toBeNull();
  });

  test('BUG-3: mudar a data e reduzir as vagas na mesma edição deveria funcionar', async () => {
    test.fail(process.env.E2E_MOSTRAR_BUGS !== '1');
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const r1 = await criarRecreador({ talentos: [talento], disponivel_rede: true });
    const r2 = await criarRecreador({ talentos: [talento], disponivel_rede: true });
    const ev = await criarEvento(empresa.id, talento, { vagas_totais: 2 });
    await convidar(ev.id, [r1.profissional_id, r2.profissional_id]);
    for (const r of [r1, r2]) {
      const { data } = await admin().from('convites_escala').select('id').eq('evento_id', ev.id).eq('profissional_id', r.profissional_id).single();
      expect((await (await comoUsuario(r.email)).rpc('responder_convite', { p_convite: data!.id, p_resposta: 'confirmado' })).error).toBeNull();
    }
    // Mudar a data já devolve todos para "pendente"; então reduzir para 1 vaga não fere ninguém
    const c = await comoUsuario(empresa.email);
    const res = await c.from('eventos').update({ data_evento: daquiADias(45), vagas_totais: 1 }).eq('id', ev.id).select('id');
    expect(res.error).toBeNull();
  });

  test('BUG-4: aviso "agora você faz parte da equipe" deveria aparecer uma vez só', async ({ page }) => {
    test.fail(process.env.E2E_MOSTRAR_BUGS !== '1');
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const r = await criarRecreador({ talentos: [talento] });
    await page.goto(`/login/recreador?empresa=${empresa.id}`);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.locator('#email').fill(r.email);
    await page.locator('#senha').fill(SENHA);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page).toHaveURL(/\/recreador$/);
    const aviso = page.getByText(`Agora você faz parte da equipe ${empresa.empresa_nome}`);
    await expect(aviso.first()).toBeVisible();
    await page.waitForTimeout(1500);
    await expect(aviso).toHaveCount(1);
  });

  test('BUG-5: contador "Convites (n)" não deveria contar evento já lotado', async ({ page }) => {
    test.fail(process.env.E2E_MOSTRAR_BUGS !== '1');
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const r1 = await criarRecreador({ talentos: [talento], disponivel_rede: true });
    const r2 = await criarRecreador({ talentos: [talento], disponivel_rede: true });
    const ev = await criarEvento(empresa.id, talento, { vagas_totais: 1 });
    await convidar(ev.id, [r1.profissional_id, r2.profissional_id]);
    const { data } = await admin().from('convites_escala').select('id').eq('evento_id', ev.id).eq('profissional_id', r1.profissional_id).single();
    expect((await (await comoUsuario(r1.email)).rpc('responder_convite', { p_convite: data!.id, p_resposta: 'confirmado' })).error).toBeNull();

    await entrarComoRecreador(page, r2.email);
    await expect(page.getByText('Vagas preenchidas')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Convites (0)' })).toBeVisible({ timeout: 3000 });
  });
});
