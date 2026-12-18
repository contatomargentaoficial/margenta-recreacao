import { test, expect, type Browser } from '@playwright/test';
import { criarEmpresa, daquiADias, unico, admin } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

const PORTA = Number(process.env.E2E_PORTA ?? 3000);

/** Cliente final: outro navegador, sem login, que só abre o link. */
async function visitante(browser: Browser) {
  const origin = `http://localhost:${PORTA}`;
  const ctx = await browser.newContext({
    locale: 'pt-BR',
    storageState: { cookies: [], origins: [{ origin, localStorage: [{ name: 'margenta-aviso-armazenamento', value: '1' }] }] },
  });
  return { ctx, page: await ctx.newPage() };
}

async function festa(empId: string, extra: Record<string, unknown> = {}) {
  const nome = unico('Carla');
  const { data: cli } = await admin().from('crm_clientes').insert({ empresa_id: empId, nome, telefone: '11955554444' }).select('id').single();
  const { data: neg } = await admin().from('crm_negocios').insert({
    empresa_id: empId, cliente_id: cli!.id, titulo: 'Festa da Lia', valor: 800, sinal_valor: 200, sinal_pago: true, status: 'fechado',
    data_evento: daquiADias(10), segmento: 'Aniversário', ...extra,
  }).select('id').single();
  return { cliente: cli!.id as string, negocio: neg!.id as string, nome };
}

test.describe('Formulários por link', () => {
  test('cliente completa os dados depois do sinal: preenche o vazio e não sobrescreve o que a empresa já tinha', async ({ page, browser, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const emp = await criarEmpresa();
    const f = await festa(emp.id, { tema: 'Frozen' });
    await admin().from('crm_filhos').insert({ empresa_id: emp.id, cliente_id: f.cliente, nome: 'Lia', nascimento: '2020-05-01' });

    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm?aba=funil');
    await page.getByTestId('formularios-abrir').click();
    const modal = page.getByTestId('form-formularios');
    await expect(modal.getByTestId('form-pos_sinal-selo')).toContainText('sem link');
    await modal.getByTestId('form-pos_sinal-copiar').click();
    await expect(page.getByText('Link copiado')).toBeVisible();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link).toMatch(/\/f\/[a-f0-9]{64}$/);
    await expect(modal.getByTestId('form-pos_sinal-selo')).toContainText('aguardando');

    const { ctx, page: cliente } = await visitante(browser);
    await cliente.goto(link);
    const pag = cliente.getByTestId('pagina-formulario');
    await expect(pag).toContainText(emp.empresa_nome);
    await expect(pag).toContainText('Festa da Lia');
    await expect(pag).not.toContainText('11955554444');
    await expect(cliente.getByTestId('formulario-lgpd')).toContainText('O que pedimos e para quê');
    await cliente.getByLabel('Rua').fill('Rua das Flores');
    await cliente.getByLabel('Número').fill('120');
    await cliente.getByLabel('Bairro').fill('Centro');
    await cliente.getByLabel('Cidade').fill('Jundiaí');
    await cliente.getByLabel('UF').selectOption('SP');
    await cliente.getByLabel('Começa às').fill('14:00');
    await cliente.getByLabel('Termina às').fill('18:00');
    await cliente.getByLabel('Tema').fill('Patrulha Canina');
    await cliente.getByLabel('Quem é o homenageado?').fill('Lia');
    await cliente.getByLabel('Quantas crianças?').fill('25');
    await cliente.getByLabel('Faixa etária').selectOption('3 a 5 anos');
    await cliente.getByLabel('O que é mais importante para você nesta festa?').fill('Crianças entretidas');
    await cliente.locator('#k-nome-0').fill('Lia');
    await cliente.locator('#k-nasc-0').fill('2020-05-01');
    await cliente.locator('#k-gosta-0').fill('Elsa e Olaf');
    await cliente.getByTestId('filho-adicionar').click();
    await cliente.locator('#k-nome-1').fill('Theo');
    await cliente.locator('#k-nasc-1').fill('2023-01-02');
    // CPF só aparece depois do consentimento
    await expect(cliente.locator('#f-cpf')).toHaveCount(0);
    await cliente.getByTestId('formulario-enviar').click();
    await expect(cliente.getByTestId('formulario-enviado')).toBeVisible();

    // O vazio foi preenchido; o tema que a empresa já tinha continua e a diferença ficou para decidir
    const { data: neg } = await admin().from('crm_negocios').select('local, tema, horario, horario_fim, criancas, homenageado').eq('id', f.negocio).single();
    expect(neg).toMatchObject({ local: 'Rua das Flores, 120, Centro, Jundiaí/SP', tema: 'Frozen', criancas: 25, homenageado: 'Lia' });
    const { data: cli } = await admin().from('crm_clientes').select('faixa_etaria, dor_desejo, cpf').eq('id', f.cliente).single();
    expect(cli).toMatchObject({ faixa_etaria: '3 a 5 anos', dor_desejo: 'Crianças entretidas', cpf: null });
    const { data: kids } = await admin().from('crm_filhos').select('nome, gosta').eq('cliente_id', f.cliente).order('nome');
    expect(kids).toEqual([{ nome: 'Lia', gosta: 'Elsa e Olaf' }, { nome: 'Theo', gosta: null }]);
    const { data: form } = await admin().from('crm_formularios').select('conflitos').eq('negocio_id', f.negocio).eq('tipo', 'pos_sinal').single();
    expect(form!.conflitos).toEqual({ tema: 'Patrulha Canina' });

    // Segunda tentativa: o formulário do cliente aceita uma única resposta
    await cliente.reload();
    await expect(cliente.getByTestId('formulario-enviado')).toContainText('já foi respondido');

    // A empresa vê "respondido" e decide o conflito
    await page.reload();
    await expect(page.getByTestId('cartao')).toContainText('revisar respostas do formulário');
    await page.getByTestId('formularios-abrir').click();
    await expect(page.getByTestId('form-pos_sinal-selo')).toContainText('respondido');
    await expect(page.getByTestId('conflito')).toContainText('Frozen');
    await expect(page.getByTestId('conflito')).toContainText('Patrulha Canina');
    await page.getByTestId('conflito-usar').click();
    await expect(page.getByText('Usei a resposta do cliente.')).toBeVisible();
    await expect.poll(async () => (await admin().from('crm_negocios').select('tema').eq('id', f.negocio).single()).data?.tema).toBe('Patrulha Canina');
    await ctx.close();
  });

  test('festa de casamento: sem filhos nem "criança", e já vem preenchida com o que a empresa cadastrou', async ({ browser }) => {
    const emp = await criarEmpresa();
    const f = await festa(emp.id, { segmento: 'Casamento', local: 'Salão Aurora, Jundiaí/SP', horario: '19:00', tema: 'Rústico', criancas: 80 });
    const { data: fo } = await admin().from('crm_formularios').insert({ empresa_id: emp.id, negocio_id: f.negocio, tipo: 'pos_sinal' }).select('token').single();

    const { ctx, page: cliente } = await visitante(browser);
    await cliente.goto(`http://localhost:${PORTA}/f/${fo!.token}`);
    const pag = cliente.getByTestId('pagina-formulario');
    await expect(cliente.getByTestId('formulario-preenchido')).toBeVisible();
    await expect(cliente.getByLabel('Endereço da festa')).toHaveValue('Salão Aurora, Jundiaí/SP');
    await expect(cliente.getByLabel('Começa às')).toHaveValue('19:00');
    await expect(cliente.getByLabel('Tema')).toHaveValue('Rústico');
    await expect(cliente.getByLabel('Quantas pessoas, aproximadamente?')).toHaveValue('80');
    await expect(cliente.getByLabel('Quem são os noivos?')).toBeVisible();
    await expect(cliente.getByTestId('secao-filhos')).toHaveCount(0);
    await expect(pag).not.toContainText(/crian|filho/i);
    // CPF e nascimento nunca voltam para o visitante
    await expect(pag).not.toContainText('Faixa etária (cliente)');

    // só o que o cliente mudou é enviado: o endereço igual não gera conflito, o horário novo sim
    await cliente.getByLabel('Termina às').fill('02:00');
    await cliente.getByLabel('Começa às').fill('20:00');
    await cliente.getByLabel('Quem são os noivos?').fill('Ana e Beto');
    await cliente.getByTestId('formulario-enviar').click();
    await expect(cliente.getByTestId('formulario-enviado')).toBeVisible();
    const { data: neg } = await admin().from('crm_negocios').select('local, horario, horario_fim, homenageado').eq('id', f.negocio).single();
    expect(neg).toMatchObject({ local: 'Salão Aurora, Jundiaí/SP', horario: '19:00:00', horario_fim: '02:00:00', homenageado: 'Ana e Beto' });
    const { data: form } = await admin().from('crm_formularios').select('conflitos').eq('negocio_id', f.negocio).eq('tipo', 'pos_sinal').single();
    expect(form!.conflitos).toEqual({ horario: '20:00' });
    await ctx.close();
  });

  test('aniversário adulto: escolher "Adultos" esconde a seção de filhos; endereço sem cadastro usa os campos separados', async ({ browser }) => {
    const emp = await criarEmpresa();
    const f = await festa(emp.id);
    const { data: fo } = await admin().from('crm_formularios').insert({ empresa_id: emp.id, negocio_id: f.negocio, tipo: 'pos_sinal' }).select('token').single();
    const { ctx, page: cliente } = await visitante(browser);
    await cliente.goto(`http://localhost:${PORTA}/f/${fo!.token}`);
    await expect(cliente.getByTestId('secao-filhos')).toBeVisible();
    await expect(cliente.getByLabel('Quantas crianças?')).toBeVisible();
    await expect(cliente.getByLabel('Rua')).toBeVisible();
    await cliente.getByLabel('Faixa etária da festa').selectOption('Adultos');
    await expect(cliente.getByTestId('secao-filhos')).toHaveCount(0);
    await expect(cliente.getByLabel('Quantas pessoas, aproximadamente?')).toBeVisible();
    await ctx.close();
  });

  test('CPF só entra com consentimento e CPF válido', async ({ page, browser, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const emp = await criarEmpresa();
    const f = await festa(emp.id);
    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm?aba=funil');
    await page.getByTestId('formularios-abrir').click();
    await page.getByTestId('form-pos_sinal-copiar').click();
    await expect(page.getByText('Link copiado')).toBeVisible();
    const link = await page.evaluate(() => navigator.clipboard.readText());

    const { ctx, page: cliente } = await visitante(browser);
    await cliente.goto(link);
    await cliente.getByLabel('Tema').fill('Sereia');
    await cliente.getByTestId('cpf-consentimento').check();
    await cliente.locator('#f-cpf').fill('11111111111');
    await cliente.getByTestId('formulario-enviar').click();
    await expect(cliente.getByTestId('formulario-erro')).toContainText('CPF inválido');
    await cliente.locator('#f-cpf').fill('52998224725');
    await cliente.getByTestId('formulario-enviar').click();
    await expect(cliente.getByTestId('formulario-enviado')).toBeVisible();
    const { data: cli } = await admin().from('crm_clientes').select('cpf, cpf_consentimento_em').eq('id', f.cliente).single();
    expect(cli!.cpf).toBe('52998224725');
    expect(cli!.cpf_consentimento_em).not.toBeNull();
    // o CPF digitado não fica na cópia das respostas
    const { data: form } = await admin().from('crm_formularios').select('respostas').eq('negocio_id', f.negocio).eq('tipo', 'pos_sinal').single();
    expect(JSON.stringify(form!.respostas)).not.toContain('52998224725');
    await ctx.close();
  });

  test('pós-festa só abre no dia da festa, grava nota e feedback; link desligado fica indisponível', async ({ page, browser, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const emp = await criarEmpresa();
    const f = await festa(emp.id);
    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm?aba=funil');
    await page.getByTestId('formularios-abrir').click();
    await page.getByTestId('form-pos_festa-copiar').click();
    await expect(page.getByText('Link copiado')).toBeVisible();
    const link = await page.evaluate(() => navigator.clipboard.readText());

    const { ctx, page: cliente } = await visitante(browser);
    await cliente.goto(link);
    await expect(cliente.getByTestId('formulario-cedo')).toBeVisible();

    await admin().from('crm_negocios').update({ data_evento: daquiADias(-1), status: 'realizado' }).eq('id', f.negocio);
    await cliente.reload();
    await cliente.getByTestId('nota-4').click();
    await cliente.getByLabel('O que você mais gostou?').fill('A pintura de rosto');
    await cliente.getByLabel('O que podemos melhorar?').fill('Mais tempo');
    await expect(cliente.getByTestId('formulario-lgpd')).toContainText('contato no futuro');
    await cliente.getByTestId('formulario-enviar').click();
    await expect(cliente.getByTestId('formulario-enviado')).toBeVisible();
    const { data: neg } = await admin().from('crm_negocios').select('nota_festa, feedback_contratante').eq('id', f.negocio).single();
    expect(neg!.nota_festa).toBe(4);
    expect(neg!.feedback_contratante).toContain('A pintura de rosto');
    expect(neg!.feedback_contratante).toContain('Mais tempo');

    // Link desligado: ninguém abre
    await page.reload();
    await page.getByTestId('formularios-abrir').click();
    await page.getByTestId('form-monitor-copiar').click();
    await expect(page.getByText('Link copiado')).toBeVisible();
    const linkMonitor = await page.evaluate(() => navigator.clipboard.readText());
    await page.getByTestId('form-monitor-desligar').click();
    await expect(page.getByText('Link desligado')).toBeVisible();
    await cliente.goto(linkMonitor);
    await expect(cliente.getByTestId('formulario-indisponivel')).toBeVisible();
    await ctx.close();
  });

  test('monitor: várias respostas somam no feedback da equipe e o funil lembra a pesquisa pós-festa', async ({ page, browser, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const emp = await criarEmpresa();
    const f = await festa(emp.id, { data_evento: daquiADias(-1), status: 'realizado' });
    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm?aba=funil');

    // Lembrete 1 dia depois da festa
    await page.getByTestId('sino').click();
    await expect(page.getByTestId('lembrete').filter({ hasText: 'pesquisa pós-festa' })).toBeVisible();
    await page.keyboard.press('Escape');

    await page.getByTestId('formularios-abrir').click();
    await page.getByTestId('form-monitor-copiar').click();
    await expect(page.getByText('Link copiado')).toBeVisible();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    const { ctx, page: monitor } = await visitante(browser);
    for (const [nome, texto] of [['Ana', 'Crianças animadas'], ['Beto', 'Som falhou']]) {
      await monitor.goto(link);
      await monitor.getByLabel('Seu nome').fill(nome);
      await monitor.getByLabel('Como foi a festa?').fill(texto);
      await monitor.getByTestId('formulario-enviar').click();
      await expect(monitor.getByTestId('formulario-enviado')).toBeVisible();
    }
    const { data: neg } = await admin().from('crm_negocios').select('feedback_equipe').eq('id', f.negocio).single();
    expect(neg!.feedback_equipe).toContain('Ana:');
    expect(neg!.feedback_equipe).toContain('Beto:');
    await ctx.close();
  });

  test('link inválido ou curto mostra formulário indisponível', async ({ browser }) => {
    const emp = await criarEmpresa();
    const f = await festa(emp.id);
    await admin().from('crm_formularios').insert({ empresa_id: emp.id, negocio_id: f.negocio, tipo: 'pos_sinal' });
    const { ctx, page } = await visitante(browser);
    await page.goto('/f/' + 'a'.repeat(64));
    await expect(page.getByTestId('formulario-indisponivel')).toBeVisible();
    await page.goto('/f/curto');
    await expect(page.getByTestId('formulario-indisponivel')).toBeVisible();
    await ctx.close();
  });
});
