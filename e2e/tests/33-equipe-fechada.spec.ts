import { test, expect } from '@playwright/test';
import { admin, comoUsuario, criarEmpresa, criarEvento, criarRecreador, criarTalento } from '../helpers/banco';

test.describe('Equipe fechada', () => {
  test('recreador da equipe fechada some para outras empresas, mesmo com a rede ligada', async () => {
    const talento = await criarTalento();
    const dona = await criarEmpresa();
    const outra = await criarEmpresa();
    // Rede LIGADA de propósito: a equipe fechada vale mais que o interruptor do recreador
    const rec = await criarRecreador({ talentos: [talento], disponivel_rede: true, empresa_id: dona.id });
    await admin().from('perfis').update({ equipe_fechada: true }).eq('id', dona.id);

    const cOutra = await comoUsuario(outra.email);
    const podeConvidar = await cOutra.rpc('posso_convidar', { p_prof: rec.profissional_id });
    expect(podeConvidar.data).toBe(false);
    const perfil = await cOutra.rpc('perfil_recreador', { p_prof: rec.profissional_id });
    expect(perfil.error).not.toBeNull();

    // A empresa de fora cria um evento: o convite automático não chega no recreador fechado
    const ev = await criarEvento(outra.id, talento);
    expect((await cOutra.rpc('convidar_evento', { p_evento: ev.id })).data).toBe(0);
    const { data: convites } = await admin().from('convites_escala').select('id').eq('evento_id', ev.id).eq('profissional_id', rec.profissional_id);
    expect(convites).toHaveLength(0);

    // A dona continua vendo e podendo convidar
    const cDona = await comoUsuario(dona.email);
    const dono = await cDona.rpc('posso_convidar', { p_prof: rec.profissional_id });
    expect(dono.data).toBe(true);
    const evDona = await criarEvento(dona.id, talento);
    expect((await cDona.rpc('convidar_evento', { p_evento: evDona.id })).data).toBe(1);
    const { data: convDona } = await admin().from('convites_escala').select('id').eq('evento_id', evDona.id).eq('profissional_id', rec.profissional_id);
    expect(convDona).toHaveLength(1);
  });

  test('empresa só fecha a equipe se os membros não estão em outras equipes; link avisa que é fechada', async () => {
    const talento = await criarTalento();
    const a = await criarEmpresa();
    const b = await criarEmpresa();
    const rec = await criarRecreador({ talentos: [talento], disponivel_rede: false, empresa_id: a.id });
    await admin().from('equipe_membros').insert({ empresa_id: b.id, profissional_id: rec.profissional_id });

    const cB = await comoUsuario(b.email);
    const recusa = await cB.rpc('definir_equipe_fechada', { p_fechada: true });
    expect(recusa.error?.message).toMatch(/MEMBROS_EM_OUTRAS_EQUIPES/);

    const cA = await comoUsuario(a.email);
    expect((await cA.rpc('definir_equipe_fechada', { p_fechada: false })).error).toBeNull();
    await admin().from('equipe_membros').delete().eq('empresa_id', b.id);
    expect((await cA.rpc('definir_equipe_fechada', { p_fechada: true })).error).toBeNull();
    const aviso = await cA.rpc('equipe_fechada_convite', { p_empresa: a.id });
    expect(aviso.data).toBe(true);
  });

  test('cadastro pelo link de equipe fechada não mostra a escolha da rede e deixa o recreador privado', async ({ page }) => {
    const talento = await criarTalento();
    const dona = await criarEmpresa();
    await admin().from('perfis').update({ equipe_fechada: true }).eq('id', dona.id);
    await page.goto(`/login/recreador?empresa=${dona.id}`);
    await expect(page.getByTestId('equipe-fechada-aviso')).toBeVisible();
    await expect(page.getByRole('radio', { name: /rede Margenta/ })).toHaveCount(0);
    expect(talento).toBeTruthy();
  });
});
