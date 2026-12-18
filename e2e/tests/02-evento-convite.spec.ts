import { test, expect } from '@playwright/test';
import {
  comoUsuario, convidar, criarEmpresa, criarEvento, criarRecreador, criarTalento,
  daquiADias, evento, statusConvite, unico, admin,
} from '../helpers/banco';
import { criarEventoPelaTela, entrarComoEmpresa, entrarComoRecreador } from '../helpers/telas';

test.describe('Evento, convite e aceite', () => {
  test('empresa cria evento, recreador com o talento recebe o convite e aceita', async ({ browser }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const recreador = await criarRecreador({ talentos: [talento] });
    const titulo = unico('Aniversario Dino');

    // Empresa cria o evento pela tela
    const ctxEmpresa = await browser.newContext();
    const pEmpresa = await ctxEmpresa.newPage();
    await entrarComoEmpresa(pEmpresa, empresa.email);
    await criarEventoPelaTela(pEmpresa, { titulo, talento, data: daquiADias(20), vagas: 2 });
    await expect(pEmpresa.getByText(`1 recreador convidado para "${titulo}"`)).toBeVisible();
    await expect(pEmpresa.getByRole('heading', { name: titulo })).toBeVisible();

    // Recreador vê o convite e aceita
    const ctxRec = await browser.newContext();
    const pRec = await ctxRec.newPage();
    await entrarComoRecreador(pRec, recreador.email);
    await expect(pRec.getByRole('heading', { name: titulo })).toBeVisible();
    await expect(pRec.getByText('2 vagas restantes')).toBeVisible();
    await pRec.getByRole('button', { name: 'Aceitar' }).click();
    await expect(pRec.getByRole('button', { name: 'Agenda (1)' })).toBeVisible();
    await pRec.getByRole('button', { name: 'Agenda (1)' }).click();
    await expect(pRec.getByRole('heading', { name: titulo })).toBeVisible();
    await expect(pRec.getByRole('button', { name: 'Não vou mais poder ir' })).toBeVisible();

    // Banco: convite confirmado e contagem de vagas certa
    const { data: ev } = await admin().from('eventos').select('id, vagas_confirmadas, status').eq('titulo', titulo).single();
    expect(ev).toMatchObject({ vagas_confirmadas: 1, status: 'aberto' });
    expect(await statusConvite(ev!.id, recreador.profissional_id)).toBe('confirmado');

    await ctxEmpresa.close();
    await ctxRec.close();
  });

  test('recreador sem o talento pedido não é convidado', async ({ page }) => {
    const talentoEvento = await criarTalento();
    const outroTalento = await criarTalento();
    const empresa = await criarEmpresa();
    const semMatch = await criarRecreador({ talentos: [outroTalento], disponivel_rede: true });
    const comMatch = await criarRecreador({ talentos: [talentoEvento], disponivel_rede: true });
    const titulo = unico('Festa Match');

    await entrarComoEmpresa(page, empresa.email);
    await criarEventoPelaTela(page, { titulo, talento: talentoEvento, data: daquiADias(21) });
    await expect(page.getByText(`1 recreador convidado para "${titulo}"`)).toBeVisible();
    const { data: convites } = await admin().from('convites_escala').select('profissional_id, eventos!inner(titulo)').eq('eventos.titulo', titulo);
    const ids = (convites ?? []).map((c) => c.profissional_id);
    expect(ids).toContain(comMatch.profissional_id);
    expect(ids).not.toContain(semMatch.profissional_id);
  });

  test('recreador recusa e depois muda de ideia', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const r = await criarRecreador({ talentos: [talento] });
    const ev = await criarEvento(empresa.id, talento, { vagas_totais: 1 });
    await convidar(ev.id, [r.profissional_id]);

    await entrarComoRecreador(page, r.email);
    await page.getByRole('button', { name: 'Recusar' }).click();
    await page.getByRole('button', { name: 'Sim, recusar' }).click();
    await expect.poll(() => statusConvite(ev.id, r.profissional_id)).toBe('recusado');

    await page.getByText(/^Recusados.*\(1\)$/).click();
    await page.getByRole('button', { name: 'Mudei de ideia, quero ir' }).click();
    await expect.poll(() => statusConvite(ev.id, r.profissional_id)).toBe('confirmado');
  });
});

test.describe('Limite de vagas', () => {
  test('com 1 vaga, o segundo recreador não consegue aceitar', async ({ browser }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const r1 = await criarRecreador({ talentos: [talento] });
    const r2 = await criarRecreador({ talentos: [talento] });
    const ev = await criarEvento(empresa.id, talento, { vagas_totais: 1 });
    await convidar(ev.id, [r1.profissional_id, r2.profissional_id]);

    // R2 abre o app ANTES (vê 1 vaga sobrando)
    const ctx2 = await browser.newContext();
    const p2 = await ctx2.newPage();
    await entrarComoRecreador(p2, r2.email);
    await expect(p2.getByText('1 vaga restante')).toBeVisible();

    // R1 aceita primeiro e fica com a vaga
    const ctx1 = await browser.newContext();
    const p1 = await ctx1.newPage();
    await entrarComoRecreador(p1, r1.email);
    await p1.getByRole('button', { name: 'Aceitar' }).click();
    await expect(p1.getByRole('button', { name: 'Agenda (1)' })).toBeVisible();

    // R2 tenta aceitar com a tela desatualizada: o banco barra
    await p2.getByRole('button', { name: 'Aceitar' }).click();
    await expect(p2.getByText('As vagas para o seu talento neste evento já foram preenchidas.')).toBeVisible();
    await expect(p2.getByText('Vagas preenchidas')).toBeVisible();
    await expect(p2.getByRole('button', { name: 'Aceitar' })).toBeDisabled();

    const e = await evento(ev.id);
    expect(e).toMatchObject({ vagas_confirmadas: 1, status: 'preenchido' });
    expect(await statusConvite(ev.id, r2.profissional_id)).toBe('expirado');   // a vaga encheu: o convite expira (volta a pendente se a vaga reabrir)

    await ctx1.close();
    await ctx2.close();
  });

  test('banco recusa aceite além das vagas mesmo chamando a API direto', async () => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const r1 = await criarRecreador({ talentos: [talento] });
    const r2 = await criarRecreador({ talentos: [talento] });
    const ev = await criarEvento(empresa.id, talento, { vagas_totais: 1 });
    await convidar(ev.id, [r1.profissional_id, r2.profissional_id]);

    const idConvite = async (prof: string) =>
      (await admin().from('convites_escala').select('id').eq('evento_id', ev.id).eq('profissional_id', prof).single()).data!.id;

    const c1 = await comoUsuario(r1.email);
    const c2 = await comoUsuario(r2.email);
    // Os dois ao mesmo tempo: só um pode ganhar
    const [a, b] = await Promise.all([
      c1.rpc('responder_convite', { p_convite: await idConvite(r1.profissional_id), p_resposta: 'confirmado' }),
      c2.rpc('responder_convite', { p_convite: await idConvite(r2.profissional_id), p_resposta: 'confirmado' }),
    ]);
    const erros = [a.error, b.error].filter(Boolean);
    expect(erros).toHaveLength(1);
    expect(erros[0]!.message).toContain('VAGAS_ESGOTADAS');
    expect((await evento(ev.id)).vagas_confirmadas).toBe(1);
  });

  test('recreador que desiste libera a vaga', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const r = await criarRecreador({ talentos: [talento] });
    const ev = await criarEvento(empresa.id, talento, { vagas_totais: 1 });
    await convidar(ev.id, [r.profissional_id]);

    await entrarComoRecreador(page, r.email);
    await page.getByRole('button', { name: 'Aceitar' }).click();
    await page.getByRole('button', { name: 'Agenda (1)' }).click();
    await page.getByRole('button', { name: 'Não vou mais poder ir' }).click();
    await page.getByRole('button', { name: 'Sim, não vou' }).click();
    await expect(page.getByRole('button', { name: 'Agenda (0)' })).toBeVisible();

    await expect.poll(async () => (await evento(ev.id)).vagas_confirmadas).toBe(0);
    expect((await evento(ev.id)).status).toBe('aberto');
  });
});
