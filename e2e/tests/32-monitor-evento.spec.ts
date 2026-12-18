/** Monitor de evento = recreador da equipe com a marca "monitor": escala a equipe (interna e de fora) sem ver valores; tudo registrado. */
import { test, expect } from '@playwright/test';
import { admin, comoUsuario, criarEmpresa, criarEvento, criarRecreador, criarTalento, daquiADias } from '../helpers/banco';
import { entrarComoEmpresa, entrarComoRecreador } from '../helpers/telas';

/** Recreador da equipe da empresa, sem talento nenhum, já com a marca de monitor. */
async function criarMonitor(empresaId: string) {
  const r = await criarRecreador({ talentos: [], disponivel_rede: false, empresa_id: empresaId });
  const { error } = await admin().from('equipe_membros').update({ monitor: true }).eq('empresa_id', empresaId).eq('profissional_id', r.profissional_id);
  if (error) throw error;
  return r;
}

test.describe('Monitor de evento', () => {
  test('empresa marca o monitor, ele escala equipe (mesmo sem talento da vaga) e gente de fora, se escala e a empresa vê quem fez', async ({ page, browser }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const interna = await criarRecreador({ talentos: [talento], disponivel_rede: false, empresa_id: empresa.id });
    const semTalento = await criarRecreador({ talentos: [], disponivel_rede: false, empresa_id: empresa.id });
    const externa = await criarRecreador({ talentos: [talento], disponivel_rede: true });
    const monitor = await criarRecreador({ talentos: [], disponivel_rede: false, empresa_id: empresa.id });
    const ev = await criarEvento(empresa.id, talento, { data_evento: daquiADias(10), vagas_por_talento: [{ talento, vagas: 4, cache: 120 }] });

    // a empresa liga a marca de monitor na equipe
    await entrarComoEmpresa(page, empresa.email);
    await page.getByText('Convidar minha equipe').first().click();
    await page.getByRole('button', { name: `Marcar como monitor: ${monitor.nome}` }).click();
    await expect(page.getByTestId('equipe-membro-linha').filter({ hasText: monitor.nome })).toContainText('Monitor');

    // o monitor entra pelo app de recreador e abre o painel de monitor
    const ctx = await browser.newContext();
    const pm = await ctx.newPage();
    await entrarComoRecreador(pm, monitor.email);
    await pm.getByTestId('abrir-monitor').click();
    await expect(pm).toHaveURL(/\/monitor$/);
    await expect(pm.getByTestId('monitor-festa')).toHaveCount(1);
    await pm.getByRole('button', { name: 'Escalar equipe' }).click();
    await expect(pm.getByTestId('monitor-vaga')).toContainText('Cachê do recreador: R$');

    // equipe interna: aparece mesmo quem não tem o talento da vaga
    await expect(pm.getByTestId('monitor-candidato')).toHaveCount(2);
    await pm.getByRole('button', { name: `Escalar ${semTalento.nome}` }).click();
    await expect(pm.getByTestId('monitor-escala-linha').filter({ hasText: semTalento.nome })).toContainText('Aguardando aceite');
    await pm.getByRole('button', { name: `Escalar ${interna.nome}` }).click();
    await expect(pm.getByTestId('monitor-escala-linha').filter({ hasText: interna.nome })).toBeVisible();

    // equipe externa pede confirmação
    await pm.getByTestId('fonte-externa').click();
    pm.once('dialog', d => d.accept());
    await pm.getByRole('button', { name: `Escalar ${externa.nome}` }).click();
    await expect(pm.getByTestId('monitor-escala-linha').filter({ hasText: externa.nome })).toContainText('de fora');

    // auto escala: entra já confirmado
    await pm.getByRole('button', { name: `Me escalar em ${talento}` }).click();
    await expect(pm.getByTestId('monitor-escala-linha').filter({ hasText: monitor.nome })).toContainText('Confirmado');
    await ctx.close();

    const { data: hist } = await admin().from('escala_historico').select('profissional_id, acao, por_nome, externo').eq('evento_id', ev.id);
    expect(hist).toHaveLength(4);
    expect(hist!.find(h => h.profissional_id === semTalento.profissional_id)).toMatchObject({ acao: 'escalou', por_nome: monitor.nome, externo: false });
    expect(hist!.find(h => h.profissional_id === externa.profissional_id)).toMatchObject({ acao: 'escalou', por_nome: monitor.nome, externo: true });
    expect(hist!.find(h => h.profissional_id === monitor.profissional_id)).toMatchObject({ acao: 'auto_escalou', por_nome: monitor.nome });
    const { data: convs } = await admin().from('convites_escala').select('profissional_id, status, talento').eq('evento_id', ev.id);
    expect(convs!.find(c => c.profissional_id === monitor.profissional_id)).toMatchObject({ status: 'confirmado', talento });
    expect(convs!.find(c => c.profissional_id === semTalento.profissional_id)).toMatchObject({ status: 'pendente', talento });

    // a empresa vê quem escalou
    await page.goto('/proprietario');
    await page.getByRole('button', { name: /Quem vai/ }).first().click();
    await expect(page.getByTestId('escala-autor').first()).toContainText(`por ${monitor.nome}`);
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

    // nenhuma tabela da empresa abre para ele (ele continua sendo só um recreador)
    for (const t of ['eventos', 'crm_clientes', 'crm_negocios', 'cache_pagamentos', 'equipe_convites', 'monitor_convites', 'escala_historico']) {
      const r = await db.from(t).select('*').limit(5);
      expect(r.error ? [] : r.data, `monitor leu ${t}`).toHaveLength(0);
    }
    const tentaMarca = await db.from('equipe_membros').update({ monitor: false }).eq('profissional_id', m.profissional_id).select();
    expect(tentaMarca.data ?? []).toHaveLength(0);

    // as funções dele só mostram as festas da própria empresa, sem valores
    const festas = await db.rpc('monitor_festas');
    expect(festas.error).toBeNull();
    const ids = (festas.data as { id: string }[]).map(f => f.id);
    expect(ids).toContain(evMeu.id);
    expect(ids).not.toContain(evOutra.id);
    const antigo = await criarEvento(empresa.id, talento, { data_evento: daquiADias(250) });
    expect(((await db.rpc('monitor_festas')).data as { id: string }[]).map(f => f.id)).toContain(antigo.id);
    for (const f of festas.data as Record<string, unknown>[]) {
      for (const proibido of ['valor_cache', 'cliente', 'pagamento_info', 'proprietario_id']) expect(f).not.toHaveProperty(proibido);
    }
    // o único valor que ele lê é o cachê da vaga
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
    expect((await db.rpc('monitor_auto_escalar', { p_evento: evOutra.id, p_talento: talento })).error?.message).toContain('EVENTO_NAO_ENCONTRADO');

    // na própria festa funciona; remover registra
    const ok = await db.rpc('monitor_escalar', { p_evento: evMeu.id, p_prof: rec.profissional_id });
    expect(ok.error).toBeNull();
    expect(ok.data).toBe('convidado');
    expect((await db.rpc('monitor_escalar', { p_evento: evMeu.id, p_prof: rec.profissional_id })).data).toBe('ja_na_escala');
    const { data: conv } = await admin().from('convites_escala').select('id').eq('evento_id', evMeu.id).eq('profissional_id', rec.profissional_id).single();
    expect((await db.rpc('monitor_remover', { p_convite: conv!.id })).error).toBeNull();
    const { data: hist } = await admin().from('escala_historico').select('acao').eq('evento_id', evMeu.id).order('em');
    expect(hist!.map(h => h.acao)).toEqual(['escalou', 'removeu']);

    // a outra empresa não vê o histórico da festa dela
    const dbOutra = await comoUsuario(outra.email);
    expect((await dbOutra.from('escala_historico').select('id')).data ?? []).toHaveLength(0);
  });

  test('só monitor com a marca usa as funções; a empresa liga e desliga; ninguém se marca sozinho', async () => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const outra = await criarEmpresa();
    const rec = await criarRecreador({ talentos: [talento] });
    const m = await criarMonitor(empresa.id);

    expect((await (await comoUsuario(empresa.email)).rpc('monitor_festas')).error?.message).toContain('SO_MONITOR');
    expect((await (await comoUsuario(rec.email)).rpc('monitor_festas')).error?.message).toContain('SO_MONITOR');
    const dbM = await comoUsuario(m.email);
    expect((await dbM.rpc('monitor_festas')).error).toBeNull();

    // quem é de outra empresa não liga nem desliga a marca; o próprio recreador também não
    const dbOutra = await comoUsuario(outra.email);
    expect((await dbOutra.rpc('equipe_definir_monitor', { p_prof: m.profissional_id, p_monitor: false })).error?.message).toContain('RECREADOR_NAO_ENCONTRADO');
    expect((await dbM.rpc('equipe_definir_monitor', { p_prof: m.profissional_id, p_monitor: true })).error?.message).toContain('SO_PROPRIETARIO');
    expect((await dbM.rpc('equipe_da_empresa')).error?.message).toContain('SO_PROPRIETARIO');
    expect((await dbOutra.rpc('equipe_da_empresa')).data ?? []).toHaveLength(0);

    // a empresa desliga: o acesso cai na hora; liga de novo: volta
    const dbE = await comoUsuario(empresa.email);
    expect((await dbE.rpc('equipe_definir_monitor', { p_prof: m.profissional_id, p_monitor: false })).error).toBeNull();
    expect((await dbM.rpc('monitor_festas')).error?.message).toContain('SO_MONITOR');
    expect((await dbM.rpc('monitor_meu')).data ?? []).toHaveLength(0);
    expect((await dbE.rpc('equipe_definir_monitor', { p_prof: m.profissional_id, p_monitor: true })).error).toBeNull();
    expect((await dbM.rpc('monitor_festas')).error).toBeNull();
    expect(((await dbM.rpc('monitor_meu')).data as { nome: string }[])[0].nome).toBe(m.nome);
  });
});
