import { test, expect, type Browser } from '@playwright/test';
import { comoUsuario, criarEmpresa, daquiADias, unico, admin } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

const PORTA = Number(process.env.E2E_PORTA ?? 3000);

async function visitante(browser: Browser) {
  const origin = `http://localhost:${PORTA}`;
  const ctx = await browser.newContext({
    locale: 'pt-BR',
    storageState: { cookies: [], origins: [{ origin, localStorage: [{ name: 'margenta-aviso-armazenamento', value: '1' }] }] },
  });
  return { ctx, page: await ctx.newPage() };
}

async function festa(empId: string, extra: Record<string, unknown>) {
  const { data: cli } = await admin().from('crm_clientes').insert({ empresa_id: empId, nome: unico('Rita'), telefone: '11944443333' }).select('id').single();
  const { data: neg } = await admin().from('crm_negocios').insert({ empresa_id: empId, cliente_id: cli!.id, titulo: 'Festa do Davi', ...extra }).select('id').single();
  return neg!.id as string;
}

test.describe('Pix da empresa e parcelas', () => {
  test('dono cadastra o Pix, divide o saldo em parcelas, cobra e marca paga', async ({ page }) => {
    const emp = await criarEmpresa();
    await festa(emp.id, { status: 'fechado', valor: 1000, sinal_valor: 200, data_evento: daquiADias(20) });
    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm?aba=cadastro');

    await page.locator('#pix-chave').fill('financeiro@empresa.com');
    await page.locator('#pix-nome').fill('Festa Viva Ltda');
    await page.locator('#pix-cidade').fill('Sao Paulo');
    await page.getByTestId('marca-salvar').click();
    await expect(page.getByText('Cadastro salvo.')).toBeVisible();
    expect((await admin().from('crm_pix').select('chave').eq('empresa_id', emp.id).single()).data?.chave).toBe('financeiro@empresa.com');

    await page.getByRole('button', { name: /^Funil/ }).click();
    await page.getByTestId('coluna-fechado').getByTestId('parcelas-abrir').click();
    const form = page.getByTestId('form-parcelas');
    await expect(form).toContainText('800,00');
    await form.locator('#parc-n').fill('2');
    await form.getByTestId('parcelas-gerar').click();
    await expect(form.getByTestId('parcela-nova')).toHaveCount(2);
    await form.getByLabel('Valor da parcela 2').fill('300');
    await form.getByTestId('parcelas-salvar').click();
    await expect(page.getByText('precisa ser igual ao saldo')).toBeVisible();
    await form.getByLabel('Valor da parcela 2').fill('400');
    await form.getByTestId('parcelas-salvar').click();
    await expect(form.getByTestId('parcela')).toHaveCount(2);

    const href = await form.getByRole('link', { name: 'Cobrar parcela 1' }).getAttribute('href');
    const texto = decodeURIComponent(href ?? '');
    expect(texto).toContain('wa.me/5511944443333');
    expect(texto).toContain('br.gov.bcb.pix');
    await expect(form.getByTestId('cobrar-sinal')).toBeVisible();

    await form.getByLabel('Parcela 1 paga').click();
    await expect.poll(async () => Number((await admin().from('crm_negocios').select('parcelas_pagas').eq('empresa_id', emp.id).single()).data?.parcelas_pagas)).toBe(400);
    await form.getByLabel('Parcela 2 paga').click();
    await expect.poll(async () => (await admin().from('crm_negocios').select('saldo_pago').eq('empresa_id', emp.id).single()).data?.saldo_pago).toBe(true);
  });

  test('cliente aceita o orçamento e vê o Pix do sinal da empresa', async ({ browser }) => {
    const emp = await criarEmpresa();
    const negId = await festa(emp.id, { status: 'orcamento', valor: 900, sinal_valor: 300 });
    await admin().from('crm_orcamentos').insert({ empresa_id: emp.id, negocio_id: negId, itens: [{ nome: 'Recreação', unidade: 'por festa', preco: 900, qtd: 1 }], total: 900 });
    const { data: o } = await admin().from('crm_orcamentos').select('token').eq('negocio_id', negId).single();
    const { ctx, page } = await visitante(browser);

    await page.goto(`/orcamento/${o!.token}`);
    await page.getByTestId('orcamento-aceitar').click();
    await expect(page.getByTestId('orcamento-aceito')).toBeVisible();
    await expect(page.getByTestId('orcamento-pix')).toHaveCount(0); // empresa ainda sem Pix
    await expect(page.getByTestId('orcamento-sem-pix')).toContainText('vai enviar os dados de pagamento do sinal');

    await admin().from('crm_pix').insert({ empresa_id: emp.id, chave: 'pix@empresa.com', nome: 'Empresa Teste', cidade: 'Sao Paulo' });
    await admin().from('crm_orcamentos').update({ resposta: null }).eq('negocio_id', negId);
    await page.goto(`/orcamento/${o!.token}`);
    await page.getByTestId('orcamento-aceitar').click();
    await expect(page.getByTestId('orcamento-pix')).toContainText('300,00');
    await expect(page.getByLabel('Pix copia e cola')).toHaveValue(/br\.gov\.bcb\.pix.*pix@empresa\.com/);
    await ctx.close();
  });

  test('outra empresa não vê o Pix nem as parcelas', async () => {
    const dona = await criarEmpresa();
    const outra = await criarEmpresa();
    const negId = await festa(dona.id, { status: 'fechado', valor: 500, sinal_valor: 100, data_evento: daquiADias(15) });
    await admin().from('crm_pix').insert({ empresa_id: dona.id, chave: 'x@y.com', nome: 'Dona', cidade: 'SP' });
    await admin().from('crm_parcelas').insert({ empresa_id: dona.id, negocio_id: negId, numero: 1, valor: 400, vence_em: '2030-01-01' });
    const o = await comoUsuario(outra.email);
    expect((await o.from('crm_pix').select('chave')).data).toEqual([]);
    expect((await o.from('crm_parcelas').select('id')).data).toEqual([]);
    expect((await o.rpc('parcelas_definir', { p_negocio: negId, p_parcelas: [] })).error).not.toBeNull();
    const d = await comoUsuario(dona.email);
    expect((await d.from('crm_parcelas').update({ pago_em: '2030-01-02' }).eq('negocio_id', negId)).error).not.toBeNull();
  });
});
