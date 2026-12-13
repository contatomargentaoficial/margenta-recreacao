/** Histórico de recreadores, favoritos, nota privada e convite exclusivo para favoritos. */
import { test, expect } from '@playwright/test';
import { admin, comoUsuario, criarEmpresa, criarEvento, criarRecreador, criarTalento } from '../helpers/banco';
import { entrarComoEmpresa, entrarComoRecreador } from '../helpers/telas';

async function empresaAtiva() {
  const e = await criarEmpresa();
  await admin().from('assinaturas').update({ status: 'ativa' }).eq('empresa_id', e.id);
  return e;
}

/** Recreador confirma um evento da empresa (cenário base do histórico). */
async function trabalhar(empresa: Awaited<ReturnType<typeof criarEmpresa>>, talento: string, opcoes: { rede?: boolean } = {}) {
  const r = await criarRecreador({ talentos: [talento], disponivel_rede: opcoes.rede ?? true, empresa_id: empresa.id });
  const ev = await criarEvento(empresa.id, talento);
  await (await comoUsuario(empresa.email)).rpc('convidar_evento', { p_evento: ev.id });
  const { data: c } = await admin().from('convites_escala').select('id').eq('evento_id', ev.id).eq('profissional_id', r.profissional_id).single();
  const resp = await (await comoUsuario(r.email)).rpc('responder_convite', { p_convite: c!.id, p_resposta: 'confirmado' });
  expect(resp.error).toBeNull();
  return { r, ev };
}

test.describe('Histórico, favoritos e nota privada', () => {
  test('histórico lista quem confirmou; favorito e nota são só da empresa', async () => {
    const talento = await criarTalento();
    const empresa = await empresaAtiva();
    const { r } = await trabalhar(empresa, talento);
    const outra = await empresaAtiva();

    const c = await comoUsuario(empresa.email);
    const hist = await c.rpc('meu_historico_recreadores');
    expect(hist.error).toBeNull();
    expect(hist.data).toHaveLength(1);
    expect(hist.data[0]).toMatchObject({ profissional_id: r.profissional_id, eventos: 1, favorito: false });

    expect((await c.rpc('definir_favorito', { p_prof: r.profissional_id, p_favorito: true })).error).toBeNull();
    expect((await c.rpc('salvar_nota_recreador', { p_prof: r.profissional_id, p_nota: 'pontual' })).error).toBeNull();
    expect((await c.rpc('meu_historico_recreadores')).data[0]).toMatchObject({ favorito: true, nota: 'pontual' });

    // outra empresa não vê nada disso e não consegue favoritar quem nunca trabalhou com ela
    const cOutra = await comoUsuario(outra.email);
    expect((await cOutra.rpc('meu_historico_recreadores')).data).toHaveLength(0);
    expect((await cOutra.rpc('definir_favorito', { p_prof: r.profissional_id, p_favorito: true })).error?.message).toContain('RECREADOR_NAO_ENCONTRADO');

    // o recreador nunca lê a nota: nem pela tabela, nem por funções de empresa
    const cRec = await comoUsuario(r.email);
    const notas = await cRec.from('empresa_recreador_notas').select('*');
    expect(notas.error).toBeNull();
    expect(notas.data).toHaveLength(0);
    expect((await cRec.rpc('meu_historico_recreadores')).error).not.toBeNull();
    expect((await cRec.rpc('salvar_nota_recreador', { p_prof: r.profissional_id, p_nota: 'x' })).error).not.toBeNull();
    const escrita = await cRec.from('empresa_recreador_notas').insert({ empresa_id: empresa.id, profissional_id: r.profissional_id, nota: 'x' });
    expect(escrita.error).not.toBeNull();
    // e a lista "empresas onde trabalhei" não carrega nota nem favorito
    const minhas = await cRec.rpc('empresas_onde_trabalhei');
    expect(minhas.data).toHaveLength(1);
    expect(minhas.data[0]).toMatchObject({ empresa_id: empresa.id, eventos: 1 });
    expect(Object.keys(minhas.data[0])).not.toContain('nota');
    expect(Object.keys(minhas.data[0])).not.toContain('favorito');
  });

  test('convite direto: evento aberto, respeita privacidade de quem saiu e não duplica', async () => {
    const talento = await criarTalento();
    const empresa = await empresaAtiva();
    const { r } = await trabalhar(empresa, talento);
    const ev2 = await criarEvento(empresa.id, talento, { titulo: 'Festa 2' });
    const c = await comoUsuario(empresa.email);

    expect((await c.rpc('convidar_recreador', { p_evento: ev2.id, p_prof: r.profissional_id })).data).toBe('convidado');
    expect((await c.rpc('convidar_recreador', { p_evento: ev2.id, p_prof: r.profissional_id })).data).toBe('ja_convidado');

    // quem saiu da equipe e fechou a rede não pode ser convidado
    const { r: fechado } = await trabalhar(empresa, talento, { rede: false });
    await admin().from('equipe_membros').delete().eq('empresa_id', empresa.id).eq('profissional_id', fechado.profissional_id);
    await admin().from('profissionais').update({ disponivel_rede: false }).eq('id', fechado.profissional_id);
    const bloqueado = await c.rpc('convidar_recreador', { p_evento: ev2.id, p_prof: fechado.profissional_id });
    expect(bloqueado.error?.message).toContain('RECREADOR_INDISPONIVEL');
  });

  test('convite exclusivo: só favoritos primeiro, o resto entra quando a empresa abre', async () => {
    const talento = await criarTalento();
    const empresa = await empresaAtiva();
    const { r: fav } = await trabalhar(empresa, talento);
    const comum = await criarRecreador({ talentos: [talento] });
    const c = await comoUsuario(empresa.email);
    await c.rpc('definir_favorito', { p_prof: fav.profissional_id, p_favorito: true });

    const ev = await criarEvento(empresa.id, talento, { titulo: 'Festa exclusiva' });
    expect((await c.rpc('convidar_evento', { p_evento: ev.id, p_favoritos_horas: 24 })).data).toBe(1);
    const convidados = async () => (await admin().from('convites_escala').select('profissional_id').eq('evento_id', ev.id)).data!.map(x => x.profissional_id);
    expect(await convidados()).toEqual([fav.profissional_id]);

    // quem se cadastra durante a janela também espera
    const tardio = await criarRecreador({ talentos: [talento] });
    expect(await convidados()).not.toContain(tardio.profissional_id);

    expect((await c.rpc('abrir_rede_evento', { p_evento: ev.id })).data).toBeGreaterThanOrEqual(2);
    expect(await convidados()).toEqual(expect.arrayContaining([fav.profissional_id, comum.profissional_id, tardio.profissional_id]));
  });

  test('janela vencida abre sozinha para o resto', async () => {
    const talento = await criarTalento();
    const empresa = await empresaAtiva();
    const { r: fav } = await trabalhar(empresa, talento);
    const comum = await criarRecreador({ talentos: [talento] });
    const c = await comoUsuario(empresa.email);
    await c.rpc('definir_favorito', { p_prof: fav.profissional_id, p_favorito: true });
    const ev = await criarEvento(empresa.id, talento);
    await c.rpc('convidar_evento', { p_evento: ev.id, p_favoritos_horas: 6 });
    await admin().from('eventos').update({ abrir_rede_em: new Date(Date.now() - 60_000).toISOString() }).eq('id', ev.id);
    expect((await admin().rpc('abrir_redes_vencidas')).error).toBeNull();
    const { data } = await admin().from('convites_escala').select('id').eq('evento_id', ev.id).eq('profissional_id', comum.profissional_id);
    expect(data).toHaveLength(1);
  });

  test('telas: empresa favorita e anota; recreador vê a aba Empresas sem a nota', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await empresaAtiva();
    const { r } = await trabalhar(empresa, talento);

    await entrarComoEmpresa(page, empresa.email);
    await page.getByRole('button', { name: /Já trabalharam comigo/ }).click();
    await expect(page.getByTestId('linha-historico')).toContainText(r.nome);
    await page.getByRole('button', { name: `Favoritar ${r.nome}` }).click();
    await expect(page.getByRole('button', { name: `Tirar ${r.nome} dos favoritos` })).toBeVisible();
    await page.getByRole('button', { name: /Nota/ }).click();
    await page.getByLabel('Nota interna (só você vê)').fill('nota secreta da empresa');
    await page.getByRole('button', { name: 'Salvar nota' }).click();
    await expect(page.getByText('Nota salva. Só você vê.')).toBeVisible();

    const pagina = await page.context().newPage();
    await entrarComoRecreador(pagina, r.email);
    await pagina.getByRole('button', { name: 'Empresas', exact: true }).click();
    await expect(pagina.getByTestId('empresa-trabalhei')).toContainText(empresa.empresa_nome);
    await expect(pagina.getByText('nota secreta da empresa')).toHaveCount(0);
  });
});
