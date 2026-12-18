/** A empresa cadastra o integrante da equipe e ele entra pelo link pessoal. */
import { test, expect } from '@playwright/test';
import { SENHA, admin, comoUsuario, criarEmpresa, criarRecreador, criarTalento, emailUnico, gerarCPF } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

test.describe('Equipe cadastrada pela empresa', () => {
  test('empresa cadastra, o integrante cria a conta pelo link pessoal e entra na equipe', async ({ page, browser }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();

    // empresa cadastra
    await entrarComoEmpresa(page, empresa.email);
    await page.getByText('Convidar minha equipe').first().click();
    await page.locator('#eq-nome').fill('Beto Monitor');
    await page.locator('#eq-tel').fill('(11) 97777-1111');
    await page.locator('#eq-funcao').fill('monitor');
    await page.getByTestId('equipe-cadastro').getByRole('button', { name: 'Cadastrar', exact: true }).click();
    await expect(page.getByText('Marque que a pessoa autorizou')).toBeVisible();
    await page.getByTestId('eq-autorizado').check();
    await page.getByTestId('equipe-cadastro').getByRole('button', { name: 'Cadastrar', exact: true }).click();
    await expect(page.getByTestId('eq-linha')).toContainText('Beto Monitor');
    await expect(page.getByTestId('eq-linha')).toContainText('Aguardando criar a conta');

    const { data: c } = await admin().from('equipe_convites').select('token').eq('empresa_id', empresa.id).single();
    const token = c!.token as string;

    // o integrante abre o link pessoal: nome e WhatsApp vêm preenchidos
    const ctx = await browser.newContext();
    const p2 = await ctx.newPage();
    const email = emailUnico('beto');
    await p2.goto(`/login/recreador?empresa=${empresa.id}&c=${token}`);
    await expect(p2.locator('#nome')).toHaveValue('Beto Monitor');
    await expect(p2.locator('#telefone')).toHaveValue('(11) 97777-1111');
    await p2.locator('#email').fill(email);
    await p2.locator('#senha').fill(SENHA);
    await p2.getByRole('button', { name: talento, exact: true }).click();
    await p2.locator('#cpf').fill(gerarCPF());
    await p2.getByTestId('aceite-dados-equipe').check();
    await p2.getByTestId('aceite-termos').check();
    await p2.getByRole('button', { name: 'Criar conta grátis' }).click();
    await expect(p2).toHaveURL(/\/recreador$/);
    await ctx.close();

    const { data: depois } = await admin().from('equipe_convites').select('profissional_id, entrou_em').eq('token', token).single();
    expect(depois!.entrou_em).not.toBeNull();
    const { data: membros } = await admin().from('equipe_membros').select('profissional_id').eq('empresa_id', empresa.id);
    expect(membros).toHaveLength(1);
    expect(membros![0].profissional_id).toBe(depois!.profissional_id);

    // a empresa vê "já entrou"
    await page.reload();
    await page.getByText('Convidar minha equipe').first().click();
    await expect(page.getByTestId('eq-linha')).toContainText('Já entrou na equipe');
  });

  test('o link pessoal é de uso único e os cadastros são privados da empresa', async () => {
    const talento = await criarTalento();
    const dona = await criarEmpresa();
    const outra = await criarEmpresa();
    const ins = await admin().from('equipe_convites').insert({ empresa_id: dona.id, nome: 'Dani' }).select('token').single();
    const token = ins.data!.token as string;

    // outra empresa não lê nem apaga o cadastro
    const cOutra = await comoUsuario(outra.email);
    expect((await cOutra.from('equipe_convites').select('id')).data).toHaveLength(0);

    // a primeira pessoa usa o link; a segunda é recusada
    const r1 = await criarRecreador({ talentos: [talento] });
    const r2 = await criarRecreador({ talentos: [talento] });
    const c1 = await comoUsuario(r1.email);
    expect((await c1.rpc('aceitar_equipe', { p_empresa: dona.id, p_cpf: gerarCPF(), p_versao: 'teste', p_token: token })).error).toBeNull();
    const c2 = await comoUsuario(r2.email);
    const segundo = await c2.rpc('vincular_convite_equipe', { p_token: token });
    expect(segundo.error?.message).toContain('LINK_EQUIPE_USADO');
    // token curto ou errado não acha nada
    expect((await c2.rpc('vincular_convite_equipe', { p_token: 'abc' })).error?.message).toContain('LINK_EQUIPE_INVALIDO');
    // recreador comum não lê a tabela
    expect((await c1.from('equipe_convites').select('id')).data ?? []).toHaveLength(0);
  });
});
