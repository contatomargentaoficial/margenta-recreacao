import { test, expect } from '@playwright/test';
import { SENHA, admin, comoUsuario, criarEmpresa, criarRecreador, criarTalento, emailUnico, gerarCPF } from '../helpers/banco';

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
    await page.locator('#cpf').fill(gerarCPF());
    await page.getByTestId('aceite-dados-equipe').check();
    await page.getByTestId('aceite-termos').check();
    await page.getByRole('button', { name: 'Criar conta grátis' }).click();
    await expect(page).toHaveURL(/\/recreador$/);

    const { data: prof } = await admin().from('profissionais').select('empresa_id, disponivel_rede').eq('email', email).single();
    expect(prof).toMatchObject({ empresa_id: empresa.id, disponivel_rede: false });
    const { data: membro } = await admin().from('equipe_membros').select('empresa_id').eq('empresa_id', empresa.id);
    expect(membro).toHaveLength(1);
  });

  test('a rede aberta não é listável por empresas; telefone e PIX não ficam expostos', async () => {
    const talento = await criarTalento();
    const dona = await criarEmpresa();
    const concorrente = await criarEmpresa();
    const privado = await criarRecreador({ talentos: [talento], disponivel_rede: false, empresa_id: dona.id });
    const aberto = await criarRecreador({ talentos: [talento], disponivel_rede: true });

    // A empresa dona enxerga a equipe dela (o privado já está na equipe dela)
    const cDona = await comoUsuario(dona.email);
    const vistosDona = await cDona.from('profissionais').select('id').contains('especialidades', [talento]);
    expect(vistosDona.error).toBeNull();
    const idsDona = vistosDona.data!.map((p) => p.id);
    expect(idsDona).toContain(privado.profissional_id);
    expect(idsDona).not.toContain(aberto.profissional_id); // rede aberta não é listável

    // A concorrente não lista ninguém, nem quem está aberto na rede (só equipe e convidados)
    const cConc = await comoUsuario(concorrente.email);
    const vistosConc = await cConc.from('profissionais').select('id').contains('especialidades', [talento]);
    expect(vistosConc.error).toBeNull();
    const ids = vistosConc.data!.map((p) => p.id);
    expect(ids).not.toContain(aberto.profissional_id);
    expect(ids).not.toContain(privado.profissional_id);

    // Contato e PIX não podem ser lidos direto da tabela por outra empresa
    const contato = await cConc.from('profissionais').select('telefone, pix_chave, email').eq('id', aberto.profissional_id);
    expect(contato.error, 'telefone/PIX/e-mail não deveriam ser legíveis por outra empresa').not.toBeNull();
  });

  test('convite por talento ainda alcança a rede aberta e o convidado passa a ser visível só para quem convidou', async () => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const outra = await criarEmpresa();
    const aberto = await criarRecreador({ talentos: [talento], disponivel_rede: true });
    const { criarEvento } = await import('../helpers/banco');
    const ev = await criarEvento(empresa.id, talento);

    const c = await comoUsuario(empresa.email);
    expect((await c.from('profissionais').select('id').eq('id', aberto.profissional_id)).data).toHaveLength(0);

    const r = await c.rpc('convidar_evento', { p_evento: ev.id });
    expect(r.error).toBeNull();
    expect(r.data).toBe(1);

    // Quem convidou passa a ver o convidado; outra empresa continua sem ver
    expect((await c.from('profissionais').select('id').eq('id', aberto.profissional_id)).data).toHaveLength(1);
    const cOutra = await comoUsuario(outra.email);
    expect((await cOutra.from('profissionais').select('id').eq('id', aberto.profissional_id)).data).toHaveLength(0);
    // E o perfil por função segue funcionando para a empresa que convidou
    expect((await c.rpc('perfil_recreador', { p_prof: aberto.profissional_id })).error).toBeNull();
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
