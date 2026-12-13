/** Avisos de desistência e de recusa pela empresa, e reconvite automático quando a vaga reabre. */
import { test, expect } from '@playwright/test';
import { admin, comoUsuario, criarEmpresa, criarEvento, criarRecreador, criarTalento } from '../helpers/banco';

async function conviteDe(eventoId: string, profissionalId: string) {
  const { data } = await admin().from('convites_escala').select('id, status')
    .eq('evento_id', eventoId).eq('profissional_id', profissionalId).single();
  return data!;
}
async function avisosDe(email: string) {
  const { data, error } = await (await comoUsuario(email)).rpc('meus_avisos');
  if (error) throw error;
  return data as { id: string; tipo: string; texto: string; lido: boolean }[];
}

test.describe('Avisos de desistência/recusa e reconvite', () => {
  test('desistência avisa a empresa e avisa os convidados que ainda não responderam', async () => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const [confirmado, esperando, jaRecusou] = [
      await criarRecreador({ talentos: [talento] }), await criarRecreador({ talentos: [talento] }), await criarRecreador({ talentos: [talento] }),
    ];
    const ev = await criarEvento(empresa.id, talento, { vagas_totais: 1 });
    await (await comoUsuario(empresa.email)).rpc('convidar_evento', { p_evento: ev.id });

    const cConf = await comoUsuario(confirmado.email);
    const cRec = await comoUsuario(jaRecusou.email);
    expect((await cRec.rpc('responder_convite', { p_convite: (await conviteDe(ev.id, jaRecusou.profissional_id)).id, p_resposta: 'recusado' })).error).toBeNull();
    expect((await cConf.rpc('responder_convite', { p_convite: (await conviteDe(ev.id, confirmado.profissional_id)).id, p_resposta: 'confirmado' })).error).toBeNull();
    expect((await avisosDe(esperando.email))).toHaveLength(0);

    expect((await cConf.rpc('responder_convite', { p_convite: (await conviteDe(ev.id, confirmado.profissional_id)).id, p_resposta: 'desistiu' })).error).toBeNull();

    // empresa: aviso de desistência com o nome de quem saiu e quantos foram avisados
    const daEmpresa = await avisosDe(empresa.email);
    expect(daEmpresa).toHaveLength(1);
    expect(daEmpresa[0].tipo).toBe('desistencia');
    expect(daEmpresa[0].texto).toContain(confirmado.nome);
    expect(daEmpresa[0].texto).toContain('1 convidado');

    // quem estava sem resposta recebe "vaga aberta"; quem recusou ou desistiu não é reconvidado
    const [aberta] = await avisosDe(esperando.email);
    expect(aberta.tipo).toBe('vaga_aberta');
    expect(await avisosDe(jaRecusou.email)).toHaveLength(0);
    expect(await avisosDe(confirmado.email)).toHaveLength(0);
    expect((await conviteDe(ev.id, jaRecusou.profissional_id)).status).toBe('recusado');
    expect((await conviteDe(ev.id, confirmado.profissional_id)).status).toBe('desistiu');
    expect((await admin().from('eventos').select('status').eq('id', ev.id).single()).data?.status).toBe('aberto');

    // e a vaga pode mesmo ser assumida por quem foi avisado
    const cEsp = await comoUsuario(esperando.email);
    expect((await cEsp.rpc('responder_convite', { p_convite: (await conviteDe(ev.id, esperando.profissional_id)).id, p_resposta: 'confirmado' })).error).toBeNull();

    // "Entendi" marca como lido
    await cEsp.rpc('marcar_avisos_lidos', { p_ids: [aberta.id] });
    expect((await avisosDe(esperando.email))[0].lido).toBe(true);
  });

  test('empresa recusa um recreador: ele recebe o aviso e a vaga reabre para os outros', async () => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const [escolhido, outro] = [await criarRecreador({ talentos: [talento] }), await criarRecreador({ talentos: [talento] })];
    const ev = await criarEvento(empresa.id, talento, { vagas_totais: 1 });
    const c = await comoUsuario(empresa.email);
    await c.rpc('convidar_evento', { p_evento: ev.id });
    await (await comoUsuario(escolhido.email)).rpc('responder_convite', { p_convite: (await conviteDe(ev.id, escolhido.profissional_id)).id, p_resposta: 'confirmado' });

    expect((await c.rpc('empresa_remover_convite', { p_convite: (await conviteDe(ev.id, escolhido.profissional_id)).id })).error).toBeNull();

    const [negado] = await avisosDe(escolhido.email);
    expect(negado.tipo).toBe('recusado_pela_empresa');
    expect(negado.texto).toContain(empresa.empresa_nome);
    expect((await avisosDe(outro.email))[0].tipo).toBe('vaga_aberta');
    // a empresa não recebe "desistência" por algo que ela mesma fez
    expect(await avisosDe(empresa.email)).toHaveLength(0);
  });

  test('quem se encaixa e ainda não tinha convite é convidado quando a vaga abre (sem expor a rede)', async () => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const confirmado = await criarRecreador({ talentos: [talento] });
    const ev = await criarEvento(empresa.id, talento, { vagas_totais: 1 });
    const c = await comoUsuario(empresa.email);
    await c.rpc('convidar_evento', { p_evento: ev.id });
    await (await comoUsuario(confirmado.email)).rpc('responder_convite', { p_convite: (await conviteDe(ev.id, confirmado.profissional_id)).id, p_resposta: 'confirmado' });
    // convite apagado à força simula quem ficou de fora do convite original
    const novo = await criarRecreador({ talentos: [talento] });
    await admin().from('convites_escala').delete().eq('evento_id', ev.id).eq('profissional_id', novo.profissional_id);

    await (await comoUsuario(confirmado.email)).rpc('responder_convite', { p_convite: (await conviteDe(ev.id, confirmado.profissional_id)).id, p_resposta: 'desistiu' });

    expect((await conviteDe(ev.id, novo.profissional_id)).status).toBe('pendente');
    // a empresa só enxerga quem foi convidado: quem está na rede e não se encaixa segue invisível
    const fora = await criarRecreador({ talentos: [await criarTalento()] });
    const lista = await c.from('profissionais').select('id').eq('id', fora.profissional_id);
    expect(lista.data ?? []).toHaveLength(0);
  });

  test('avisos são privados e a tabela não é acessível direto', async () => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const r = await criarRecreador({ talentos: [talento] });
    const outro = await criarRecreador({ talentos: [talento] });
    const ev = await criarEvento(empresa.id, talento);
    await (await comoUsuario(empresa.email)).rpc('convidar_evento', { p_evento: ev.id });
    await (await comoUsuario(r.email)).rpc('responder_convite', { p_convite: (await conviteDe(ev.id, r.profissional_id)).id, p_resposta: 'confirmado' });
    await (await comoUsuario(r.email)).rpc('responder_convite', { p_convite: (await conviteDe(ev.id, r.profissional_id)).id, p_resposta: 'desistiu' });

    const cOutro = await comoUsuario(outro.email);
    expect((await cOutro.from('avisos').select('id')).error).not.toBeNull();
    const texto = JSON.stringify(await avisosDe(empresa.email));
    expect(texto).not.toMatch(/98888|pix/i);
    // ninguém marca como lido o aviso do outro
    const [aviso] = await avisosDe(empresa.email);
    await cOutro.rpc('marcar_avisos_lidos', { p_ids: [aviso.id] });
    expect((await avisosDe(empresa.email))[0].lido).toBe(false);
  });
});
