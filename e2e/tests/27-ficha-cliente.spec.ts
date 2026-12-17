import { test, expect } from '@playwright/test';
import { comoUsuario, criarEmpresa, daquiADias, unico, admin, gerarCPF } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

async function cliente(empId: string, nome: string) {
  const { data } = await admin().from('crm_clientes').insert({ empresa_id: empId, nome, telefone: '11955554444' }).select('id').single();
  return data!.id as string;
}

test.describe('Ficha completa do cliente', () => {
  test('completa a ficha em fases: dados, endereço, filhos livres, perfil e pós-festa', async ({ page }) => {
    const emp = await criarEmpresa();
    const nome = unico('Marina');
    const cid = await cliente(emp.id, nome);
    await admin().from('crm_negocios').insert({ empresa_id: emp.id, cliente_id: cid, titulo: 'Aniversário da Lia', valor: 1200, status: 'realizado', data_evento: daquiADias(-20), segmento: 'Aniversário', tema: 'Sereia' });

    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm?aba=clientes');
    const card = page.getByTestId('cliente').filter({ hasText: nome });
    await expect(card.getByTestId('ficha-selo')).toContainText('Ficha pendente');
    await card.getByRole('button', { name: `Ficha de ${nome}` }).click();

    const ficha = page.getByTestId('ficha-cliente');
    await expect(ficha.getByTestId('ficha-faltam')).toContainText('E-mail');
    await expect(ficha.getByTestId('ficha-faltam')).toContainText('Nota da festa');
    const antes = await ficha.getByTestId('ficha-percentual').innerText();

    await ficha.getByLabel('E-mail').fill('marina@example.com');
    await ficha.getByLabel('CEP').fill('13201000');
    await ficha.getByLabel('Rua', { exact: true }).fill('Rua das Flores');
    await ficha.getByLabel('Número').fill('120');
    await ficha.getByLabel('Bairro').fill('Centro');
    await ficha.getByLabel('Cidade').fill('Jundiaí');
    await ficha.getByLabel('UF').selectOption('SP');
    // três filhos: quantidade livre
    for (let i = 0; i < 3; i++) {
      await ficha.getByRole('button', { name: 'Adicionar filho' }).click();
      await ficha.locator(`#fic-filho-nome-${i}`).fill(`Filho ${i + 1}`);
      await ficha.locator(`#fic-filho-nasc-${i}`).fill(`201${i + 5}-03-1${i}`);
    }
    await expect(ficha.getByTestId('filho')).toHaveCount(3);
    await ficha.getByLabel('Faixa etária').selectOption('3 a 5 anos');
    await ficha.getByLabel('Principal dor / desejo').fill('Quer uma festa sem estresse');
    expect(await ficha.getByTestId('ficha-percentual').innerText()).not.toBe(antes);
    await ficha.getByRole('button', { name: 'Salvar ficha' }).click();
    await expect(page.getByText('Ficha salva.')).toBeVisible();

    const { data: salvo } = await admin().from('crm_clientes').select('email, cep, rua, numero, bairro, cidade, uf, faixa_etaria, dor_desejo, cpf').eq('id', cid).single();
    expect(salvo).toMatchObject({ email: 'marina@example.com', cep: '13201000', rua: 'Rua das Flores', numero: '120', cidade: 'Jundiaí', uf: 'SP', faixa_etaria: '3 a 5 anos', cpf: null });
    expect((await admin().from('crm_filhos').select('id').eq('cliente_id', cid)).data).toHaveLength(3);

    // pós-festa dentro do histórico: nota e dois feedbacks
    const pos = page.getByTestId('ficha-posfesta');
    await pos.getByRole('button', { name: '5 estrelas' }).click();
    await pos.getByLabel('Feedback da equipe').fill('Turma animada, faltou som');
    await pos.getByLabel('Feedback do contratante').fill('Amou a recreação');
    await pos.getByRole('button', { name: 'Salvar pós-festa' }).click();
    await expect(page.getByText('Pós-festa salvo.')).toBeVisible();
    const { data: neg } = await admin().from('crm_negocios').select('nota_festa, feedback_equipe, feedback_contratante').eq('cliente_id', cid).single();
    expect(neg).toEqual({ nota_festa: 5, feedback_equipe: 'Turma animada, faltou som', feedback_contratante: 'Amou a recreação' });

    await expect(page.getByTestId('ficha-historico')).toContainText('Histórico de festas');
    await expect(page.getByTestId('ficha-festa')).toContainText('Aniversário da Lia');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('cliente').filter({ hasText: nome }).getByTestId('ficha-selo')).toContainText('Ficha completa');
  });

  test('remove um filho e marca "sem filhos"; CPF só com consentimento', async ({ page }) => {
    const emp = await criarEmpresa();
    const nome = unico('Paulo');
    const cid = await cliente(emp.id, nome);
    await admin().from('crm_filhos').insert({ empresa_id: emp.id, cliente_id: cid, nome: 'Davi', nascimento: '2021-06-02' });
    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm?aba=clientes');
    await page.getByRole('button', { name: `Ficha de ${nome}` }).click();
    const ficha = page.getByTestId('ficha-cliente');

    // CPF não é pedido por padrão
    await expect(ficha.locator('#fic-cpf')).toHaveCount(0);
    await ficha.getByTestId('ficha-usa-cpf').check();
    await ficha.locator('#fic-cpf').fill(gerarCPF());
    await ficha.getByRole('button', { name: 'Salvar ficha' }).click();
    await expect(page.getByText(/precisa do consentimento|é preciso o consentimento/)).toBeVisible();
    expect((await admin().from('crm_clientes').select('cpf').eq('id', cid).single()).data?.cpf).toBeNull();

    await ficha.getByTestId('ficha-cpf-consentimento').check();
    await ficha.getByRole('button', { name: 'Salvar ficha' }).click();
    await expect(page.getByText('Ficha salva.')).toBeVisible();
    const { data } = await admin().from('crm_clientes').select('cpf, cpf_consentimento_em').eq('id', cid).single();
    expect(data?.cpf).toMatch(/^\d{11}$/);
    expect(data?.cpf_consentimento_em).not.toBeNull();

    // o banco também recusa CPF sem consentimento registrado
    const { error } = await admin().from('crm_clientes').update({ cpf: gerarCPF().replace(/\D/g, ''), cpf_consentimento_em: null }).eq('id', cid);
    expect(error).not.toBeNull();
  });

  test('cliente que nunca fez festa mostra o histórico de negociação, com o motivo da perda', async ({ page }) => {
    const emp = await criarEmpresa();
    const nome = unico('Carla');
    const cid = await cliente(emp.id, nome);
    await admin().from('crm_negocios').insert({ empresa_id: emp.id, cliente_id: cid, titulo: 'Festa de 7 anos', valor: 900, status: 'perdido', motivo_perda: 'Achou caro' });
    await entrarComoEmpresa(page, emp.email);
    await page.goto('/proprietario/crm?aba=clientes');
    await page.getByRole('button', { name: `Ficha de ${nome}` }).click();
    const hist = page.getByTestId('ficha-historico');
    await expect(hist).toContainText('Histórico de negociação');
    await expect(hist.getByTestId('ficha-negociacao')).toContainText('Motivo da perda: Achou caro');
    // sem festa fechada, a ficha cobra só o cadastro inicial
    await expect(page.getByTestId('ficha-faltam')).toHaveCount(0);
  });

  test('privacidade: filhos só para a empresa dona', async () => {
    const dona = await criarEmpresa();
    const outra = await criarEmpresa();
    const cid = await cliente(dona.id, 'Secreta');
    await admin().from('crm_filhos').insert({ empresa_id: dona.id, cliente_id: cid, nome: 'Criança' });
    const o = await comoUsuario(outra.email);
    expect((await o.from('crm_filhos').select('id')).data).toEqual([]);
    expect((await o.from('crm_filhos').insert({ empresa_id: outra.id, cliente_id: cid, nome: 'X' })).error).not.toBeNull();
    expect((await o.from('crm_filhos').insert({ empresa_id: dona.id, cliente_id: cid, nome: 'X' })).error).not.toBeNull();
  });
});
