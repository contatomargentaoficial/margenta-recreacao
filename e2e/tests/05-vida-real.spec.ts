/** Situações do dia a dia: mudança no evento, cancelamento, tirar da escala, choque de horário. */
import { test, expect } from '@playwright/test';
import {
  admin, comoUsuario, convidar, criarEmpresa, criarEvento, criarRecreador, criarTalento,
  daquiADias, evento, gerarCPF, statusConvite, unico,
} from '../helpers/banco';
import { criarEventoPelaTela, entrarComoEmpresa, entrarComoRecreador } from '../helpers/telas';

async function confirmarPelaApi(email: string, eventoId: string, profissionalId: string) {
  const { data } = await admin().from('convites_escala').select('id').eq('evento_id', eventoId).eq('profissional_id', profissionalId).single();
  const c = await comoUsuario(email);
  return c.rpc('responder_convite', { p_convite: data!.id, p_resposta: 'confirmado' });
}

test.describe('Vida real da escala', () => {
  test('empresa muda o cachê: quem confirmou volta a pendente e vê o aviso', async ({ browser }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const r = await criarRecreador({ talentos: [talento], disponivel_rede: true });
    const ev = await criarEvento(empresa.id, talento, { vagas_totais: 2 });
    await convidar(ev.id, [r.profissional_id]);
    expect((await confirmarPelaApi(r.email, ev.id, r.profissional_id)).error).toBeNull();

    const pE = await (await browser.newContext()).newPage();
    await entrarComoEmpresa(pE, empresa.email);
    await pE.getByRole('button', { name: 'Editar' }).click();
    await pE.getByLabel('Cachê a combinar na linha 1').uncheck();
    await pE.getByLabel('Cachê da linha 1').fill('250');
    pE.once('dialog', (d) => d.accept());
    await pE.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect.poll(() => statusConvite(ev.id, r.profissional_id)).toBe('pendente');
    expect((await evento(ev.id)).vagas_confirmadas).toBe(0);

    const pR = await (await browser.newContext()).newPage();
    await entrarComoRecreador(pR, r.email);
    await expect(pR.getByText(/O cachê da sua vaga mudou/)).toBeVisible();
    await pR.getByRole('button', { name: 'Aceitar' }).click();
    await expect(pR.getByRole('button', { name: 'Agenda (1)' })).toBeVisible();
  });

  test('empresa cancela o evento: recreador vê o aviso e não consegue mais aceitar', async ({ browser }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const r = await criarRecreador({ talentos: [talento], disponivel_rede: true });
    const ev = await criarEvento(empresa.id, talento);
    await convidar(ev.id, [r.profissional_id]);

    const pE = await (await browser.newContext()).newPage();
    await entrarComoEmpresa(pE, empresa.email);
    pE.once('dialog', (d) => d.accept());
    await pE.getByRole('button', { name: 'Cancelar' }).click();
    await expect.poll(async () => (await evento(ev.id)).status).toBe('cancelado');

    const pR = await (await browser.newContext()).newPage();
    await entrarComoRecreador(pR, r.email);
    await expect(pR.getByText('Evento cancelado pela empresa.')).toBeVisible();
    await expect(pR.getByRole('button', { name: 'Aceitar' })).toHaveCount(0);

    const res = await confirmarPelaApi(r.email, ev.id, r.profissional_id);
    expect(res.error?.message).toContain('EVENTO_CANCELADO');
  });

  test('empresa tira o recreador da escala: vaga reabre e ele não volta sozinho', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const r = await criarRecreador({ talentos: [talento], disponivel_rede: true });
    const ev = await criarEvento(empresa.id, talento);
    await convidar(ev.id, [r.profissional_id]);
    expect((await confirmarPelaApi(r.email, ev.id, r.profissional_id)).error).toBeNull();

    await entrarComoEmpresa(page, empresa.email);
    await page.getByRole('button', { name: /Quem vai/ }).click();
    await expect(page.getByText(r.nome)).toBeVisible();
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Tirar da escala' }).click();
    await expect.poll(() => statusConvite(ev.id, r.profissional_id)).toBe('removido');
    expect(await evento(ev.id)).toMatchObject({ vagas_confirmadas: 0, status: 'aberto' });

    const res = await confirmarPelaApi(r.email, ev.id, r.profissional_id);
    expect(res.error?.message).toContain('RESPOSTA_INVALIDA');
  });

  test('recreador não confirma dois eventos no mesmo horário', async ({ page }) => {
    const talento = await criarTalento();
    const e1 = await criarEmpresa();
    const e2 = await criarEmpresa();
    const r = await criarRecreador({ talentos: [talento], disponivel_rede: true });
    const dia = daquiADias(12);
    const a = await criarEvento(e1.id, talento, { data_evento: dia, hora_inicio: '14:00', hora_fim: '18:00', titulo: unico('Festa A') });
    const b = await criarEvento(e2.id, talento, { data_evento: dia, hora_inicio: '16:00', hora_fim: '20:00', titulo: unico('Festa B') });
    await convidar(a.id, [r.profissional_id]);
    await convidar(b.id, [r.profissional_id]);
    expect((await confirmarPelaApi(r.email, a.id, r.profissional_id)).error).toBeNull();

    await entrarComoRecreador(page, r.email);
    await expect(page.getByRole('heading', { name: b.titulo })).toBeVisible();
    await page.getByRole('button', { name: 'Aceitar' }).click();
    await expect(page.getByText('Você já confirmou outro evento nesse horário.')).toBeVisible();
    expect(await statusConvite(b.id, r.profissional_id)).toBe('pendente');
  });

  test('escala: WhatsApp e PIX só aparecem para a empresa depois que o recreador confirma', async () => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const r = await criarRecreador({ talentos: [talento], disponivel_rede: true });
    await admin().from('profissionais').update({ pix_chave: 'pix-do-recreador' }).eq('id', r.profissional_id);
    const ev = await criarEvento(empresa.id, talento);
    await convidar(ev.id, [r.profissional_id]);

    const cE = await comoUsuario(empresa.email);
    const antes = await cE.rpc('escala_do_evento', { p_evento: ev.id });
    expect(antes.error).toBeNull();
    expect(antes.data[0]).toMatchObject({ telefone: null, pix_chave: null });

    expect((await confirmarPelaApi(r.email, ev.id, r.profissional_id)).error).toBeNull();
    const depois = await cE.rpc('escala_do_evento', { p_evento: ev.id });
    expect(depois.data[0].telefone).toBeTruthy();
    expect(depois.data[0].pix_chave).toBe('pix-do-recreador');

    // Outra empresa não lê a escala de quem não é dela
    const outra = await criarEmpresa();
    const cO = await comoUsuario(outra.email);
    const alheia = await cO.rpc('escala_do_evento', { p_evento: ev.id });
    expect(alheia.error?.message).toContain('EVENTO_NAO_ENCONTRADO');
  });

  test('recreador com convites pausados não recebe convite novo', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const r = await criarRecreador({ talentos: [talento], disponivel_rede: true });
    await admin().from('profissionais').update({ status: 'indisponivel' }).eq('id', r.profissional_id);

    await entrarComoEmpresa(page, empresa.email);
    await criarEventoPelaTela(page, { titulo: unico('Festa Pausa'), talento, data: daquiADias(18) });
    await expect(page.getByText(/ainda não há recreadores com esses talentos/)).toBeVisible();
  });

  test('banco recusa evento novo com data que já passou', async () => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const c = await comoUsuario(empresa.email);
    const r = await c.from('eventos').insert({
      titulo: 'Ontem', cliente: 'X', data_evento: daquiADias(-1), hora_inicio: '10:00', hora_fim: '12:00',
      localizacao: 'Rua X', valor_cache: 100, perfil_exigido: talento, talentos_exigidos: [talento], vagas_totais: 1,
    });
    expect(r.error?.message).toContain('DATA_PASSADA');
  });

  test('recreador que já tem conta entra na equipe de outra empresa pelo link', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const r = await criarRecreador({ talentos: [talento] });

    // O app pede CPF e o aceite dos dados antes de entrar na equipe
    await page.goto(`/login/recreador?empresa=${empresa.id}`);
    // Tela abre em "cadastrar" por causa do link; quem já tem conta troca para entrar
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Entrar como recreador' })).toBeVisible();
    await page.locator('#email').fill(r.email);
    await page.locator('#senha').fill('Teste@12345');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByTestId('aceite-equipe')).toBeVisible();
    await page.locator('#cpf-aceite').fill(gerarCPF());
    await page.getByTestId('aceite-dados-equipe').check();
    await page.getByRole('button', { name: 'Autorizar e entrar na equipe' }).click();
    await expect(page).toHaveURL(/\/recreador$/);
    await expect(page.getByText(`Agora você faz parte da equipe ${empresa.empresa_nome}`).first()).toBeVisible();

    const { data } = await admin().from('equipe_membros').select('profissional_id').eq('empresa_id', empresa.id);
    expect(data?.map((m) => m.profissional_id)).toContain(r.profissional_id);
  });
});
