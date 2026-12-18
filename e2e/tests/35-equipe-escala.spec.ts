/** Escalar da equipe com aceite, rede só quando a empresa mandar, vaga cheia expira os outros convites. */
import { test, expect } from '@playwright/test';
import { admin, comoUsuario, criarEmpresa, criarEvento, criarCoordenador, criarRecreador, criarTalento, daquiADias, unico } from '../helpers/banco';
import { criarEventoPelaTela, entrarComoEmpresa } from '../helpers/telas';

const convite = async (eventoId: string, profId: string) =>
  (await admin().from('convites_escala').select('id, status, talento, aviso').eq('evento_id', eventoId).eq('profissional_id', profId).maybeSingle()).data;

test.describe('Equipe e escala', () => {
  test('criar a festa não convida a rede; a empresa convida quando quiser', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const rede = await criarRecreador({ talentos: [talento], disponivel_rede: true });
    const titulo = unico('Festa sem disparo');

    await entrarComoEmpresa(page, empresa.email);
    await criarEventoPelaTela(page, { titulo, talento, data: daquiADias(12), vagas: 2, convidarRede: false });
    await expect(page.getByRole('heading', { name: titulo })).toBeVisible();
    const { data: ev } = await admin().from('eventos').select('id, rede_disparada').eq('titulo', titulo).single();
    expect(ev!.rede_disparada).toBe(false);
    expect(await convite(ev!.id, rede.profissional_id)).toBeNull();

    await page.getByRole('button', { name: /Quem vai/ }).first().click();
    await page.getByTestId('convidar-rede').click();
    await expect(page.getByTestId('convidar-rede')).toHaveCount(0);
    expect((await convite(ev!.id, rede.profissional_id))?.status).toBe('pendente');
  });

  test('empresa escala da equipe mesmo sem o talento; fica aguardando aceite até a pessoa aceitar', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const membro = await criarRecreador({ talentos: [], disponivel_rede: false, empresa_id: empresa.id });
    const ev = await criarEvento(empresa.id, talento, { data_evento: daquiADias(9), vagas_por_talento: [{ talento, vagas: 1, cache: 100 }], rede_disparada: false });

    await entrarComoEmpresa(page, empresa.email);
    await page.getByRole('button', { name: /Quem vai/ }).first().click();
    await page.getByRole('button', { name: `Escalar ${membro.nome}` }).click();
    await expect(page.getByText('Aguardando aceite').first()).toBeVisible();
    expect(await convite(ev.id, membro.profissional_id)).toMatchObject({ status: 'pendente', talento });
    const { data: hist } = await admin().from('escala_historico').select('por_nome, acao').eq('evento_id', ev.id).single();
    expect(hist).toMatchObject({ acao: 'escalou', por_nome: empresa.empresa_nome });

    // a pessoa vê o convite e aceita; o talento da vaga fica no convite
    const db = await comoUsuario(membro.email);
    const meus = (await db.rpc('meus_convites')).data as { evento_id: string; status: string }[];
    expect(meus.find(c => c.evento_id === ev.id)?.status).toBe('pendente');
    const c = await convite(ev.id, membro.profissional_id);
    expect((await db.rpc('responder_convite', { p_convite: c!.id, p_resposta: 'confirmado' })).error).toBeNull();
    expect(await convite(ev.id, membro.profissional_id)).toMatchObject({ status: 'confirmado', talento });
  });

  test('vaga cheia: os outros convites expiram, somem da escala e voltam se a vaga reabrir', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const a = await criarRecreador({ talentos: [talento], disponivel_rede: false, empresa_id: empresa.id });
    const b = await criarRecreador({ talentos: [talento], disponivel_rede: false, empresa_id: empresa.id });
    const ev = await criarEvento(empresa.id, talento, { data_evento: daquiADias(11), vagas_por_talento: [{ talento, vagas: 1, cache: 100 }], rede_disparada: false });
    const dbEmpresa = await comoUsuario(empresa.email);
    expect((await dbEmpresa.rpc('empresa_escalar', { p_evento: ev.id, p_prof: a.profissional_id })).data).toBe('convidado');
    expect((await dbEmpresa.rpc('empresa_escalar', { p_evento: ev.id, p_prof: b.profissional_id })).data).toBe('convidado');

    const dbA = await comoUsuario(a.email);
    const dbB = await comoUsuario(b.email);
    expect((await dbA.rpc('responder_convite', { p_convite: (await convite(ev.id, a.profissional_id))!.id, p_resposta: 'confirmado' })).error).toBeNull();
    expect((await convite(ev.id, b.profissional_id))?.status).toBe('expirado');
    expect((await dbB.rpc('responder_convite', { p_convite: (await convite(ev.id, b.profissional_id))!.id, p_resposta: 'confirmado' })).error?.message).toContain('VAGAS_ESGOTADAS');
    // com a vaga cheia nem dá para colocar mais ninguém
    const c = await criarRecreador({ talentos: [talento], disponivel_rede: false, empresa_id: empresa.id });
    expect((await dbEmpresa.rpc('empresa_escalar', { p_evento: ev.id, p_prof: c.profissional_id })).error?.message).toContain('VAGAS_ESGOTADAS');

    // a escala da empresa mostra só quem aceitou
    await entrarComoEmpresa(page, empresa.email);
    await page.getByRole('button', { name: /Quem vai/ }).first().click();
    await expect(page.getByText(a.nome).first()).toBeVisible();
    await expect(page.getByText(b.nome)).toHaveCount(1);   // só na lista "Escalar da sua equipe", não como convidado
    await expect(page.getByText('Vaga já preenchida')).toHaveCount(0);

    // quem aceitou desiste: a vaga reabre e o convite de b volta
    expect((await dbA.rpc('responder_convite', { p_convite: (await convite(ev.id, a.profissional_id))!.id, p_resposta: 'desistiu' })).error).toBeNull();
    expect((await convite(ev.id, b.profissional_id))?.status).toBe('pendente');
  });

  test('só a empresa dona escala/consulta; coordenador se escala já confirmado, só com a marca', async () => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const outra = await criarEmpresa();
    const membro = await criarRecreador({ talentos: [talento], disponivel_rede: false, empresa_id: empresa.id });
    const coordenador = await criarRecreador({ talentos: [], disponivel_rede: false, empresa_id: empresa.id });
    const ev = await criarEvento(empresa.id, talento, { data_evento: daquiADias(13), vagas_por_talento: [{ talento, vagas: 2, cache: 90 }], rede_disparada: false });

    const dbOutra = await comoUsuario(outra.email);
    expect((await dbOutra.rpc('empresa_escalar', { p_evento: ev.id, p_prof: membro.profissional_id })).error?.message).toContain('EVENTO_NAO_ENCONTRADO');
    expect((await dbOutra.rpc('empresa_candidatos', { p_evento: ev.id })).error?.message).toContain('EVENTO_NAO_ENCONTRADO');
    const dbRec = await comoUsuario(membro.email);
    expect((await dbRec.rpc('empresa_escalar', { p_evento: ev.id, p_prof: membro.profissional_id })).error?.message).toContain('SO_PROPRIETARIO');
    // os atalhos internos não são chamáveis de fora
    const dono = await comoUsuario(empresa.email);
    expect((await dono.rpc('escalar_na_vaga', { p_emp: empresa.id, p_evento: ev.id, p_prof: membro.profissional_id, p_talento: null, p_por: empresa.id, p_por_nome: 'x' })).error).not.toBeNull();
    expect((await dono.rpc('candidatos_da_empresa', { p_emp: empresa.id, p_evento: ev.id, p_incluir_rede: true })).error).not.toBeNull();

    // sem a marca de coordenador, nada de auto escala
    const dbM = await comoUsuario(coordenador.email);
    expect((await dbM.rpc('coordenador_auto_escalar', { p_evento: ev.id, p_talento: talento })).error?.message).toContain('SO_COORDENADOR');
    await admin().from('equipe_membros').update({ coordenador: true }).eq('empresa_id', empresa.id).eq('profissional_id', coordenador.profissional_id);
    expect((await dbM.rpc('coordenador_auto_escalar', { p_evento: ev.id, p_talento: 'inexistente' })).error?.message).toContain('VAGA_INVALIDA');
    expect((await dbM.rpc('coordenador_auto_escalar', { p_evento: ev.id, p_talento: talento })).data).toBe('confirmado');
    expect((await dbM.rpc('coordenador_auto_escalar', { p_evento: ev.id, p_talento: talento })).data).toBe('ja_na_escala');
    expect(await convite(ev.id, coordenador.profissional_id)).toMatchObject({ status: 'confirmado', talento });
    const { data: h } = await admin().from('escala_historico').select('acao, por_nome').eq('evento_id', ev.id).eq('profissional_id', coordenador.profissional_id).single();
    expect(h).toMatchObject({ acao: 'auto_escalou', por_nome: coordenador.nome });
    // o cachê dele é o da vaga, nas contas a pagar da empresa
    const { data: pagar } = await dono.rpc('equipe_a_pagar');
    expect((pagar as { evento_id: string; profissional_id: string; valor: number }[]).find(l => l.evento_id === ev.id && l.profissional_id === coordenador.profissional_id)).toBeDefined();
  });
});
