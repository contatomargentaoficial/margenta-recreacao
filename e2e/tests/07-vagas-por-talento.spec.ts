/** Vagas por talento: 1 mágico + 1 palhaço + 1 garçom no mesmo evento. */
import { test, expect } from '@playwright/test';
import { admin, comoUsuario, criarEmpresa, criarEvento, criarRecreador, criarTalento, daquiADias, unico } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

async function conviteDe(eventoId: string, profissionalId: string) {
  const { data } = await admin().from('convites_escala').select('id, status, talento')
    .eq('evento_id', eventoId).eq('profissional_id', profissionalId).single();
  return data!;
}
async function aceitar(email: string, conviteId: string) {
  return (await comoUsuario(email)).rpc('responder_convite', { p_convite: conviteId, p_resposta: 'confirmado' });
}

test.describe('Vagas por talento', () => {
  test('cada talento ocupa a própria vaga e o evento só enche quando todas enchem', async () => {
    const [mago, palhaco] = [await criarTalento(), await criarTalento()];
    const empresa = await criarEmpresa();
    const rMago = await criarRecreador({ talentos: [mago] });
    const rMago2 = await criarRecreador({ talentos: [mago] });
    const rPalhaco = await criarRecreador({ talentos: [palhaco] });
    const ev = await criarEvento(empresa.id, mago, { vagas_por_talento: [{ talento: mago, vagas: 1 }, { talento: palhaco, vagas: 1 }] });
    const c = await comoUsuario(empresa.email);
    expect((await c.rpc('convidar_evento', { p_evento: ev.id })).data).toBe(3);

    // convite já nasce com o talento da vaga
    expect((await conviteDe(ev.id, rMago.profissional_id)).talento).toBe(mago);
    expect((await conviteDe(ev.id, rPalhaco.profissional_id)).talento).toBe(palhaco);

    expect((await aceitar(rMago.email, (await conviteDe(ev.id, rMago.profissional_id)).id)).error).toBeNull();
    // 2º mágico: vaga de mágico já encheu, mesmo sobrando vaga de palhaço
    const r2 = await aceitar(rMago2.email, (await conviteDe(ev.id, rMago2.profissional_id)).id);
    expect(r2.error?.message).toContain('VAGAS_ESGOTADAS');
    const { data: aberto } = await admin().from('eventos').select('status, vagas_confirmadas, vagas_totais').eq('id', ev.id).single();
    expect(aberto).toMatchObject({ status: 'aberto', vagas_confirmadas: 1, vagas_totais: 2 });

    expect((await aceitar(rPalhaco.email, (await conviteDe(ev.id, rPalhaco.profissional_id)).id)).error).toBeNull();
    const { data: cheio } = await admin().from('eventos').select('status, vagas_confirmadas').eq('id', ev.id).single();
    expect(cheio).toMatchObject({ status: 'preenchido', vagas_confirmadas: 2 });
  });

  test('aceites simultâneos nunca passam do limite do talento', async () => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const rs = await Promise.all([1, 2, 3, 4].map(() => criarRecreador({ talentos: [talento] })));
    const ev = await criarEvento(empresa.id, talento, { vagas_por_talento: [{ talento, vagas: 2 }] });
    await (await comoUsuario(empresa.email)).rpc('convidar_evento', { p_evento: ev.id });
    const clientes = await Promise.all(rs.map((r) => comoUsuario(r.email)));
    const ids = await Promise.all(rs.map(async (r) => (await conviteDe(ev.id, r.profissional_id)).id));
    const resp = await Promise.all(clientes.map((c, i) => c.rpc('responder_convite', { p_convite: ids[i], p_resposta: 'confirmado' })));
    expect(resp.filter((r) => !r.error)).toHaveLength(2);
    expect(resp.filter((r) => r.error?.message.includes('VAGAS_ESGOTADAS'))).toHaveLength(2);
    const { count } = await admin().from('convites_escala').select('id', { count: 'exact', head: true }).eq('evento_id', ev.id).eq('status', 'confirmado');
    expect(count).toBe(2);
  });

  test('quem tem dois talentos do evento cai na vaga que ainda está aberta', async () => {
    const [a, b] = [await criarTalento(), await criarTalento()];
    const empresa = await criarEmpresa();
    const soA = await criarRecreador({ talentos: [a] });
    const duplo = await criarRecreador({ talentos: [a, b] });
    const ev = await criarEvento(empresa.id, a, { vagas_por_talento: [{ talento: a, vagas: 1 }, { talento: b, vagas: 1 }] });
    await (await comoUsuario(empresa.email)).rpc('convidar_evento', { p_evento: ev.id });
    expect((await aceitar(soA.email, (await conviteDe(ev.id, soA.profissional_id)).id)).error).toBeNull();
    expect((await aceitar(duplo.email, (await conviteDe(ev.id, duplo.profissional_id)).id)).error).toBeNull();
    expect((await conviteDe(ev.id, duplo.profissional_id)).talento).toBe(b);
  });

  test('empresa não reduz nem remove vaga que já tem confirmado, e não edita vagas direto na tabela', async () => {
    const [a, b] = [await criarTalento(), await criarTalento()];
    const empresa = await criarEmpresa();
    const r = await criarRecreador({ talentos: [a] });
    const ev = await criarEvento(empresa.id, a, { vagas_por_talento: [{ talento: a, vagas: 1 }, { talento: b, vagas: 1 }] });
    const c = await comoUsuario(empresa.email);
    await c.rpc('convidar_evento', { p_evento: ev.id });
    await aceitar(r.email, (await conviteDe(ev.id, r.profissional_id)).id);

    const tirar = await c.rpc('definir_vagas_evento', { p_evento: ev.id, p_vagas: [{ talento: b, vagas: 2 }] });
    expect(tirar.error?.message).toContain('VAGAS_MENOR_QUE_CONFIRMADOS');
    const direto = await c.from('eventos').update({ vagas_totais: 9 }).eq('id', ev.id);
    expect(direto.error?.message).toContain('USE_VAGAS_POR_TALENTO');
    // aumentar e tirar a vaga sem confirmado é permitido
    const ok = await c.rpc('definir_vagas_evento', { p_evento: ev.id, p_vagas: [{ talento: a, vagas: 3 }] });
    expect(ok.error).toBeNull();
  });

  test('pela tela: 2 talentos com vagas diferentes, "Quem vai" agrupado por talento', async ({ page }) => {
    const [a, b] = [await criarTalento(), await criarTalento()];
    const empresa = await criarEmpresa();
    const ra = await criarRecreador({ talentos: [a] });
    await criarRecreador({ talentos: [b] });
    await entrarComoEmpresa(page, empresa.email);

    const titulo = unico('Festa Grupos');
    await page.getByRole('button', { name: 'Novo', exact: true }).click();
    await page.locator('#titulo').fill(titulo);
    await page.locator('#cliente').fill('Cliente');
    await page.locator('#data').fill(daquiADias(30));
    await page.locator('#cache').fill('200');
    await page.locator('#inicio').fill('14:00');
    await page.locator('#fim').fill('18:00');
    await page.locator('#local').fill('Rua A, 1');
    await page.getByRole('button', { name: a, exact: true }).click();
    await page.getByRole('button', { name: b, exact: true }).click();
    await page.getByLabel(`Vagas de ${b}`).fill('2');
    await page.getByRole('button', { name: 'Criar e convidar' }).click();
    await expect(page.getByRole('heading', { name: titulo })).toBeVisible();

    const { data: ev } = await admin().from('eventos').select('id, vagas_totais').eq('titulo', titulo).single();
    expect(ev!.vagas_totais).toBe(3);
    await aceitar(ra.email, (await conviteDe(ev!.id, ra.profissional_id)).id);

    await page.getByRole('button', { name: 'Quem vai' }).first().click();
    await expect(page.getByRole('region', { name: `Vaga de ${a}` }).getByText('1/1 confirmados')).toBeVisible();
    await expect(page.getByRole('region', { name: `Vaga de ${b}` }).getByText('0/2 confirmados')).toBeVisible();
  });
});
