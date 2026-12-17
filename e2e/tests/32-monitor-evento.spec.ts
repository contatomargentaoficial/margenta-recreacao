/** Monitor de evento: escala a equipe da empresa (interna e de fora) sem ver valores; tudo registrado. */
import { test, expect } from '@playwright/test';
import { SENHA, admin, comoUsuario, criarEmpresa, criarEvento, criarRecreador, criarTalento, daquiADias, emailUnico, unico } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

/** Cria o convite do monitor e a conta dele (como o link pessoal faria). */
async function criarMonitor(empresaId: string, nome = 'Monitor Teste') {
  const { data: c, error } = await admin().from('monitor_convites').insert({ empresa_id: empresaId, nome }).select('token').single();
  if (error) throw error;
  const email = emailUnico('monitor');
  const { data, error: e2 } = await admin().auth.admin.createUser({
    email, password: SENHA, email_confirm: true, user_metadata: { tipo: 'monitor', nome, monitor_token: c.token },
  });
  if (e2) throw e2;
  return { id: data.user.id, email, token: c.token as string, nome };
}

test.describe('Monitor de evento', () => {
  test('empresa cadastra o monitor, ele cria o acesso, escala interna e externa e a empresa vê quem escalou', async ({ page, browser }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const interna = await criarRecreador({ talentos: [talento], disponivel_rede: false, empresa_id: empresa.id });
    const externa = await criarRecreador({ talentos: [talento], disponivel_rede: true });
    const ev = await criarEvento(empresa.id, talento, { data_evento: daquiADias(10), vagas_por_talento: [{ talento, vagas: 2, cache: 120 }] });

    // empresa cadastra o monitor
    await entrarComoEmpresa(page, empresa.email);
    await page.getByText('Convidar minha equipe').first().click();
    await page.locator('#mon-nome').fill('Marta Monitora');
    await page.getByRole('button', { name: 'Cadastrar', exact: true }).last().click();
    await expect(page.getByTestId('monitor-linha')).toContainText('Aguardando criar o acesso');
    const { data: c } = await admin().from('monitor_convites').select('token').eq('empresa_id', empresa.id).single();

    // o monitor abre o link pessoal e cria o acesso
    const ctx = await browser.newContext();
    const pm = await ctx.newPage();
    await pm.goto(`/login/monitor?c=${c!.token}`);
    await expect(pm.locator('#nome')).toHaveValue('Marta Monitora');
    await pm.locator('#email').fill(emailUnico('marta'));
    await pm.locator('#senha').fill(SENHA);
    await pm.getByTestId('aceite-termos').check();
    await pm.getByRole('button', { name: 'Criar conta grátis' }).click();
    await expect(pm).toHaveURL(/\/monitor$/);

    // vê a festa; o único valor é o cachê do recreador (R$ 120), nada do cliente nem do pagamento
    await expect(pm.getByTestId('monitor-festa')).toContainText(ev.titulo);
    await expect(pm.locator('body')).not.toContainText('Cliente Teste');
    await pm.getByRole('button', { name: 'Escalar equipe' }).click();
    await expect(pm.getByTestId('monitor-vaga')).toContainText(/Cachê do recreador: R\$\s*120,00/);

    // equipe interna
    await pm.getByRole('button', { name: `Escalar ${interna.nome}` }).click();
    await expect(pm.getByTestId('monitor-escala-linha')).toContainText(interna.nome);
    // equipe externa pede aprovação
    pm.on('dialog', d => d.accept());
    await pm.getByTestId('fonte-externa').click();
    await pm.getByRole('button', { name: `Escalar ${externa.nome}` }).click();
    await expect(pm.getByTestId('monitor-escala-linha').filter({ hasText: externa.nome })).toContainText('de fora');
    await expect(pm.getByTestId('monitor-escala-linha').filter({ hasText: externa.nome })).toContainText('Escalado por Marta Monitora');
    await ctx.close();

    const { data: hist } = await admin().from('escala_historico').select('profissional_id, acao, por_nome, externo').eq('evento_id', ev.id);
    expect(hist).toHaveLength(2);
    expect(hist!.find(h => h.profissional_id === interna.profissional_id)).toMatchObject({ acao: 'escalou', por_nome: 'Marta Monitora', externo: false });
    expect(hist!.find(h => h.profissional_id === externa.profissional_id)).toMatchObject({ acao: 'escalou', por_nome: 'Marta Monitora', externo: true });
    const { data: convs } = await admin().from('convites_escala').select('status').eq('evento_id', ev.id);
    expect(convs!.map(x => x.status)).toEqual(['pendente', 'pendente']);

    // a empresa vê quem escalou
    await page.reload();
    await page.goto('/proprietario');
    await page.getByRole('button', { name: /Quem vai/ }).first().click();
    await expect(page.getByTestId('escala-autor').first()).toContainText('pelo monitor Marta Monitora');
  });

  test('o monitor não lê nada da empresa e só mexe nas festas da própria empresa', async () => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const outra = await criarEmpresa();
    const rec = await criarRecreador({ talentos: [talento], disponivel_rede: true });
    // o teste grátis permite 1 evento; este teste cria vários
    const plano = await admin().from('assinaturas').upsert({ empresa_id: empresa.id, status: 'ativa', proximo_vencimento: daquiADias(30) }, { onConflict: 'empresa_id' });
    if (plano.error) throw plano.error;
    const evMeu = await criarEvento(empresa.id, talento);
    const evOutra = await criarEvento(outra.id, talento);
    const m = await criarMonitor(empresa.id);
    const db = await comoUsuario(m.email);

    // nenhuma tabela da empresa abre para ele
    for (const t of ['eventos', 'convites_escala', 'crm_clientes', 'crm_negocios', 'cache_pagamentos', 'equipe_membros', 'equipe_convites', 'monitor_convites', 'escala_historico', 'profissionais']) {
      const r = await db.from(t).select('*').limit(5);
      expect(r.error ? [] : r.data, `monitor leu ${t}`).toHaveLength(0);
    }
    const eu = await db.from('empresa_monitores').select('*');
    expect(eu.data ?? []).toHaveLength(0);

    // as funções dele só mostram as festas da própria empresa, sem valores
    const festas = await db.rpc('monitor_festas');
    expect(festas.error).toBeNull();
    const ids = (festas.data as { id: string }[]).map(f => f.id);
    expect(ids).toContain(evMeu.id);
    expect(ids).not.toContain(evOutra.id);
    // festas de datas bem distantes também aparecem (o monitor vê todos os eventos; o banco não cria festa no passado)
    const antigo = await criarEvento(empresa.id, talento, { data_evento: daquiADias(250) });
    expect(((await db.rpc('monitor_festas')).data as { id: string }[]).map(f => f.id)).toContain(antigo.id);
    for (const f of festas.data as Record<string, unknown>[]) {
      for (const proibido of ['valor_cache', 'cliente', 'pagamento_info', 'proprietario_id']) expect(f).not.toHaveProperty(proibido);
    }
    // o único valor que ele lê é o cachê da vaga; nada de pagamento, ajuste ou "a pagar"
    const vagas = await db.rpc('monitor_vagas', { p_evento: evMeu.id });
    expect(vagas.error).toBeNull();
    for (const v of vagas.data as Record<string, unknown>[]) {
      expect(Object.keys(v).sort()).toEqual(['a_combinar', 'cache', 'confirmados', 'pendentes', 'talento', 'vagas']);
      expect(Number(v.cache)).toBe(150);
    }
    expect((await db.rpc('equipe_a_pagar')).data ?? []).toHaveLength(0);
    expect((await db.rpc('monitor_escala', { p_evento: evOutra.id })).error?.message).toContain('EVENTO_NAO_ENCONTRADO');
    expect((await db.rpc('monitor_candidatos', { p_evento: evOutra.id })).error?.message).toContain('EVENTO_NAO_ENCONTRADO');
    expect((await db.rpc('monitor_escalar', { p_evento: evOutra.id, p_prof: rec.profissional_id })).error?.message).toContain('EVENTO_NAO_ENCONTRADO');

    // na própria festa funciona; remover registra
    const ok = await db.rpc('monitor_escalar', { p_evento: evMeu.id, p_prof: rec.profissional_id });
    expect(ok.error).toBeNull();
    expect(ok.data).toBe('convidado');
    expect((await db.rpc('monitor_escalar', { p_evento: evMeu.id, p_prof: rec.profissional_id })).data).toBe('ja_na_escala');
    const { data: conv } = await admin().from('convites_escala').select('id').eq('evento_id', evMeu.id).single();
    expect((await db.rpc('monitor_remover', { p_convite: conv!.id })).error).toBeNull();
    const { data: hist } = await admin().from('escala_historico').select('acao').eq('evento_id', evMeu.id).order('em');
    expect(hist!.map(h => h.acao)).toEqual(['escalou', 'removeu']);

    // a outra empresa não vê o histórico da festa dela
    const dbOutra = await comoUsuario(outra.email);
    expect((await dbOutra.from('escala_historico').select('id')).data ?? []).toHaveLength(0);
  });

  test('só monitor ativo usa as funções; empresa e recreador não; link vale uma vez e sem link não nasce perfil', async () => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const rec = await criarRecreador({ talentos: [talento] });
    const m = await criarMonitor(empresa.id);

    expect((await (await comoUsuario(empresa.email)).rpc('monitor_festas')).error?.message).toContain('SO_MONITOR');
    expect((await (await comoUsuario(rec.email)).rpc('monitor_festas')).error?.message).toContain('SO_MONITOR');

    // desativar corta o acesso na hora
    const dbM = await comoUsuario(m.email);
    expect((await dbM.rpc('monitor_festas')).error).toBeNull();
    const dbE = await comoUsuario(empresa.email);
    const off = await dbE.from('empresa_monitores').update({ ativo: false }).eq('monitor_id', m.id);
    expect(off.error).toBeNull();
    expect((await dbM.rpc('monitor_festas')).error?.message).toContain('SO_MONITOR');

    // o monitor não consegue se reativar nem trocar de empresa
    const tenta = await dbM.from('empresa_monitores').update({ ativo: true }).eq('monitor_id', m.id).select();
    expect(tenta.data ?? []).toHaveLength(0);

    // link de uso único: a segunda conta com o mesmo link não ganha perfil
    const seg = await admin().auth.admin.createUser({
      email: emailUnico('copia'), password: SENHA, email_confirm: true, user_metadata: { tipo: 'monitor', nome: 'Cópia', monitor_token: m.token },
    });
    expect(seg.error).toBeNull();
    expect((await admin().from('perfis').select('id').eq('id', seg.data.user!.id)).data).toHaveLength(0);
    // sem link (ou com link inventado) também não
    const sem = await admin().auth.admin.createUser({
      email: emailUnico('sem'), password: SENHA, email_confirm: true, user_metadata: { tipo: 'monitor', nome: unico('Sem'), monitor_token: 'x'.repeat(40) },
    });
    expect(sem.error).toBeNull();
    expect((await admin().from('perfis').select('id').eq('id', sem.data.user!.id)).data).toHaveLength(0);

    // outra empresa não lê os monitores da primeira
    const outra = await criarEmpresa();
    const dbO = await comoUsuario(outra.email);
    expect((await dbO.from('monitor_convites').select('id')).data ?? []).toHaveLength(0);
    expect((await dbO.from('empresa_monitores').select('monitor_id')).data ?? []).toHaveLength(0);
  });
});
