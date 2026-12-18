import { test, expect } from '@playwright/test';
import { comoUsuario, criarEmpresa, criarEvento, criarRecreador, criarTalento, criarAdmin, daquiADias, unico, admin } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

test.describe('CRM da empresa', () => {
  test('cadastra cliente, fecha evento com sinal, vê lembrete e copia o orçamento', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const emp = await criarEmpresa();
    await entrarComoEmpresa(page, emp.email);
    await page.getByRole('link', { name: /Clientes/ }).click();
    await expect(page).toHaveURL(/\/proprietario\/crm$/);
    await page.getByRole('button', { name: 'Clientes', exact: true }).click();

    const nome = unico('Maria');
    await page.getByRole('button', { name: 'Novo cliente' }).click();
    await page.locator('#cli-nome').fill(nome);
    await page.locator('#cli-tel').fill('(11) 98888-7777');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByText(nome)).toBeVisible();

    await page.getByRole('button', { name: new RegExp(`^${nome}`) }).click();
    await page.getByRole('button', { name: /Novo evento \/ orçamento/ }).click();
    await page.locator('#neg-titulo').fill('Aniversário 5 anos');
    await page.locator('#neg-status').selectOption('fechado');
    await page.locator('#neg-data').fill(daquiADias(10));
    await page.locator('#neg-valor').fill('1500');
    await page.locator('#neg-sinal').fill('500');
    await page.locator('#neg-desc').fill('3 horas de recreação');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByTestId('negocio')).toContainText('pendente');

    await page.getByRole('button', { name: 'Copiar texto do orçamento Aniversário 5 anos' }).click();
    const txt = await page.evaluate(() => navigator.clipboard.readText());
    expect(txt).toContain('Aniversário 5 anos');
    expect(txt).toContain('3 horas de recreação');

    await page.getByTestId('sino').click();
    await expect(page.getByTestId('lembrete')).toContainText('Cobrar o sinal');
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Agenda' }).click();
    await expect(page.getByTestId(`dia-${daquiADias(10)}`)).toContainText(nome);
  });

  test('importa planilha CSV e ignora telefone repetido', async ({ page }) => {
    const emp = await criarEmpresa();
    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm');
    await page.getByRole('button', { name: 'Clientes', exact: true }).click();
    await page.getByRole('button', { name: 'Importar planilha' }).click();
    const csv = 'Nome;Telefone;Origem;Observações\nAna;11999990001;Instagram;gosta de balão\nBia;11999990002;indicação;\nAna de novo;11999990001;;\n';
    await page.getByTestId('csv-arquivo').setInputFiles({ name: 'clientes.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await expect(page.getByText(/2 cliente\(s\) para importar/)).toBeVisible();
    await page.getByRole('button', { name: 'Importar clientes' }).click();
    await expect(page.getByTestId('cliente')).toHaveCount(2);
    const { data } = await admin().from('crm_clientes').select('nome, origem').eq('empresa_id', emp.id).order('nome');
    expect(data).toEqual([{ nome: 'Ana', origem: 'instagram' }, { nome: 'Bia', origem: 'indicacao' }]);
  });

  test('privacidade: outra empresa, recreador e admin não leem nem escrevem nos clientes', async () => {
    const dona = await criarEmpresa();
    const outra = await criarEmpresa();
    const adm = await criarAdmin();
    const rec = await criarRecreador({ talentos: [await criarTalento()] });
    const { data: cli, error } = await admin().from('crm_clientes').insert({ empresa_id: dona.id, nome: 'Secreta', telefone: '11911112222' }).select('id').single();
    expect(error).toBeNull();
    await admin().from('crm_negocios').insert({ empresa_id: dona.id, cliente_id: cli!.id, titulo: 'Festa', valor: 100 });

    for (const email of [outra.email, adm.email, rec.email]) {
      const c = await comoUsuario(email);
      expect((await c.from('crm_clientes').select('id')).data).toEqual([]);
      expect((await c.from('crm_negocios').select('id')).data).toEqual([]);
    }
    // outra empresa não escreve em nome da dona nem aponta negócio para cliente alheio
    const o = await comoUsuario(outra.email);
    expect((await o.from('crm_clientes').insert({ empresa_id: dona.id, nome: 'X' })).error).not.toBeNull();
    expect((await o.from('crm_negocios').insert({ empresa_id: outra.id, cliente_id: cli!.id, titulo: 'X', valor: 1 })).error).not.toBeNull();
    // recreador não cria clientes
    const r = await comoUsuario(rec.email);
    expect((await r.from('crm_clientes').insert({ empresa_id: rec.user_id, nome: 'X' })).error).not.toBeNull();
    // anônimo não vê nada
    const { createClient } = await import('@supabase/supabase-js');
    const anon = createClient(process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321', process.env.SUPABASE_ANON_KEY ?? '');
    expect((await anon.from('crm_clientes').select('id')).data ?? []).toEqual([]);
  });
  test('funil: do primeiro contato à festa fechada, agenda, painel e perdido', async ({ page }) => {
    const emp = await criarEmpresa();
    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm?aba=funil');
    const festa = unico('Festa');
    const cliente = unico('Cliente');
    const data = daquiADias(10);
    const talento = await criarTalento();

    // novo negócio já com cliente novo e origem
    await page.getByRole('button', { name: 'Novo negócio' }).click();
    await page.locator('#neg-novo-nome').fill(cliente);
    await page.locator('#neg-novo-tel').fill('(11) 97777-6666');
    await page.locator('#neg-novo-origem').selectOption('instagram');
    await page.locator('#neg-titulo').fill(festa);
    await page.locator('#neg-valor').fill('1500');
    await page.locator('#neg-sinal').fill('500');
    await page.locator('#neg-passo').fill('ligar para confirmar');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByTestId('coluna-contato').getByTestId('cartao')).toContainText(festa);

    // orçamento enviado: total da coluna
    await page.getByRole('combobox', { name: `Etapa de ${festa}` }).selectOption('orcamento');
    await expect(page.getByTestId('coluna-orcamento').getByTestId('cartao')).toContainText(festa);
    await expect(page.getByTestId('total-orcamento')).toContainText('1.500,00');

    // fechar sem data pede a data; precisa de freelancers: abre a escala no painel
    await page.getByRole('combobox', { name: `Etapa de ${festa}` }).selectOption('fechado');
    await page.locator('#neg-data').fill(data);
    await page.locator('#neg-horario').fill('15:00');
    await page.locator('#neg-horario-fim').fill('18:00');
    await page.locator('#neg-local').fill('Salão do prédio');
    await page.locator('#neg-precisa-sim').click();
    await page.locator('#neg-fl-talento-0').selectOption(talento);
    await page.locator('#neg-fl-qtd-0').fill('2');
    await page.locator('#neg-fl-cache-0').fill('180');
    await page.getByRole('button', { name: 'Salvar' }).click();
    const cartao = page.getByTestId('coluna-fechado').getByTestId('cartao');
    await expect(cartao).toContainText(festa);
    await expect(cartao).toContainText('sinal pendente');
    await expect(cartao).toContainText('faltam 2 freelancer');
    await expect(cartao).toContainText('0/2 freelancers confirmados');
    await expect(cartao).toContainText('15:00');
    const { data: ev } = await admin().from('eventos').select('id, titulo, vagas_totais, hora_fim, localizacao').eq('proprietario_id', emp.id);
    expect(ev).toHaveLength(1);
    expect(ev![0]).toMatchObject({ titulo: festa, vagas_totais: 2, hora_fim: '18:00:00', localizacao: 'Salão do prédio' });
    // sem negócio duplicado: o evento aberto pelo CRM não gera outro
    expect((await admin().from('crm_negocios').select('id').eq('empresa_id', emp.id)).data).toHaveLength(1);

    // a escala aparece no painel de eventos
    await page.goto('/proprietario');
    await expect(page.getByText(festa).first()).toBeVisible();
    await page.goto('/proprietario/crm');

    // aparece na agenda
    await page.getByRole('button', { name: 'Agenda' }).click();
    await expect(page.getByTestId(`dia-${data}`)).toContainText(cliente);
    // clicar no evento da agenda leva ao cartão da festa no funil
    await page.getByTestId(`dia-${data}`).getByTestId('agenda-evento').first().click();
    await expect(page.getByRole('button', { name: 'Funil' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-negocio]').first()).toBeVisible();
    await page.getByRole('button', { name: 'Agenda' }).click();

    // painel: a receber e origem
    await page.getByRole('button', { name: 'Financeiro', exact: true }).click();
    await page.getByTestId('fin-painel').click();
    await expect(page.getByTestId('painel-receber')).toContainText('1.500,00');
    await expect(page.getByTestId('origem-instagram')).toContainText('1 festa');

    // perdido sai das colunas
    await page.getByRole('button', { name: 'Funil' }).click();
    await page.getByRole('combobox', { name: `Etapa de ${festa}` }).selectOption('perdido');
    await expect(page.getByTestId('funil').getByTestId('cartao')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Ver perdidos \(1\)/ })).toBeVisible();

    const { data: linhas } = await admin().from('crm_negocios').select('status, horario, local, proximo_passo').eq('empresa_id', emp.id);
    expect(linhas).toEqual([{ status: 'perdido', horario: '15:00:00', local: 'Salão do prédio', proximo_passo: 'ligar para confirmar' }]);
  });

  test('lembretes do funil: follow-up vencido e saldo a receber', async ({ page }) => {
    const emp = await criarEmpresa();
    const { data: cli } = await admin().from('crm_clientes').insert({ empresa_id: emp.id, nome: 'Rita' }).select('id').single();
    const { error } = await admin().from('crm_negocios').insert([
      { empresa_id: emp.id, cliente_id: cli!.id, titulo: 'Orçamento Rita', valor: 800, sinal_valor: 0, sinal_pago: false, status: 'orcamento', data_evento: null, proximo_passo: 'ligar para a Rita', proximo_passo_em: daquiADias(0) },
      { empresa_id: emp.id, cliente_id: cli!.id, titulo: 'Festa passada', valor: 1000, sinal_valor: 300, sinal_pago: true, status: 'realizado', data_evento: daquiADias(-5), proximo_passo: null, proximo_passo_em: null },
    ]);
    expect(error).toBeNull();
    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm');
    await page.getByTestId('sino').click();
    await expect(page.getByTestId('lembrete').filter({ hasText: 'ligar para a Rita' })).toBeVisible();
    await expect(page.getByTestId('lembrete').filter({ hasText: 'Receber' })).toContainText('700,00');
  });

  test('evento criado no painel aparece sozinho no CRM e muda junto', async ({ page }) => {
    const emp = await criarEmpresa();
    const talento = await criarTalento();
    const ev = await criarEvento(emp.id, talento, { vagas_totais: 3, data_evento: daquiADias(12), hora_inicio: '09:00', hora_fim: '12:00' });
    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm?aba=funil');
    const cartao = page.getByTestId('coluna-fechado').getByTestId('cartao').filter({ hasText: ev.titulo });
    await expect(cartao).toBeVisible();
    await expect(cartao).toContainText('Cliente Teste');
    await expect(cartao).toContainText('0/3 freelancers confirmados');
    await expect(cartao).toContainText('falta o valor');

    // mudança no painel chega ao CRM; mudança no CRM chega ao evento
    await admin().from('eventos').update({ localizacao: 'Clube Novo', hora_inicio: '10:00' }).eq('id', ev.id);
    const { data: n1 } = await admin().from('crm_negocios').select('local, horario').eq('evento_id', ev.id).single();
    expect(n1).toEqual({ local: 'Clube Novo', horario: '10:00:00' });
    const c = await comoUsuario(emp.email);
    const { error } = await c.from('crm_negocios').update({ local: 'Buffet Alegria' }).eq('evento_id', ev.id);
    expect(error).toBeNull();
    expect((await admin().from('eventos').select('localizacao').eq('id', ev.id).single()).data).toEqual({ localizacao: 'Buffet Alegria' });

    // cancelar o evento no painel manda a festa para "perdido"
    await admin().from('eventos').update({ status: 'cancelado' }).eq('id', ev.id);
    expect((await admin().from('crm_negocios').select('status, motivo_perda').eq('evento_id', ev.id).single()).data)
      .toEqual({ status: 'perdido', motivo_perda: 'Evento cancelado na escala' });
  });

  test('abrir escala: só da própria empresa, uma vez só e com dados completos', async () => {
    const a = await criarEmpresa();
    const b = await criarEmpresa();
    const talento = await criarTalento();
    const { data: cli } = await admin().from('crm_clientes').insert({ empresa_id: a.id, nome: 'Cli' }).select('id').single();
    const base = { empresa_id: a.id, cliente_id: cli!.id, valor: 500, status: 'fechado', data_evento: daquiADias(8), horario: '10:00', horario_fim: '12:00', local: 'Casa', precisa_freelancer: true, freelancers: [{ talento, vagas: 1, cache: 100 }] };
    const { data: ok } = await admin().from('crm_negocios').insert({ ...base, titulo: 'Completa' }).select('id').single();
    const { data: faltando } = await admin().from('crm_negocios').insert({ ...base, titulo: 'Sem horário', horario: null }).select('id').single();

    const outra = await comoUsuario(b.email);
    expect((await outra.rpc('crm_abrir_escala', { p_negocio: ok!.id })).error?.message).toContain('CRM_NEGOCIO_NAO_ENCONTRADO');

    const dona = await comoUsuario(a.email);
    expect((await dona.rpc('crm_abrir_escala', { p_negocio: faltando!.id })).error?.message).toContain('CRM_ESCALA_DADOS_FALTANDO');
    const r = await dona.rpc('crm_abrir_escala', { p_negocio: ok!.id });
    expect(r.error).toBeNull();
    expect((await dona.rpc('crm_abrir_escala', { p_negocio: ok!.id })).error?.message).toContain('CRM_ESCALA_JA_ABERTA');
    // o teste grátis permite 1 evento: a segunda escala é barrada pelo limite do plano
    const { data: seg } = await admin().from('crm_negocios').insert({ ...base, titulo: 'Segunda' }).select('id').single();
    expect((await dona.rpc('crm_abrir_escala', { p_negocio: seg!.id })).error?.message).toContain('PLANO_LIMITE_TESTE');
    expect((await admin().from('eventos').select('id').eq('proprietario_id', a.id)).data).toHaveLength(1);
  });

  test('mensalidade atrasada: CRM fica só leitura e volta ao pagar', async ({ page }) => {
    const emp = await criarEmpresa();
    const { data: cli } = await admin().from('crm_clientes').insert({ empresa_id: emp.id, nome: 'Cliente Guardado', telefone: '11933334444' }).select('id').single();
    const bloq = await admin().from('assinaturas').update({ status: 'atrasada', atrasada_desde: daquiADias(-2) }).eq('empresa_id', emp.id).select();
    expect(bloq.error).toBeNull();
    expect(bloq.data).toHaveLength(1);

    // banco: lê, mas não cria, edita nem apaga
    const c = await comoUsuario(emp.email);
    expect((await c.from('crm_clientes').select('nome')).data).toEqual([{ nome: 'Cliente Guardado' }]);
    expect((await c.from('crm_clientes').insert({ empresa_id: emp.id, nome: 'Nova' })).error?.message).toContain('CRM_PLANO_ATRASADO');
    expect((await c.from('crm_clientes').update({ nome: 'Mudou' }).eq('id', cli!.id)).error?.message).toContain('CRM_PLANO_ATRASADO');
    expect((await c.from('crm_clientes').delete().eq('id', cli!.id)).error?.message).toContain('CRM_PLANO_ATRASADO');
    expect((await c.from('crm_negocios').insert({ empresa_id: emp.id, cliente_id: cli!.id, titulo: 'Festa', valor: 1 })).error?.message).toContain('CRM_PLANO_ATRASADO');

    // tela: aviso e sem botões de escrita
    await entrarComoEmpresa(page, emp.email);
    await admin().from('crm_negocios').insert({ empresa_id: emp.id, cliente_id: cli!.id, titulo: 'Festa Guardada', valor: 300 });
    await page.goto('/proprietario/crm?aba=funil');
    await expect(page.getByTestId('crm-somente-leitura')).toBeVisible();
    // funil: vê o cartão, mas não cria nem move
    await expect(page.getByTestId('cartao')).toContainText('Festa Guardada');
    await expect(page.getByRole('button', { name: 'Novo negócio' })).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: /^Etapa de/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Clientes', exact: true }).click();
    await expect(page.getByText('Cliente Guardado')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Novo cliente' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Importar planilha' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Apagar Cliente Guardado' })).toHaveCount(0);

    // pagou: volta a editar
    await admin().from('assinaturas').update({ status: 'ativa', atrasada_desde: null, proximo_vencimento: daquiADias(30) }).eq('empresa_id', emp.id);
    expect((await c.from('crm_clientes').insert({ empresa_id: emp.id, nome: 'Nova' })).error).toBeNull();
  });

  test('excluir conta com mensalidade atrasada ainda apaga os clientes', async () => {
    const emp = await criarEmpresa();
    await admin().from('crm_clientes').insert({ empresa_id: emp.id, nome: 'Apagar Junto' });
    await admin().from('assinaturas').update({ status: 'atrasada', atrasada_desde: daquiADias(-2) }).eq('empresa_id', emp.id);
    const c = await comoUsuario(emp.email);
    const { error } = await c.rpc('excluir_minha_conta');
    expect(error).toBeNull();
    expect((await admin().from('crm_clientes').select('id').eq('empresa_id', emp.id)).data).toEqual([]);
  });

  test('ficha da festa: segmento, homenageado, serviços, condição e tema; nascimento só em aniversário', async ({ page }) => {
    const emp = await criarEmpresa();
    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm?aba=funil');
    await page.getByRole('button', { name: 'Novo negócio' }).click();
    await page.locator('#neg-novo-nome').fill(unico('Carla'));
    await page.locator('#neg-titulo').fill('Festa da Lia');
    await page.locator('#neg-valor').fill('900');
    await page.locator('#neg-segmento').selectOption('Aniversário');
    await expect(page.locator('#neg-nasc')).toBeVisible();
    await page.locator('#neg-nasc').fill('2021-03-10');
    await page.locator('#neg-segmento').selectOption('Casamento');
    await expect(page.locator('#neg-nasc')).toHaveCount(0);
    await page.locator('#neg-homenageado').fill('Ana e Pedro');
    await page.locator('#neg-tema').fill('Boho');
    await page.getByRole('button', { name: 'Pintura Artística' }).click();
    await page.getByRole('button', { name: 'Escultura de Balões' }).click();
    await page.locator('#neg-condicao').selectOption('50% / 50%');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByTestId('cartao')).toContainText('Casamento · Boho');
    const { data } = await admin().from('crm_negocios')
      .select('segmento, homenageado, homenageado_nasc, tema, condicao_pagto, servicos').eq('empresa_id', emp.id).single();
    expect(data).toEqual({
      segmento: 'Casamento', homenageado: 'Ana e Pedro', homenageado_nasc: null, tema: 'Boho', condicao_pagto: '50% / 50%',
      servicos: expect.arrayContaining(['Pintura Artística', 'Escultura de Balões']),
    });
  });

  test('importa festas da planilha: cria clientes, marca realizadas e não repete na segunda vez', async ({ page }) => {
    const emp = await criarEmpresa();
    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm');
    await page.getByRole('button', { name: 'Clientes', exact: true }).click();
    await page.getByRole('button', { name: 'Importar festas' }).click();
    const futuro = daquiADias(30).split('-').reverse().join('/');
    const csv = [
      ';;;;',
      'Cód. Mãe;Data Evento (Inicio);Nome Cliente;Segmento;Filho 1 / Evento;Nascim.;Serviço 1;Serviço 2;Condição de Pagto;Valor Orçamento;Valor Total Recebido;Tema;Kids;H inicio;H fim',
      '1;15/03/2026;Marta Souza;aniversário;Lia;10/03/2021;Recreação Infantil;Pintura Artística;50/50;R$ 1.200,50;R$ 1.200,50;Frozen;20;14:00;17:00',
      `2;${futuro};Paulo Lima;Casamento;;;Recreação Adultos;;À vista;800;300;;;;`,
      '3;;Sem Data;Casamento;;;;;;100;0;;;;',
    ].join('\n');
    await page.getByTestId('csv-festas-arquivo').setInputFiles({ name: 'carteira.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await expect(page.getByText(/2 festa\(s\) para importar, com 2 cliente\(s\) novo\(s\)/)).toBeVisible();
    await page.getByRole('button', { name: 'Importar estas festas' }).click();
    await expect(page.getByText('2 festa(s) importada(s).')).toBeVisible();

    const { data } = await admin().from('crm_negocios')
      .select('titulo, status, valor, sinal_valor, sinal_pago, saldo_pago, segmento, servicos, tema, homenageado, homenageado_nasc, criancas, horario')
      .eq('empresa_id', emp.id).order('data_evento');
    expect(data).toEqual([
      { titulo: 'Aniversário de Lia', status: 'realizado', valor: 1200.5, sinal_valor: 0, sinal_pago: false, saldo_pago: true, segmento: 'Aniversário',
        servicos: ['Recreação Infantil', 'Pintura Artística'], tema: 'Frozen', homenageado: 'Lia', homenageado_nasc: null, criancas: 20, horario: '14:00:00' },
      { titulo: 'Casamento de Paulo Lima', status: 'fechado', valor: 800, sinal_valor: 300, sinal_pago: true, saldo_pago: false, segmento: 'Casamento',
        servicos: ['Recreação Adultos'], tema: null, homenageado: null, homenageado_nasc: null, criancas: null, horario: null },
    ]);

    // Segunda importação do mesmo arquivo: nada novo
    await page.getByRole('button', { name: 'Importar festas' }).click();
    await page.getByTestId('csv-festas-arquivo').setInputFiles({ name: 'carteira.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await expect(page.getByText(/0 festa\(s\) para importar/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Importar estas festas' })).toBeDisabled();
  });

  test('funil: no computador as 5 etapas cabem sem rolagem; no celular mostra uma etapa por vez', async ({ page }) => {
    const emp = await criarEmpresa();
    await entrarComoEmpresa(page, emp.email);
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/proprietario/crm?aba=funil');
    const funil = page.getByTestId('funil');
    await expect(page.getByTestId('coluna-realizado')).toBeVisible();
    const sobra = await funil.evaluate(el => el.scrollWidth - el.clientWidth);
    expect(sobra).toBeLessThanOrEqual(1);

    await page.setViewportSize({ width: 390, height: 800 });
    await expect(page.getByTestId('coluna-contato')).toBeVisible();
    await expect(page.getByTestId('coluna-fechado')).toBeHidden();
    await page.getByRole('tab', { name: /Festa fechada/ }).click();
    await expect(page.getByTestId('coluna-fechado')).toBeVisible();
    await expect(page.getByTestId('coluna-contato')).toBeHidden();
  });

  test('telas internas usam a largura do monitor (não ficam presas em 1280 px)', async ({ page }) => {
    const emp = await criarEmpresa();
    await entrarComoEmpresa(page, emp.email);
    await page.setViewportSize({ width: 1800, height: 900 });
    await page.goto('/proprietario/crm');
    await page.getByTestId('sino').click();
    const largura = await page.locator('main').evaluate(el => el.getBoundingClientRect().width);
    expect(largura).toBeGreaterThan(1500);
  });
});
