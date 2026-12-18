/** Vagas por talento: 1 mágico + 1 palhaço + 1 garçom no mesmo evento. */
import { test, expect } from '@playwright/test';
import { admin, comoUsuario, criarEmpresa, criarEvento, criarRecreador, criarTalento, daquiADias, unico } from '../helpers/banco';
import { entrarComoEmpresa, entrarComoRecreador, preencherLinha } from '../helpers/telas';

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
    await page.locator('#inicio').fill('14:00');
    await page.locator('#fim').fill('18:00');
    await page.locator('#local').fill('Rua A, 1');
    await preencherLinha(page, 1, { qtd: 1, talento: a, cache: 200 });
    await preencherLinha(page, 2, { qtd: 2, talento: b, cache: 120 });
    await expect(page.getByText('3 vagas')).toBeVisible();
    await expect(page.getByText(/Custo total: R\$\s?440,00/)).toBeVisible();
    await page.locator('#convidar-rede').check();
    await page.getByRole('button', { name: 'Criar e convidar' }).click();
    await expect(page.getByRole('heading', { name: titulo })).toBeVisible();

    const { data: ev } = await admin().from('eventos').select('id, vagas_totais, valor_cache').eq('titulo', titulo).single();
    expect(ev!.vagas_totais).toBe(3);
    expect(Number(ev!.valor_cache)).toBe(200);
    const { data: vs } = await admin().from('evento_vagas').select('talento, vagas, cache').eq('evento_id', ev!.id);
    expect(vs?.map((v) => [v.talento, v.vagas, Number(v.cache)]).sort()).toEqual([[a, 1, 200], [b, 2, 120]].sort());
    await aceitar(ra.email, (await conviteDe(ev!.id, ra.profissional_id)).id);

    await page.getByRole('button', { name: 'Quem vai' }).first().click();
    await expect(page.getByRole('region', { name: `Vaga de ${a}` }).getByText('1/1 confirmados')).toBeVisible();
    await expect(page.getByRole('region', { name: `Vaga de ${b}` }).getByText('0/2 confirmados')).toBeVisible();
  });

  test('cada vaga tem o seu cachê: o recreador vê o da vaga dele e mudar o cachê pede novo aceite', async () => {
    const [a, b] = [await criarTalento(), await criarTalento()];
    const empresa = await criarEmpresa();
    const ra = await criarRecreador({ talentos: [a] });
    const rb = await criarRecreador({ talentos: [b] });
    const ev = await criarEvento(empresa.id, a, {
      vagas_por_talento: [{ talento: a, vagas: 1, cache: 200 }, { talento: b, vagas: 1, cache: 120 }],
    });
    const c = await comoUsuario(empresa.email);
    await c.rpc('convidar_evento', { p_evento: ev.id });
    const vistoPor = async (email: string) => ((await (await comoUsuario(email)).rpc('meus_convites')).data as { valor_cache: number }[])[0];
    expect(Number((await vistoPor(ra.email)).valor_cache)).toBe(200);
    expect(Number((await vistoPor(rb.email)).valor_cache)).toBe(120);

    await aceitar(rb.email, (await conviteDe(ev.id, rb.profissional_id)).id);
    await aceitar(ra.email, (await conviteDe(ev.id, ra.profissional_id)).id);
    // empresa sobe só o cachê de b: só quem confirmou em b volta a pendente
    const novo = await c.rpc('definir_vagas_evento', { p_evento: ev.id, p_vagas: [{ talento: a, vagas: 1, cache: 200 }, { talento: b, vagas: 1, cache: 150 }] });
    expect(novo.error).toBeNull();
    expect((await conviteDe(ev.id, rb.profissional_id)).status).toBe('pendente');
    expect((await conviteDe(ev.id, ra.profissional_id)).status).toBe('confirmado');
  });

  test('quem serve para duas vagas vê as duas (talento, cachê, restantes) e escolhe com qual aceita', async ({ page }) => {
    const [a, b] = [await criarTalento(), await criarTalento()];
    const empresa = await criarEmpresa();
    const duplo = await criarRecreador({ talentos: [a, b] });
    const ev = await criarEvento(empresa.id, a, {
      vagas_por_talento: [{ talento: a, vagas: 1, cache: 50 }, { talento: b, vagas: 2, cache: 200 }],
    });
    await (await comoUsuario(empresa.email)).rpc('convidar_evento', { p_evento: ev.id });
    const c = await comoUsuario(duplo.email);
    const convite = ((await c.rpc('meus_convites')).data as { opcoes: { talento: string; cache: number; restantes: number }[] }[])[0];
    expect(convite.opcoes.map((o) => [o.talento, Number(o.cache), o.restantes])).toEqual([[a, 50, 1], [b, 200, 2]]);

    // talento que não é dele / não existe no evento é recusado
    const id = (await conviteDe(ev.id, duplo.profissional_id)).id;
    const invalido = await c.rpc('responder_convite', { p_convite: id, p_resposta: 'confirmado', p_talento: 'Inexistente' });
    expect(invalido.error?.message).toContain('VAGA_INVALIDA');

    // pela tela: escolhe a segunda vaga (a padrão seria a primeira)
    await entrarComoRecreador(page, duplo.email);
    await expect(page.getByText('Você serve para mais de uma vaga')).toBeVisible();
    await page.getByRole('radio', { name: new RegExp(b) }).check();
    await page.getByRole('button', { name: `Aceitar como ${b}` }).click();
    await expect.poll(async () => (await conviteDe(ev.id, duplo.profissional_id)).talento).toBe(b);
    expect((await conviteDe(ev.id, duplo.profissional_id)).status).toBe('confirmado');
  });

  test('vaga escolhida já cheia é recusada, mesmo havendo lugar em outra', async () => {
    const [a, b] = [await criarTalento(), await criarTalento()];
    const empresa = await criarEmpresa();
    const soA = await criarRecreador({ talentos: [a] });
    const duplo = await criarRecreador({ talentos: [a, b] });
    const ev = await criarEvento(empresa.id, a, { vagas_por_talento: [{ talento: a, vagas: 1 }, { talento: b, vagas: 1 }] });
    await (await comoUsuario(empresa.email)).rpc('convidar_evento', { p_evento: ev.id });
    expect((await aceitar(soA.email, (await conviteDe(ev.id, soA.profissional_id)).id)).error).toBeNull();
    const r = await (await comoUsuario(duplo.email)).rpc('responder_convite', {
      p_convite: (await conviteDe(ev.id, duplo.profissional_id)).id, p_resposta: 'confirmado', p_talento: a,
    });
    expect(r.error?.message).toContain('VAGAS_ESGOTADAS');
  });
});
