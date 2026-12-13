import { test, expect } from '@playwright/test';
import { SENHA, admin, comoUsuario, criarEmpresa, criarRecreador, criarTalento, emailUnico } from '../helpers/banco';

test.describe('Link de convite da equipe e privacidade', () => {
  test('recreador entra pelo link da empresa, fica privado e ligado a ela', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const email = emailUnico('equipe');

    await page.goto(`/login/recreador?empresa=${empresa.id}`);
    await expect(page.getByText(/Você foi convidado pela empresa/)).toContainText(empresa.empresa_nome);
    await expect(page.getByRole('radio', { name: /Só a empresa que me convidou/ })).toBeChecked();

    await page.locator('#nome').fill('Carla Equipe');
    await page.locator('#telefone').fill('(11) 96666-0000');
    await page.locator('#email').fill(email);
    await page.locator('#senha').fill(SENHA);
    await page.getByRole('button', { name: talento, exact: true }).click();
    await page.getByTestId('aceite-termos').check();
    await page.getByRole('button', { name: 'Criar conta grátis' }).click();
    await expect(page).toHaveURL(/\/recreador$/);

    const { data: prof } = await admin().from('profissionais').select('empresa_id, disponivel_rede').eq('email', email).single();
    expect(prof).toMatchObject({ empresa_id: empresa.id, disponivel_rede: false });
    const { data: membro } = await admin().from('equipe_membros').select('empresa_id').eq('empresa_id', empresa.id);
    expect(membro).toHaveLength(1);
  });

  test('recreador privado não aparece para outra empresa; telefone e PIX não ficam expostos', async () => {
    const talento = await criarTalento();
    const dona = await criarEmpresa();
    const concorrente = await criarEmpresa();
    const privado = await criarRecreador({ talentos: [talento], disponivel_rede: false, empresa_id: dona.id });
    const aberto = await criarRecreador({ talentos: [talento], disponivel_rede: true });

    // A empresa dona enxerga o recreador privado dela
    const cDona = await comoUsuario(dona.email);
    const vistosDona = await cDona.from('profissionais').select('id').contains('especialidades', [talento]);
    expect(vistosDona.error).toBeNull();
    expect(vistosDona.data!.map((p) => p.id)).toEqual(expect.arrayContaining([privado.profissional_id, aberto.profissional_id]));

    // A concorrente só vê quem está aberto na rede
    const cConc = await comoUsuario(concorrente.email);
    const vistosConc = await cConc.from('profissionais').select('id').contains('especialidades', [talento]);
    expect(vistosConc.error).toBeNull();
    const ids = vistosConc.data!.map((p) => p.id);
    expect(ids).toContain(aberto.profissional_id);
    expect(ids).not.toContain(privado.profissional_id);

    // Contato e PIX não podem ser lidos direto da tabela por outra empresa
    const contato = await cConc.from('profissionais').select('telefone, pix_chave, email').eq('id', aberto.profissional_id);
    expect(contato.error, 'telefone/PIX/e-mail não deveriam ser legíveis por outra empresa').not.toBeNull();
  });

  test('visitante sem login não lê dados de recreadores nem eventos', async () => {
    // Existem recreadores e eventos no banco...
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    await criarRecreador({ talentos: [talento], disponivel_rede: true });
    const { criarEvento } = await import('../helpers/banco');
    await criarEvento(empresa.id, talento);
    expect((await admin().from('profissionais').select('id').limit(1)).data).toHaveLength(1);
    // ...mas o visitante sem login não vê nenhum
    const { createClient } = await import('@supabase/supabase-js');
    const anon = createClient(process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321', process.env.SUPABASE_ANON_KEY ?? '');
    const prof = await anon.from('profissionais').select('id, telefone').limit(5);
    expect(prof.data ?? []).toHaveLength(0);
    const ev = await anon.from('eventos').select('id').limit(5);
    expect(ev.data ?? []).toHaveLength(0);
  });
});
