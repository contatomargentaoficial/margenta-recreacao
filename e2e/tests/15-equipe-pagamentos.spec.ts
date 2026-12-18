/** Equipe e folha: cachê a pagar aos recreadores (empresa) e a receber (recreador). */
import { test, expect } from '@playwright/test';
import { admin, comoUsuario, convidar, criarEmpresa, criarEvento, criarRecreador, criarTalento, daquiADias } from '../helpers/banco';
import { entrarComoEmpresa, entrarComoRecreador } from '../helpers/telas';

/** Evento com 1 vaga do talento, cachê combinado e o recreador já confirmado nela. */
async function festaConfirmada(empresaId: string, talento: string, profissionalId: string, dias: number, cache: number) {
  const ev = await criarEvento(empresaId, talento, { data_evento: daquiADias(dias), vagas_por_talento: [{ talento, vagas: 1, cache }] });
  await convidar(ev.id, [profissionalId]);
  const { error } = await admin().from('convites_escala').update({ status: 'confirmado', talento }).eq('evento_id', ev.id).eq('profissional_id', profissionalId);
  if (error) throw error;
  return ev;
}
/** O teste grátis permite 1 evento; estes testes criam vários. */
async function ativarPlano(empresaId: string) {
  const { error } = await admin().from('assinaturas').upsert({ empresa_id: empresaId, status: 'ativa', proximo_vencimento: daquiADias(30) }, { onConflict: 'empresa_id' });
  if (error) throw error;
}
const reais = (v: number) => new RegExp(`R\\$\\s*${v.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`);

test.describe('Equipe e folha', () => {
  test('empresa vê o cachê a pagar, ajusta, marca pago e o histórico guarda', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    await ativarPlano(empresa.id);
    const r = await criarRecreador({ talentos: [talento] });
    const hoje = await festaConfirmada(empresa.id, talento, r.profissional_id, 0, 150);
    await festaConfirmada(empresa.id, talento, r.profissional_id, 20, 100);   // ainda não aconteceu

    await entrarComoEmpresa(page, empresa.email);
    await page.goto('/proprietario/crm');
    await page.getByRole('button', { name: 'Equipe', exact: true }).click();
    await expect(page.getByTestId('equipe-a-pagar')).toContainText(reais(150));
    await expect(page.getByTestId('equipe-previsto')).toContainText(reais(100));
    await expect(page.getByTestId('equipe-recreador')).toContainText(r.nome);

    // lembrete a partir do dia da festa
    await page.getByTestId('sino').click();
    await expect(page.getByTestId('lembrete').filter({ hasText: `Pagar o cachê de ${r.nome}` })).toBeVisible();
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Equipe', exact: true }).click();
    await page.getByRole('button', { name: new RegExp(`Ajustar valor de ${r.nome} em ${hoje.titulo}`) }).click();
    await page.locator('#aj-valor').fill('30');
    await page.locator('#aj-obs').fill('transporte');
    await page.getByRole('button', { name: 'Salvar ajuste' }).click();
    await expect(page.getByTestId('equipe-a-pagar')).toContainText(reais(180));

    await page.getByRole('button', { name: new RegExp(`Marcar como pago ${r.nome} em ${hoje.titulo}`) }).click();
    await expect(page.getByTestId('equipe-a-pagar')).toContainText(reais(0));
    await expect(page.getByTestId('equipe-pago-mes')).toContainText(reais(180));
    await page.getByRole('button', { name: 'Pagos', exact: true }).click();
    await expect(page.getByTestId('equipe-linha')).toContainText(hoje.titulo);
    await page.getByRole('button', { name: 'Financeiro', exact: true }).click();
    await page.getByTestId('fin-painel').click();
    await expect(page.getByTestId('painel-cache-pago')).toContainText(reais(180));

    const { data } = await admin().from('cache_pagamentos').select('ajuste, valor_pago, pago_em').eq('evento_id', hoje.id).single();
    expect(Number(data!.ajuste)).toBe(30);
    expect(Number(data!.valor_pago)).toBe(180);
    expect(data!.pago_em).toBeTruthy();
  });

  test('desistência ou cancelamento tiram o cachê; festa futura e outra empresa não deixam marcar pago', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    await ativarPlano(empresa.id);
    const outra = await criarEmpresa();
    const r1 = await criarRecreador({ talentos: [talento] });
    const r2 = await criarRecreador({ talentos: [talento] });
    const r3 = await criarRecreador({ talentos: [talento] });
    await festaConfirmada(empresa.id, talento, r1.profissional_id, 0, 120);
    const desiste = await festaConfirmada(empresa.id, talento, r2.profissional_id, 0, 90);
    const cancelada = await festaConfirmada(empresa.id, talento, r3.profissional_id, 0, 80);
    const futura = await festaConfirmada(empresa.id, talento, r1.profissional_id, 15, 60);

    await admin().from('convites_escala').update({ status: 'desistiu' }).eq('evento_id', desiste.id);
    await admin().from('eventos').update({ status: 'cancelado' }).eq('id', cancelada.id);

    await entrarComoEmpresa(page, empresa.email);
    await page.goto('/proprietario/crm');
    await page.getByRole('button', { name: 'Equipe', exact: true }).click();
    await expect(page.getByTestId('equipe-recreador')).toHaveCount(1);
    await expect(page.getByTestId('equipe-recreador')).toContainText(r1.nome);
    await expect(page.getByTestId('equipe-a-pagar')).toContainText(reais(120));

    const c = await comoUsuario(empresa.email);
    const antes = await c.rpc('cache_pagamento_salvar', { p_evento: futura.id, p_profissional: r1.profissional_id, p_pago: true });
    expect(antes.error?.message).toContain('CACHE_FESTA_NAO_ACONTECEU');
    const semConfirmacao = await c.rpc('cache_pagamento_salvar', { p_evento: desiste.id, p_profissional: r2.profissional_id, p_pago: true });
    expect(semConfirmacao.error?.message).toContain('CACHE_SEM_CONFIRMACAO');
    const emCancelada = await c.rpc('cache_pagamento_salvar', { p_evento: cancelada.id, p_profissional: r3.profissional_id, p_pago: true });
    expect(emCancelada.error?.message).toContain('CACHE_SEM_CONFIRMACAO');

    const o = await comoUsuario(outra.email);
    const alheio = await o.rpc('cache_pagamento_salvar', { p_evento: futura.id, p_profissional: r1.profissional_id, p_pago: true });
    expect(alheio.error?.message).toContain('CACHE_NAO_ENCONTRADO');
    expect((await o.rpc('equipe_a_pagar')).data).toEqual([]);
  });

  test('recreador vê o que tem a receber e o que já recebeu, só o dele', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    await ativarPlano(empresa.id);
    const r = await criarRecreador({ talentos: [talento] });
    const outro = await criarRecreador({ talentos: [talento] });
    const pagaFesta = await festaConfirmada(empresa.id, talento, r.profissional_id, 0, 200);
    await festaConfirmada(empresa.id, talento, outro.profissional_id, 0, 999);
    await festaConfirmada(empresa.id, talento, r.profissional_id, 10, 70);

    await entrarComoRecreador(page, r.email);
    await page.getByRole('button', { name: 'A receber', exact: true }).click();
    await expect(page.getByTestId('receber-devido')).toContainText(reais(200));
    await expect(page.getByTestId('receber-previstas')).toContainText(reais(70));
    await expect(page.getByText(reais(999))).toHaveCount(0);

    const e = await comoUsuario(empresa.email);
    const { error } = await e.rpc('cache_pagamento_salvar', { p_evento: pagaFesta.id, p_profissional: r.profissional_id, p_pago: true });
    expect(error).toBeNull();
    await page.reload();
    await page.getByRole('button', { name: 'A receber', exact: true }).click();
    await expect(page.getByTestId('receber-mes')).toContainText(reais(200));
    await expect(page.getByTestId('receber-pagas')).toContainText(pagaFesta.titulo);
  });
});
