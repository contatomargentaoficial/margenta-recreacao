/** CPF do recreador com consentimento (LGPD): quem vê, o que acontece ao recusar e ao retirar o aceite. */
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { SENHA, admin, comoUsuario, criarEmpresa, criarCoordenador, criarRecreador, criarTalento, emailUnico, gerarCPF } from '../helpers/banco';
import { entrarComoEmpresa, entrarComoRecreador } from '../helpers/telas';

const so = (c: string) => c.replace(/\D/g, '');

test.describe('CPF do recreador e consentimento', () => {
  test('cadastro pelo link pede CPF válido e o aceite; sem eles não entra na equipe', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const email = emailUnico('cpf');
    await page.goto(`/login/recreador?empresa=${empresa.id}`);
    await page.locator('#nome').fill('Carol CPF');
    await page.locator('#telefone').fill('(11) 95555-0000');
    await page.locator('#email').fill(email);
    await page.locator('#senha').fill(SENHA);
    await page.getByRole('button', { name: talento, exact: true }).click();
    await page.getByTestId('aceite-termos').check();

    await page.locator('#cpf').fill('111.111.111-11');
    await page.getByRole('button', { name: 'Criar conta grátis' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'CPF inválido' })).toBeVisible();

    const cpf = gerarCPF();
    await page.locator('#cpf').fill(cpf);
    // a caixa do aceite começa desmarcada e é obrigatória
    await expect(page.getByTestId('aceite-dados-equipe')).not.toBeChecked();
    await page.getByRole('button', { name: 'Criar conta grátis' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'autorização dos seus dados' })).toBeVisible();

    await page.getByTestId('aceite-dados-equipe').check();
    await page.getByRole('button', { name: 'Criar conta grátis' }).click();
    await expect(page).toHaveURL(/\/recreador$/);

    const { data: prof } = await admin().from('profissionais').select('id').eq('email', email).single();
    const { data: m } = await admin().from('equipe_membros').select('consentimento_em, consentimento_versao').eq('empresa_id', empresa.id).eq('profissional_id', prof!.id).single();
    expect(m!.consentimento_em).not.toBeNull();
    expect(m!.consentimento_versao).toBeTruthy();
    const { data: c } = await admin().from('profissional_cpf').select('cpf').eq('profissional_id', prof!.id).single();
    expect(c!.cpf).toBe(so(cpf));

    // a empresa vê o CPF dele na equipe
    await entrarComoEmpresa(page, empresa.email);
    await page.getByText('Convidar minha equipe').first().click();
    await expect(page.getByTestId('equipe-cpf').first()).toContainText(cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4'));
  });

  test('conta criada por fora da tela, sem CPF e aceite, não entra na equipe', async () => {
    const empresa = await criarEmpresa();
    const email = emailUnico('semaceite');
    const { error } = await admin().auth.admin.createUser({
      email, password: SENHA, email_confirm: true,
      user_metadata: { tipo: 'recreador', nome: 'Sem Aceite', telefone: '1', especialidades: [], empresa_id: empresa.id },
    });
    expect(error).toBeNull();
    const { data: prof } = await admin().from('profissionais').select('id, empresa_id').eq('email', email).single();
    expect(prof!.empresa_id).toBeNull();
    const { data: m } = await admin().from('equipe_membros').select('profissional_id').eq('empresa_id', empresa.id);
    expect(m).toHaveLength(0);
  });

  test('privacidade: só a empresa dona vê o CPF; coordenador, outra empresa, outro recreador e visitante não', async () => {
    const dona = await criarEmpresa();
    const outra = await criarEmpresa();
    const membro = await criarRecreador({ talentos: [], disponivel_rede: false, empresa_id: dona.id });
    const coordenador = await criarCoordenador(dona.id);
    const colega = await criarRecreador({ talentos: [], disponivel_rede: false, empresa_id: dona.id });

    const cDona = await comoUsuario(dona.email);
    const vistos = await cDona.rpc('equipe_cpfs');
    expect(vistos.error).toBeNull();
    const ids = (vistos.data as { profissional_id: string; cpf: string }[]).map(x => x.profissional_id);
    expect(ids).toEqual(expect.arrayContaining([membro.profissional_id, coordenador.profissional_id]));
    expect((vistos.data as { cpf: string }[]).every(x => /^\d{11}$/.test(x.cpf))).toBe(true);

    // outra empresa: nada
    const cOutra = await comoUsuario(outra.email);
    expect((await cOutra.rpc('equipe_cpfs')).data ?? []).toHaveLength(0);
    // coordenador (é recreador da equipe): a função é só de empresa
    const cMon = await comoUsuario(coordenador.email);
    expect((await cMon.rpc('equipe_cpfs')).error?.message).toContain('SO_PROPRIETARIO');
    // cada recreador vê só o próprio CPF
    const cMembro = await comoUsuario(membro.email);
    const { data: meu } = await admin().from('profissional_cpf').select('cpf').eq('profissional_id', membro.profissional_id).single();
    expect((await cMembro.rpc('meu_cpf')).data).toBe(meu!.cpf);
    const { data: doColega } = await admin().from('profissional_cpf').select('cpf').eq('profissional_id', colega.profissional_id).single();
    expect(doColega!.cpf).not.toBe(meu!.cpf);
    // a tabela não é legível por ninguém logado (empresa, coordenador, recreador) nem por visitante
    for (const c of [cDona, cOutra, cMon, cMembro]) {
      const r = await c.from('profissional_cpf').select('cpf');
      expect(r.error !== null || (r.data ?? []).length === 0).toBe(true);
    }
    const anonimo = createClient(process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321', process.env.SUPABASE_ANON_KEY ?? '');
    const a = await anonimo.from('profissional_cpf').select('cpf');
    expect(a.error !== null || (a.data ?? []).length === 0).toBe(true);
    expect((await anonimo.rpc('equipe_cpfs')).error).not.toBeNull();
    // ninguém grava o CPF direto
    expect((await cMembro.from('profissional_cpf').update({ cpf: '00000000000' }).eq('profissional_id', membro.profissional_id)).error).not.toBeNull();
    // empresa não altera o aceite do recreador
    await cDona.from('equipe_membros').update({ consentimento_em: null }).eq('empresa_id', dona.id);
    const { data: ainda } = await admin().from('equipe_membros').select('consentimento_em').eq('empresa_id', dona.id).eq('profissional_id', membro.profissional_id).single();
    expect(ainda!.consentimento_em).not.toBeNull();
  });

  test('membro sem aceite (antigo) não tem CPF visível para a empresa', async () => {
    const empresa = await criarEmpresa();
    const r = await criarRecreador({ talentos: [] });
    await admin().from('equipe_membros').insert({ empresa_id: empresa.id, profissional_id: r.profissional_id });
    await admin().from('profissional_cpf').insert({ profissional_id: r.profissional_id, cpf: gerarCPF() });
    const c = await comoUsuario(empresa.email);
    expect((await c.rpc('equipe_cpfs')).data ?? []).toHaveLength(0);
  });

  test('CPF de uma empresa não vaza para outra quando o recreador está em duas equipes', async () => {
    const a = await criarEmpresa();
    const b = await criarEmpresa();
    const r = await criarRecreador({ talentos: [], disponivel_rede: false, empresa_id: a.id });
    await admin().from('equipe_membros').insert({ empresa_id: b.id, profissional_id: r.profissional_id }); // entrou em B sem aceitar
    expect(((await (await comoUsuario(a.email)).rpc('equipe_cpfs')).data ?? [])).toHaveLength(1);
    expect(((await (await comoUsuario(b.email)).rpc('equipe_cpfs')).data ?? [])).toHaveLength(0);
  });

  test('conta existente que usa o link pessoal vê o aceite; recusar apaga o cadastro da empresa', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const r = await criarRecreador({ talentos: [talento] });
    const ins = await admin().from('equipe_convites').insert({ empresa_id: empresa.id, nome: 'Recusa', telefone: '(11) 90000-0000' }).select('token').single();
    const token = ins.data!.token as string;

    await page.goto(`/login/recreador?empresa=${empresa.id}&c=${token}`);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.locator('#email').fill(r.email);
    await page.locator('#senha').fill(SENHA);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByTestId('aceite-equipe')).toBeVisible();
    await expect(page.getByTestId('aceite-equipe')).toContainText('CPF só a');
    await page.getByTestId('recusar-aceite').click();
    await expect(page).toHaveURL(/\/recreador$/);

    expect((await admin().from('equipe_convites').select('id').eq('token', token)).data).toHaveLength(0);
    expect((await admin().from('equipe_membros').select('profissional_id').eq('profissional_id', r.profissional_id)).data).toHaveLength(0);
    expect((await admin().from('profissional_cpf').select('cpf').eq('profissional_id', r.profissional_id)).data).toHaveLength(0);
  });

  test('conta existente aceita: entra na equipe e a empresa passa a ver o CPF', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const r = await criarRecreador({ talentos: [talento] });
    await page.goto(`/login/recreador?empresa=${empresa.id}`);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.locator('#email').fill(r.email);
    await page.locator('#senha').fill(SENHA);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.locator('#cpf-aceite').fill('123');
    await page.getByTestId('aceite-dados-equipe').check();
    await page.getByRole('button', { name: 'Autorizar e entrar na equipe' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'CPF inválido' })).toBeVisible();
    await page.locator('#cpf-aceite').fill(gerarCPF());
    await page.getByRole('button', { name: 'Autorizar e entrar na equipe' }).click();
    await expect(page).toHaveURL(/\/recreador$/);
    expect(((await (await comoUsuario(empresa.email)).rpc('equipe_cpfs')).data ?? [])).toHaveLength(1);
  });

  test('visitante recusa pelo link: só apaga cadastro ainda não usado', async () => {
    const empresa = await criarEmpresa();
    const livre = await admin().from('equipe_convites').insert({ empresa_id: empresa.id, nome: 'Livre' }).select('token').single();
    const r = await criarRecreador({ talentos: [] });
    const usado = await admin().from('equipe_convites').insert({ empresa_id: empresa.id, nome: 'Usado', profissional_id: r.profissional_id }).select('token').single();
    const anonimo = createClient(process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321', process.env.SUPABASE_ANON_KEY ?? '');
    expect((await anonimo.rpc('recusar_convite_equipe', { p_token: 'curto' })).data).toBe(false);
    expect((await anonimo.rpc('recusar_convite_equipe', { p_token: usado.data!.token })).data).toBe(false);
    expect((await admin().from('equipe_convites').select('id').eq('token', usado.data!.token)).data).toHaveLength(1);
    expect((await anonimo.rpc('recusar_convite_equipe', { p_token: livre.data!.token })).data).toBe(true);
    expect((await admin().from('equipe_convites').select('id').eq('token', livre.data!.token)).data).toHaveLength(0);
  });

  test('retirar o consentimento no Perfil: sai da equipe, apaga o cadastro da empresa e o CPF', async ({ page }) => {
    const empresa = await criarEmpresa();
    const r = await criarRecreador({ talentos: [], disponivel_rede: false, empresa_id: empresa.id });
    await admin().from('equipe_convites').insert({ empresa_id: empresa.id, nome: r.nome, profissional_id: r.profissional_id });
    page.on('dialog', d => { void d.accept(); });
    await page.goto('/login/recreador');
    await page.locator('#email').fill(r.email);
    await page.locator('#senha').fill(SENHA);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page).toHaveURL(/\/recreador$/);
    await page.getByRole('button', { name: /Perfil/ }).first().click();
    await expect(page.getByTestId('minha-equipe')).toContainText('Você autorizou');
    await page.getByRole('button', { name: 'Retirar consentimento e sair' }).click();
    await expect(page.getByTestId('minha-equipe')).toHaveCount(0);

    expect((await admin().from('equipe_membros').select('profissional_id').eq('profissional_id', r.profissional_id)).data).toHaveLength(0);
    expect((await admin().from('equipe_convites').select('id').eq('profissional_id', r.profissional_id)).data).toHaveLength(0);
    expect((await admin().from('profissional_cpf').select('cpf').eq('profissional_id', r.profissional_id)).data).toHaveLength(0);
  });

  test('o CPF só é apagado quando não resta nenhuma equipe com aceite', async () => {
    const a = await criarEmpresa();
    const b = await criarEmpresa();
    const r = await criarRecreador({ talentos: [], disponivel_rede: false, empresa_id: a.id });
    await admin().from('equipe_membros').insert({ empresa_id: b.id, profissional_id: r.profissional_id, consentimento_em: new Date().toISOString(), consentimento_versao: 't' });
    const c = await comoUsuario(r.email);
    expect((await c.rpc('retirar_consentimento_equipe', { p_empresa: a.id })).error).toBeNull();
    expect((await admin().from('profissional_cpf').select('cpf').eq('profissional_id', r.profissional_id)).data).toHaveLength(1);
    expect((await c.rpc('retirar_consentimento_equipe', { p_empresa: b.id })).error).toBeNull();
    expect((await admin().from('profissional_cpf').select('cpf').eq('profissional_id', r.profissional_id)).data).toHaveLength(0);
  });

  test('membro antigo informa o CPF e autoriza pelo aviso; a empresa passa a ver; sem aceite ou CPF inválido não grava', async ({ page }) => {
    const empresa = await criarEmpresa();
    const r = await criarRecreador({ talentos: [] });
    await admin().from('equipe_membros').insert({ empresa_id: empresa.id, profissional_id: r.profissional_id });

    // pela API: CPF inválido, sem versão e quem não é da equipe são recusados
    const cR = await comoUsuario(r.email);
    expect((await cR.rpc('autorizar_cpf_equipe', { p_empresa: empresa.id, p_cpf: '111.111.111-11', p_versao: 'v' })).error?.message).toContain('CPF_INVALIDO');
    expect((await cR.rpc('autorizar_cpf_equipe', { p_empresa: empresa.id, p_cpf: gerarCPF(), p_versao: '' })).error?.message).toContain('ACEITE_OBRIGATORIO');
    const outra = await criarEmpresa();
    expect((await cR.rpc('autorizar_cpf_equipe', { p_empresa: outra.id, p_cpf: gerarCPF(), p_versao: 'v' })).error?.message).toContain('NAO_E_DA_EQUIPE');

    await entrarComoRecreador(page, r.email);
    const aviso = page.getByTestId('autorizar-cpf');
    await expect(aviso).toBeVisible();
    await page.getByTestId('abrir-autorizar-cpf').click();
    const cpf = gerarCPF();
    await aviso.locator('input[inputmode="numeric"]').fill(cpf);
    await aviso.getByRole('button', { name: 'Autorizar e informar CPF' }).click();
    await expect(aviso.getByRole('alert')).toContainText('autorização');
    await page.getByTestId('aceite-cpf-antigo').check();
    await aviso.getByRole('button', { name: 'Autorizar e informar CPF' }).click();
    await expect(page.getByTestId('autorizar-cpf')).toHaveCount(0);

    const vistos = (await (await comoUsuario(empresa.email)).rpc('equipe_cpfs')).data as { profissional_id: string; cpf: string }[];
    expect(vistos.find(v => v.profissional_id === r.profissional_id)?.cpf).toBe(so(cpf));
  });
});
