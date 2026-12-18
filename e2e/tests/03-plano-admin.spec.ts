import { test, expect } from '@playwright/test';
import {
  assinatura, comoUsuario, criarAdmin, criarEmpresa, criarEvento, criarTalento, daquiADias, unico, admin,
} from '../helpers/banco';
import { criarEventoPelaTela, entrarComoEmpresa } from '../helpers/telas';

/** Evento mínimo para tentar criar direto pela API, como a empresa logada. */
const novoEvento = (talento: string) => ({
  titulo: unico('Tentativa'),
  cliente: 'X',
  data_evento: daquiADias(40),
  hora_inicio: '10:00',
  hora_fim: '12:00',
  localizacao: 'Rua X',
  valor_cache: 100,
  perfil_exigido: talento,
  talentos_exigidos: [talento],
  vagas_totais: 1,
});

test.describe('Teste grátis (1 evento)', () => {
  test('empresa nova cria 1 evento; no segundo, a tela pede para assinar', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    await entrarComoEmpresa(page, empresa.email);

    await criarEventoPelaTela(page, { titulo: unico('Primeiro'), talento, data: daquiADias(15) });
    await expect.poll(async () => (await assinatura(empresa.id)).eventos_criados).toBe(1);

    await page.getByRole('button', { name: 'Novo', exact: true }).click();
    // Plano grátis: primeiro o popup de venda da mensalidade; "Assinar agora" leva ao pagamento
    await expect(page.getByTestId('venda-plano')).toContainText('Seu evento grátis já foi usado');
    await page.getByTestId('venda-assinar').click();
    await expect(page.getByRole('heading', { name: 'Pagar o plano Margenta' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Novo Evento' })).toHaveCount(0);
  });

  test('banco bloqueia o 2º evento mesmo chamando a API direto, e apagar não "reseta" o teste', async () => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const c = await comoUsuario(empresa.email);

    const primeiro = await c.from('eventos').insert(novoEvento(talento)).select('id').single();
    expect(primeiro.error).toBeNull();

    const segundo = await c.from('eventos').insert(novoEvento(talento));
    expect(segundo.error?.message).toContain('PLANO_LIMITE_TESTE');

    // A empresa não pode apagar evento (só cancelar); mesmo apagado pelo suporte, o teste não reseta
    const apagar = await c.from('eventos').delete().eq('id', primeiro.data!.id).select();
    expect(apagar.error !== null || (apagar.data ?? []).length === 0).toBe(true);
    await admin().from('eventos').delete().eq('id', primeiro.data!.id);
    const depoisDeApagar = await c.from('eventos').insert(novoEvento(talento));
    expect(depoisDeApagar.error?.message).toContain('PLANO_LIMITE_TESTE');
  });

  test('empresa não consegue se liberar sozinha', async () => {
    const empresa = await criarEmpresa();
    const c = await comoUsuario(empresa.email);

    const liberar = await c.rpc('admin_liberar', { p_empresa: empresa.id, p_meses: 12 });
    expect(liberar.error?.message).toContain('Acesso restrito');

    const update = await c.from('assinaturas').update({ status: 'ativa' }).eq('empresa_id', empresa.id).select();
    expect(update.data ?? []).toHaveLength(0);
    expect((await assinatura(empresa.id)).status).toBe('teste');

    const virarAdmin = await c.from('admins').insert({ user_id: empresa.id });
    expect(virarAdmin.error).not.toBeNull();
  });
});

test.describe('Painel /admin (liberação da mensalidade)', () => {
  test('quem não é admin vê acesso restrito', async ({ page }) => {
    const empresa = await criarEmpresa();
    await entrarComoEmpresa(page, empresa.email);
    await page.goto('/admin');
    await expect(page.getByText('Esta área é restrita à equipe Margenta.')).toBeVisible();
    await expect(page.getByRole('button', { name: /Liberar/ })).toHaveCount(0);
  });

  test('empresa avisa "Já paguei", admin libera 1 mês e a empresa volta a criar eventos', async ({ browser }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const adm = await criarAdmin();
    await criarEvento(empresa.id, talento); // gasta o evento grátis

    // Empresa avisa que pagou
    const ctxE = await browser.newContext();
    const pE = await ctxE.newPage();
    await entrarComoEmpresa(pE, empresa.email);
    await pE.getByRole('button', { name: 'Novo', exact: true }).click();
    await pE.getByTestId('venda-assinar').click(); // popup de venda do plano grátis, depois o pagamento
    await pE.getByRole('button', { name: 'Já paguei' }).click();
    await expect.poll(async () => (await assinatura(empresa.id)).pagamento_informado_em).not.toBeNull();

    // Admin confere e libera
    const ctxA = await browser.newContext();
    const pA = await ctxA.newPage();
    await entrarComoEmpresa(pA, adm.email);
    await pA.goto('/admin');
    await expect(pA.getByRole('heading', { name: 'Margenta · Assinaturas' })).toBeVisible();
    const linha = pA.locator('div.rounded-xl').filter({ hasText: empresa.empresa_nome }).filter({ has: pA.getByRole('button', { name: /Liberar 1 mês/ }) });
    await expect(linha.getByText(/Avisou que pagou/)).toBeVisible();
    await linha.getByRole('button', { name: /Liberar 1 mês/ }).click();
    await expect(linha.getByText('Ativa', { exact: true })).toBeVisible();
    await expect(linha.getByText(/Pago até/)).toBeVisible();

    const a = await assinatura(empresa.id);
    expect(a.status).toBe('ativa');
    expect(a.pagamento_informado_em).toBeNull();
    const vence = new Date(`${daquiADias(0)}T12:00:00Z`);
    vence.setUTCMonth(vence.getUTCMonth() + 1);
    expect(a.proximo_vencimento).toBe(vence.toISOString().slice(0, 10));
    const { data: pags } = await admin().from('pagamentos').select('valor, meses, periodo_fim').eq('empresa_id', empresa.id);
    expect(pags).toHaveLength(1);
    expect(pags![0]).toMatchObject({ meses: 1, periodo_fim: a.proximo_vencimento });
    expect(Number(pags![0].valor)).toBe(150);

    // Empresa liberada cria o 2º evento pela tela
    await pE.reload();
    const titulo = unico('Pos Pagamento');
    await criarEventoPelaTela(pE, { titulo, talento, data: daquiADias(25) });
    await expect(pE.getByRole('heading', { name: titulo })).toBeVisible();

    await ctxE.close();
    await ctxA.close();
  });

  test('admin bloqueia e a empresa fica impedida de criar eventos', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const adm = await criarAdmin();
    // Começa como assinante ativa
    const cAdm = await comoUsuario(adm.email);
    expect((await cAdm.rpc('admin_liberar', { p_empresa: empresa.id, p_meses: 1 })).error).toBeNull();

    await entrarComoEmpresa(page, adm.email);
    await page.goto('/admin');
    const linha = page.locator('div.rounded-xl').filter({ hasText: empresa.empresa_nome }).filter({ has: page.getByRole('button', { name: /Bloquear/ }) });
    page.once('dialog', (d) => d.accept());
    await linha.getByRole('button', { name: /Bloquear/ }).click();
    await expect(linha.getByText('Atrasada', { exact: true })).toBeVisible();

    const c = await comoUsuario(empresa.email);
    const tentativa = await c.from('eventos').insert(novoEvento(talento));
    expect(tentativa.error?.message).toContain('PLANO_ATRASADO');
    expect((await admin().from('eventos').select('id').eq('proprietario_id', empresa.id)).data).toHaveLength(0);
  });
});
