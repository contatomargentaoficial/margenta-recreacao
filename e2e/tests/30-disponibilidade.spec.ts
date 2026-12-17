/** Disponibilidade do recreador: ele marca dias no calendário e a empresa vê o aviso na escala. */
import { test, expect } from '@playwright/test';
import { admin, comoUsuario, convidar, criarEmpresa, criarEvento, criarRecreador, criarTalento, daquiADias } from '../helpers/banco';
import { entrarComoEmpresa, entrarComoRecreador } from '../helpers/telas';

test.describe('Disponibilidade do recreador', () => {
  test('recreador marca o dia, vê a festa no calendário e a empresa vê o aviso', async ({ page, browser }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const r = await criarRecreador({ talentos: [talento] });
    const dia = daquiADias(12);
    const ev = await criarEvento(empresa.id, talento, { data_evento: dia, vagas_por_talento: [{ talento, vagas: 1, cache: 100 }] });
    await convidar(ev.id, [r.profissional_id]);

    await entrarComoRecreador(page, r.email);
    await page.getByRole('button', { name: /^Agenda/ }).click();
    // o dia do convite está no calendário (pode estar no mês seguinte)
    const celula = page.getByTestId(`dia-${dia}`);
    if (!(await celula.isVisible())) await page.getByRole('button', { name: 'Próximo mês' }).click();
    await celula.click();
    await page.getByRole('button', { name: 'Não posso' }).click();
    await expect(celula).toHaveAttribute('data-estado', 'indisponivel');

    // recarregar mantém a marca e o convite mostra o aviso
    await page.reload();
    await page.getByRole('button', { name: /^Convites/ }).click();
    await expect(page.getByText('Você marcou este dia como indisponível.')).toBeVisible();

    // a empresa vê o aviso na escala do evento
    const ctx = await browser.newContext();
    const pe = await ctx.newPage();
    await entrarComoEmpresa(pe, empresa.email);
    await pe.getByRole('button', { name: /Quem vai/ }).first().click();
    await expect(pe.getByTestId('disp-indisponivel')).toBeVisible();
    await ctx.close();
  });

  test('uma empresa não lê a disponibilidade de quem não é da equipe nem foi convidado', async () => {
    const talento = await criarTalento();
    const outra = await criarEmpresa();
    const r = await criarRecreador({ talentos: [talento] });
    const dia = daquiADias(9);
    const { error } = await admin().from('disponibilidade_recreador').insert({ profissional_id: r.profissional_id, dia, status: 'indisponivel' });
    if (error) throw error;
    const db = await comoUsuario(outra.email);
    const { data } = await db.rpc('disponibilidade_do_dia', { p_dia: dia });
    expect(data ?? []).toHaveLength(0);
    const direto = await db.from('disponibilidade_recreador').select('dia');
    expect(direto.data ?? []).toHaveLength(0);
  });
});
