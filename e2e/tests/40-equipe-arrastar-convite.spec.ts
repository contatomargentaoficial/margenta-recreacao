/** Equipe restrita: abrir o perfil, arrastar o nome até a festa (ou "Chamar") para convidar; vale para a empresa e para o coordenador. */
import { test, expect } from '@playwright/test';
import { admin, criarCoordenador, criarEmpresa, criarEvento, criarRecreador, criarTalento, daquiADias } from '../helpers/banco';
import { entrarComoEmpresa, entrarComoRecreador } from '../helpers/telas';

test.describe('Equipe: perfil e convite por arraste', () => {
  test('empresa vê o perfil, arrasta e usa o botão Chamar; sem duplicar convite', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const a = await criarRecreador({ talentos: [talento], empresa_id: empresa.id });
    const b = await criarRecreador({ talentos: [talento], empresa_id: empresa.id });
    const plano = await admin().from('assinaturas').upsert({ empresa_id: empresa.id, status: 'ativa', proximo_vencimento: daquiADias(30) }, { onConflict: 'empresa_id' });
    if (plano.error) throw plano.error;
    const festa = await criarEvento(empresa.id, talento, { data_evento: daquiADias(6), vagas_por_talento: [{ talento, vagas: 3, cache: 100 }], rede_disparada: false });
    // histórico: a participou de uma festa passada
    const passada = await criarEvento(empresa.id, talento, { data_evento: daquiADias(2), vagas_por_talento: [{ talento, vagas: 1, cache: 100 }], rede_disparada: false });
    // o banco recusa criar festa no passado: move a data depois
    const mv = await admin().from('eventos').update({ data_evento: daquiADias(-3) }).eq('id', passada.id);
    if (mv.error) throw mv.error;
    const ci = await admin().from('convites_escala').insert({ evento_id: passada.id, profissional_id: a.profissional_id, talento, status: 'confirmado' });
    if (ci.error) throw ci.error;

    await entrarComoEmpresa(page, empresa.email);
    await page.goto('/proprietario/crm?aba=escalas');
    const linha = page.getByTestId('equipe-lista-membro').filter({ hasText: a.nome });
    await linha.getByTestId('equipe-perfil-abrir').click();
    const perfil = page.getByTestId('perfil-equipe');
    await expect(perfil.getByTestId('perfil-festas')).toContainText('(1)');
    await expect(perfil).not.toContainText('R$');
    await page.getByRole('button', { name: 'Fechar' }).click();

    // arrastar até a festa
    await linha.dragTo(page.getByTestId('acomp-festa').filter({ hasText: festa.titulo }).first());
    const conv = async (prof: string) => (await admin().from('convites_escala').select('status').eq('evento_id', festa.id).eq('profissional_id', prof)).data ?? [];
    await expect.poll(async () => (await conv(a.profissional_id)).map(c => c.status)).toEqual(['pendente']);
    // soltar de novo não duplica
    await linha.dragTo(page.getByTestId('acomp-festa').filter({ hasText: festa.titulo }).first());
    await page.waitForTimeout(500);
    expect((await conv(a.profissional_id)).length).toBe(1);

    // alternativa sem mouse: botão Chamar
    await page.getByTestId('equipe-lista-membro').filter({ hasText: b.nome }).getByTestId('equipe-chamar').click();
    await page.getByTestId('chamar-festa').filter({ hasText: festa.titulo }).click();
    await expect.poll(async () => (await conv(b.profissional_id)).map(c => c.status)).toEqual(['pendente']);
  });

  test('coordenador vê a equipe sem CPF, abre o perfil e convida com Chamar e por arraste', async ({ browser }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const coord = await criarCoordenador(empresa.id);
    const a = await criarRecreador({ talentos: [talento], empresa_id: empresa.id });
    const b = await criarRecreador({ talentos: [talento], empresa_id: empresa.id });
    const festa = await criarEvento(empresa.id, talento, { data_evento: daquiADias(8), vagas_por_talento: [{ talento, vagas: 3, cache: 100 }], rede_disparada: false });

    const ctx = await browser.newContext();
    const pm = await ctx.newPage();
    await entrarComoRecreador(pm, coord.email);
    await pm.getByTestId('abrir-coordenador').click();
    await expect(pm).toHaveURL(/\/coordenador$/);
    const lista = pm.getByTestId('equipe-lista');
    await expect(lista).toContainText(a.nome);
    await expect(lista).not.toContainText('CPF');
    await lista.getByTestId('equipe-lista-membro').filter({ hasText: a.nome }).getByTestId('equipe-perfil-abrir').click();
    await expect(pm.getByTestId('perfil-equipe')).toBeVisible();
    await expect(pm.getByTestId('perfil-cpf')).toHaveCount(0);
    await pm.getByRole('button', { name: 'Fechar' }).click();

    await lista.getByTestId('equipe-lista-membro').filter({ hasText: a.nome }).dragTo(pm.getByTestId('coordenador-festa').first());
    const conv = async (prof: string) => (await admin().from('convites_escala').select('status').eq('evento_id', festa.id).eq('profissional_id', prof)).data ?? [];
    await expect.poll(async () => (await conv(a.profissional_id)).map(c => c.status)).toEqual(['pendente']);
    await lista.getByTestId('equipe-lista-membro').filter({ hasText: b.nome }).getByTestId('equipe-chamar').click();
    await pm.getByTestId('chamar-festa').first().click();
    await expect.poll(async () => (await conv(b.profissional_id)).map(c => c.status)).toEqual(['pendente']);
    // registro de quem escalou
    const h = await admin().from('escala_historico').select('por_nome').eq('evento_id', festa.id).eq('profissional_id', a.profissional_id);
    expect(h.data?.length).toBe(1);
    await ctx.close();
  });
});
