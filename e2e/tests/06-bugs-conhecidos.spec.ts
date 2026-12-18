/**
 * BUGS CONHECIDOS (achados pelo QA em 12/12/2026).
 * Todos corrigidos: ficam como teste de regressão (BUG-2 a BUG-5 foram corrigidos em 13/12/2026).
 */
import { test, expect } from '@playwright/test';
import {
  SENHA, admin, comoUsuario, convidar, criarEmpresa, criarEvento, criarRecreador, criarTalento, daquiADias, gerarCPF, unico,
} from '../helpers/banco';
import { entrarComoEmpresa, entrarComoRecreador, preencherLinha } from '../helpers/telas';

test.describe('Bugs conhecidos', () => {
  test('BUG-1 (corrigido): evento com vários talentos salva (antes estourava 100 letras)', async ({ page }) => {
    const longo = `Contação de Histórias e Teatro ${unico('x')}`; // ~40 letras
    await admin().from('talentos').insert({ nome: longo, criado_por: null });
    const empresa = await criarEmpresa();
    await entrarComoEmpresa(page, empresa.email);

    const titulo = unico('Festa Completa');
    await page.getByRole('button', { name: 'Novo', exact: true }).click();
    await page.locator('#titulo').fill(titulo);
    await page.locator('#cliente').fill('Cliente');
    await page.locator('#data').fill(daquiADias(30));
    await page.locator('#inicio').fill('14:00');
    await page.locator('#fim').fill('18:00');
    await page.locator('#local').fill('Rua A, 1');
    const lista = ['Recreação Geral', 'Pintura Facial', 'Escultura em Balões', 'Mágico', longo];
    for (const [i, t] of lista.entries()) await preencherLinha(page, i + 1, { qtd: 1, talento: t, cache: 200 });
    await page.locator('#convidar-rede').check();
    await page.getByRole('button', { name: 'Criar e convidar' }).click();
    await expect(page.getByRole('heading', { name: titulo })).toBeVisible();
  });

  test('BUG-2: no teste grátis, adiar o evento no próprio dia deveria funcionar', async () => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    // Evento hoje, no fim do dia (ainda não aconteceu; só falha nos 2 últimos minutos do dia)
    const ev = await criarEvento(empresa.id, talento, { data_evento: daquiADias(0), hora_inicio: '23:58', hora_fim: '23:59' });
    const c = await comoUsuario(empresa.email);
    const r = await c.from('eventos').update({ data_evento: daquiADias(7) }).eq('id', ev.id).select('id');
    expect(r.error).toBeNull();
  });

  test('BUG-3: mudar a data e reduzir as vagas na mesma edição deveria funcionar', async () => {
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
    // Fluxo real da tela: grava o evento (data nova devolve todos para "pendente") e depois as vagas por talento
    const c = await comoUsuario(empresa.email);
    const res = await c.from('eventos').update({ data_evento: daquiADias(45) }).eq('id', ev.id).select('id');
    expect(res.error).toBeNull();
    const vagas = await c.rpc('definir_vagas_evento', { p_evento: ev.id, p_vagas: [{ talento, vagas: 1 }] });
    expect(vagas.error).toBeNull();
  });

  test('BUG-4: aviso "agora você faz parte da equipe" deveria aparecer uma vez só', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const r = await criarRecreador({ talentos: [talento] });
    await page.goto(`/login/recreador?empresa=${empresa.id}`);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.locator('#email').fill(r.email);
    await page.locator('#senha').fill(SENHA);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByTestId('aceite-equipe')).toBeVisible();
    await page.locator('#cpf-aceite').fill(gerarCPF());
    await page.getByTestId('aceite-dados-equipe').check();
    await page.getByRole('button', { name: 'Autorizar e entrar na equipe' }).click();
    await expect(page).toHaveURL(/\/recreador$/);
    const aviso = page.getByText(`Agora você faz parte da equipe ${empresa.empresa_nome}`);
    await expect(aviso.first()).toBeVisible();
    await page.waitForTimeout(1500);
    await expect(aviso).toHaveCount(1);
  });

  test('BUG-5: contador "Convites (n)" não deveria contar evento já lotado', async ({ page }) => {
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
