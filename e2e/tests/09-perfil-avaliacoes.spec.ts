/** Perfil público do recreador: apresentação, avaliações e privacidade. */
import { test, expect } from '@playwright/test';
import { admin, comoUsuario, criarEmpresa, criarEvento, criarRecreador, criarTalento, daquiADias } from '../helpers/banco';

async function empresaAtiva() {
  const e = await criarEmpresa();
  await admin().from('assinaturas').update({ status: 'ativa' }).eq('empresa_id', e.id);
  return e;
}

/** Recreador confirma evento da empresa; `passado` move o evento para ontem. */
async function trabalhar(empresa: Awaited<ReturnType<typeof criarEmpresa>>, talento: string, passado: boolean) {
  const r = await criarRecreador({ talentos: [talento], disponivel_rede: true, empresa_id: empresa.id });
  const ev = await criarEvento(empresa.id, talento);
  await (await comoUsuario(empresa.email)).rpc('convidar_evento', { p_evento: ev.id });
  const { data: c } = await admin().from('convites_escala').select('id').eq('evento_id', ev.id).eq('profissional_id', r.profissional_id).single();
  const resp = await (await comoUsuario(r.email)).rpc('responder_convite', { p_convite: c!.id, p_resposta: 'confirmado' });
  expect(resp.error).toBeNull();
  if (passado) {
    const ontem = daquiADias(-1); // fuso de Brasília, igual ao banco (UTC errava depois das 21h)
    const up = await admin().from('eventos').update({ data_evento: ontem }).eq('id', ev.id);
    expect(up.error).toBeNull();
    // mudar a data volta o convite para pendente (regra do sistema): confirma de novo, como se tivesse acontecido
    await admin().from('convites_escala').update({ status: 'confirmado' }).eq('evento_id', ev.id).eq('profissional_id', r.profissional_id);
  }
  return r;
}

test.describe('Perfil público e avaliações', () => {
  test('só avalia quem trabalhou em evento já realizado; média e comentários valem para todas as empresas', async () => {
    const talento = await criarTalento();
    const empresa = await empresaAtiva();
    const r = await trabalhar(empresa, talento, false);
    const c = await comoUsuario(empresa.email);

    // evento ainda não aconteceu: não avalia
    const cedo = await c.rpc('avaliar_recreador', { p_prof: r.profissional_id, p_nota: 5, p_comentario: 'ótimo' });
    expect(cedo.error?.message).toContain('NAO_PODE_AVALIAR');

    const emp2 = await empresaAtiva();
    const r2 = await trabalhar(emp2, talento, true);
    const c2 = await comoUsuario(emp2.email);
    expect((await c2.rpc('avaliar_recreador', { p_prof: r2.profissional_id, p_nota: 4, p_comentario: 'pontual' })).error).toBeNull();
    // empresa sem vínculo não avalia
    const intrusa = await comoUsuario(empresa.email);
    expect((await intrusa.rpc('avaliar_recreador', { p_prof: r2.profissional_id, p_nota: 1, p_comentario: 'x' })).error?.message).toContain('NAO_PODE_AVALIAR');

    // outra empresa enxerga média e comentário; nota inválida é recusada
    const perfil = await c.rpc('perfil_recreador', { p_prof: r2.profissional_id });
    expect(perfil.error).toBeNull();
    expect(perfil.data).toMatchObject({ total: 1, media: 4, pode_avaliar: false });
    expect(perfil.data.avaliacoes[0]).toMatchObject({ nota: 4, comentario: 'pontual', minha: false });
    expect((await c2.rpc('avaliar_recreador', { p_prof: r2.profissional_id, p_nota: 9, p_comentario: '' })).error?.message).toContain('NOTA_INVALIDA');

    // editar não duplica
    await c2.rpc('avaliar_recreador', { p_prof: r2.profissional_id, p_nota: 5, p_comentario: 'excelente' });
    expect((await c.rpc('perfil_recreador', { p_prof: r2.profissional_id })).data).toMatchObject({ total: 1, media: 5 });

    // o recreador não vê nada antes de 10 eventos confirmados
    const cRec = await comoUsuario(r2.email);
    const antes = await cRec.rpc('minhas_avaliacoes');
    expect(antes.error).toBeNull();
    expect(antes.data).toMatchObject({ liberado: false, eventos: 1, minimo: 10, total: null, media: null, avaliacoes: [] });

    // com 10 confirmados vê só a média, nunca as avaliações uma a uma
    for (let i = 0; i < 9; i++) {
      const ev = await criarEvento(emp2.id, talento, { data_evento: daquiADias(31 + i) });
      const ins = await admin().from('convites_escala').insert({ evento_id: ev.id, profissional_id: r2.profissional_id, status: 'confirmado', talento });
      expect(ins.error).toBeNull();
    }
    const depois = await cRec.rpc('minhas_avaliacoes');
    expect(depois.data).toMatchObject({ liberado: true, eventos: 10, total: 1, avaliacoes: [] });
    expect(Number(depois.data.media)).toBe(5);
    expect(JSON.stringify(depois.data)).not.toContain('excelente');
  });

  test('perfil não vaza contato e respeita recreador fechado; tabela não é lida direto', async () => {
    const talento = await criarTalento();
    const empresa = await empresaAtiva();
    const aberto = await criarRecreador({ talentos: [talento], disponivel_rede: true });
    const fechado = await criarRecreador({ talentos: [talento], disponivel_rede: false });
    await admin().from('profissionais').update({ apresentacao: 'Mágico há 10 anos' }).eq('id', aberto.profissional_id);
    const c = await comoUsuario(empresa.email);

    const p = await c.rpc('perfil_recreador', { p_prof: aberto.profissional_id });
    expect(p.data.apresentacao).toBe('Mágico há 10 anos');
    expect(JSON.stringify(p.data)).not.toMatch(/telefone|pix|email/i);
    expect((await c.rpc('perfil_recreador', { p_prof: fechado.profissional_id })).error?.message).toContain('RECREADOR_NAO_ENCONTRADO');
    expect((await c.from('avaliacoes_recreador').select('*')).error).not.toBeNull();

    // recreador não consegue usar o perfil de empresa e a apresentação tem limite
    const rc = await comoUsuario(aberto.email);
    expect((await rc.rpc('perfil_recreador', { p_prof: fechado.profissional_id })).error).not.toBeNull();
    const longa = await rc.from('profissionais').update({ apresentacao: 'a'.repeat(301) }).eq('user_id', aberto.user_id);
    expect(longa.error).not.toBeNull();
  });
});

test('recreador salva e lê a própria apresentação pelo cliente (permissão por coluna)', async () => {
  const talento = await criarTalento();
  const r = await criarRecreador({ talentos: [talento], disponivel_rede: true });
  const rc = await comoUsuario(r.email);
  const up = await rc.from('profissionais').update({ apresentacao: 'Palhaço animado', especialidades: [talento] }).eq('user_id', r.user_id);
  expect(up.error).toBeNull();
  const lido = await rc.from('profissionais').select('apresentacao').eq('user_id', r.user_id).single();
  expect(lido.data?.apresentacao).toBe('Palhaço animado');
});
