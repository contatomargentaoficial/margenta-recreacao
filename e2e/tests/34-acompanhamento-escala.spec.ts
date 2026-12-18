/** Acompanhamento das escalas (quadro/tabela): empresa e coordenador veem a mesma situação, sem valores. */
import { test, expect } from '@playwright/test';
import { admin, comoUsuario, criarEmpresa, criarEvento, criarCoordenador, criarRecreador, criarTalento, daquiADias } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

test.describe('Acompanhamento das escalas', () => {
  test('empresa vê o quadro por etapa e a tabela; o coordenador recebe a mesma situação sem valores', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const rec = await criarRecreador({ talentos: [talento], disponivel_rede: true });
    const plano = await admin().from('assinaturas').upsert({ empresa_id: empresa.id, status: 'ativa', proximo_vencimento: daquiADias(30) }, { onConflict: 'empresa_id' });
    if (plano.error) throw plano.error;
    const semEquipe = await criarEvento(empresa.id, talento, { data_evento: daquiADias(5), vagas_por_talento: [{ talento, vagas: 2, cache: 100 }] });
    const incompleta = await criarEvento(empresa.id, talento, { data_evento: daquiADias(6), vagas_por_talento: [{ talento, vagas: 2, cache: 100 }] });
    const { error: ci } = await admin().from('convites_escala').insert({ evento_id: incompleta.id, profissional_id: rec.profissional_id, talento, status: 'confirmado' });
    if (ci) throw ci;

    await entrarComoEmpresa(page, empresa.email);
    await page.goto('/proprietario/crm?aba=escalas');
    await expect(page.getByTestId('acomp-col-sem').getByTestId('acomp-festa')).toHaveCount(1);
    await expect(page.getByTestId('acomp-col-incompleta').getByTestId('acomp-festa')).toHaveCount(1);
    await expect(page.getByTestId('acomp-col-incompleta')).toContainText('1 de 2 confirmados');
    await page.getByRole('button', { name: 'Tabela' }).click();
    await expect(page.getByTestId('acomp-linha')).toHaveCount(2);
    await page.getByLabel('Só o que precisa de atenção').check();
    await expect(page.getByTestId('acomp-linha')).toHaveCount(2);

    // coordenador: mesma forma de dados, sem nenhum valor
    const m = await criarCoordenador(empresa.id);
    const db = await comoUsuario(m.email);
    const r = await db.rpc('coordenador_acompanhamento');
    expect(r.error).toBeNull();
    const linhas = r.data as Record<string, unknown>[];
    expect(linhas.map(l => l.id)).toEqual(expect.arrayContaining([semEquipe.id, incompleta.id]));
    for (const l of linhas) {
      for (const proibido of ['valor_cache', 'cache', 'cliente', 'pagamento_info', 'proprietario_id']) expect(l).not.toHaveProperty(proibido);
    }
    expect(linhas.find(l => l.id === incompleta.id)).toMatchObject({ confirmados: 1, vagas_totais: 2 });
  });

  test('só a empresa dona e o coordenador dela usam; outra empresa e recreador não', async () => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const outra = await criarEmpresa();
    const rec = await criarRecreador({ talentos: [talento] });
    await criarEvento(empresa.id, talento, { data_evento: daquiADias(8) });
    const dono = await comoUsuario(empresa.email);
    expect(((await dono.rpc('acompanhamento_escala')).data as unknown[]).length).toBe(1);
    expect(((await (await comoUsuario(outra.email)).rpc('acompanhamento_escala')).data as unknown[]).length).toBe(0);
    const dbRec = await comoUsuario(rec.email);
    expect((await dbRec.rpc('acompanhamento_escala')).error?.message).toContain('SO_PROPRIETARIO');
    expect((await dbRec.rpc('coordenador_acompanhamento')).error?.message).toContain('SO_COORDENADOR');
    expect((await dono.rpc('coordenador_acompanhamento')).error?.message).toContain('SO_COORDENADOR');
    // a função interna não é chamável de fora
    expect((await dono.rpc('acompanhamento_da_empresa', { p_emp: empresa.id })).error).not.toBeNull();
    const m = await criarCoordenador(empresa.id);
    expect((await (await comoUsuario(m.email)).rpc('acompanhamento_escala')).error?.message).toContain('SO_PROPRIETARIO');
  });
});
