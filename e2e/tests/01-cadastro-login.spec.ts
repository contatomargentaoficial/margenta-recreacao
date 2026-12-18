import { test, expect } from '@playwright/test';
import { SENHA, admin, criarEmpresa, criarEvento, criarRecreador, criarTalento, emailUnico, unico } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

test.describe('Cadastro e login', () => {
  test('empresa se cadastra pela tela e cai no painel em teste grátis', async ({ page }) => {
    const email = emailUnico('nova-empresa');
    const empresa = unico('Festas Alegria');
    await page.goto('/login/empresa?modo=cadastrar');
    await expect(page.getByRole('heading', { name: 'Cadastrar minha empresa' })).toBeVisible();
    await page.locator('#nome').fill('Ana Dona');
    await page.locator('#empresa').fill(empresa);
    await page.locator('#email').fill(email);
    await page.locator('#senha').fill(SENHA);
    await page.locator('#senha2').fill(SENHA);
    await page.getByTestId('aceite-termos').check();
    await page.getByRole('button', { name: 'Criar conta grátis' }).click();

    await expect(page).toHaveURL(/\/proprietario\/crm$/);
    // Primeiro acesso: o popup pede o restante do cadastro; aqui deixamos para depois
    await page.getByTestId('completar-depois').click();
    await page.getByRole('link', { name: 'Eventos' }).click();
    await expect(page).toHaveURL(/\/proprietario$/);
    await expect(page.getByRole('button', { name: 'Novo', exact: true })).toBeVisible();

    // O banco criou o perfil e a assinatura em "teste"
    const { data: perfil } = await admin().from('perfis').select('id, tipo, empresa_nome').eq('empresa_nome', empresa).single();
    expect(perfil?.tipo).toBe('proprietario');
    const { data: plano } = await admin().from('assinaturas').select('status, eventos_criados').eq('empresa_id', perfil!.id).single();
    expect(plano).toMatchObject({ status: 'teste', eventos_criados: 0 });
  });

  test('recreador se cadastra com talento e cai no app', async ({ page }) => {
    const talento = await criarTalento();
    const email = emailUnico('novo-recreador');
    await page.goto('/login/recreador?modo=cadastrar');
    await page.locator('#nome').fill('Beto Recreador');
    await page.locator('#telefone').fill('(11) 97777-0000');
    await page.locator('#email').fill(email);
    await page.locator('#senha').fill(SENHA);
    await page.getByRole('button', { name: talento, exact: true }).click();
    await page.getByTestId('aceite-termos').check();
    await page.getByRole('button', { name: 'Criar conta grátis' }).click();

    await expect(page).toHaveURL(/\/recreador$/);
    await expect(page.getByText('Nenhum evento aberto para os seus talentos agora')).toBeVisible();

    const { data: prof } = await admin().from('profissionais').select('especialidades, disponivel_rede, user_id').eq('email', email).single();
    expect(prof?.especialidades).toContain(talento);
    expect(prof?.disponivel_rede).toBe(true); // sem link de equipe, vem marcado para já ver os eventos
    expect(prof?.user_id).toBeTruthy();
  });

  test('recreador novo vê na hora o evento aberto que já existia', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const ev = await criarEvento(empresa.id, talento, { vagas_totais: 2 });
    const email = emailUnico('novo-ve-evento');
    await page.goto('/login/recreador?modo=cadastrar');
    await page.locator('#nome').fill('Nina Nova');
    await page.locator('#telefone').fill('(11) 97777-0002');
    await page.locator('#email').fill(email);
    await page.locator('#senha').fill(SENHA);
    await page.getByRole('button', { name: talento, exact: true }).click();
    await page.getByTestId('aceite-termos').check();
    await page.getByRole('button', { name: 'Criar conta grátis' }).click();
    await expect(page).toHaveURL(/\/recreador$/);
    await expect(page.getByText(ev.titulo)).toBeVisible();
  });

  test('recreador sem talento escolhido não consegue se cadastrar', async ({ page }) => {
    await page.goto('/login/recreador?modo=cadastrar');
    await page.locator('#nome').fill('Sem Talento');
    await page.locator('#telefone').fill('(11) 97777-0001');
    await page.locator('#email').fill(emailUnico('sem-talento'));
    await page.locator('#senha').fill(SENHA);
    await page.getByTestId('aceite-termos').check();
    await page.getByRole('button', { name: 'Criar conta grátis' }).click();
    await expect(page.getByText('Escolha pelo menos um talento.')).toBeVisible();
    await expect(page).toHaveURL(/\/login\/recreador/);
  });

  test('senha errada mostra mensagem clara', async ({ page }) => {
    await page.goto('/login/empresa');
    await page.locator('#email').fill(emailUnico('ninguem'));
    await page.locator('#senha').fill('senhaerrada');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByText('E-mail ou senha incorretos.')).toBeVisible();
  });

  test('conta de recreador não entra na área da empresa', async ({ page }) => {
    const talento = await criarTalento();
    const r = await criarRecreador({ talentos: [talento] });
    await page.goto('/login/empresa');
    await page.locator('#email').fill(r.email);
    await page.locator('#senha').fill(SENHA);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByText(/Esta conta é de recreador/)).toBeVisible();
    await expect(page).toHaveURL(/\/login\/empresa/);
  });

  test('painéis exigem login', async ({ page }) => {
    await page.goto('/proprietario');
    await expect(page).toHaveURL(/\/login\/empresa/);
    await page.goto('/recreador');
    await expect(page).toHaveURL(/\/login\/recreador/);
  });

  test('empresa logada que abre o app do recreador volta para a tela inicial dela (clientes e festas)', async ({ page }) => {
    const e = await criarEmpresa();
    await entrarComoEmpresa(page, e.email);
    await page.goto('/recreador');
    await expect(page).toHaveURL(/\/proprietario\/crm$/);
  });
});
