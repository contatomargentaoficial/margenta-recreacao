/** Lista da equipe restrita (Equipe e Escalas) e quem participou de cada festa. */
import { test, expect } from '@playwright/test';
import { admin, criarEmpresa, criarEvento, criarRecreador, criarTalento, daquiADias } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

test.describe('Equipe restrita e participantes da festa', () => {
  test('lista a equipe nas abas Equipe e Escalas e mostra quem participou ao clicar na festa', async ({ page }) => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    const dentro = await criarRecreador({ talentos: [talento], empresa_id: empresa.id });
    const fora = await criarRecreador({ talentos: [talento], disponivel_rede: true });
    const plano = await admin().from('assinaturas').upsert({ empresa_id: empresa.id, status: 'ativa', proximo_vencimento: daquiADias(30) }, { onConflict: 'empresa_id' });
    if (plano.error) throw plano.error;
    const festa = await criarEvento(empresa.id, talento, { data_evento: daquiADias(5), vagas_por_talento: [{ talento, vagas: 2, cache: 100 }] });
    const ci = await admin().from('convites_escala').insert([
      { evento_id: festa.id, profissional_id: dentro.profissional_id, talento, status: 'confirmado' },
      { evento_id: festa.id, profissional_id: fora.profissional_id, talento, status: 'pendente' },
    ]);
    if (ci.error) throw ci.error;

    await entrarComoEmpresa(page, empresa.email);
    for (const sub of ['A pagar', 'Previstos', 'Pagos']) {
      await page.goto('/proprietario/crm?aba=equipe');
      await page.getByRole('button', { name: sub, exact: true }).click();
      await expect(page.getByTestId('equipe-lista')).toContainText(dentro.nome);
      await expect(page.getByTestId('equipe-lista')).not.toContainText(fora.nome);
    }

    await page.goto('/proprietario/crm?aba=escalas');
    await expect(page.getByTestId('equipe-lista')).toContainText(dentro.nome);
    await page.getByTestId('acomp-ver-equipe').first().click();
    const p = page.getByTestId('participantes');
    await expect(p.getByTestId('participantes-confirmados')).toContainText(dentro.nome);
    await expect(p.getByTestId('participantes-pendentes')).toContainText(fora.nome);
    // sem telefone, PIX ou valores
    await expect(p).not.toContainText('98888');
    await expect(p).not.toContainText('R$');
  });
});
