import { test, expect } from '@playwright/test';
import { SENHA, admin, comoUsuario, criarAdmin, criarEmpresa, emailUnico, gerarCNPJ, gerarCPF, unico } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';


// Endereço do CEP vem do ViaCEP: simulamos para o teste não depender da internet
const rotaCep = async (page: import('@playwright/test').Page) =>
  page.route('https://viacep.com.br/ws/01001000/json/', (r) =>
    r.fulfill({ json: { logradouro: 'Praça da Sé', bairro: 'Sé', localidade: 'São Paulo', uf: 'SP' } }));

test.describe('Dados da empresa (CPF/CNPJ + endereço)', () => {
  test('cadastro novo é simples e o popup do primeiro acesso pede o resto com consentimento', async ({ page }) => {
    await rotaCep(page);
    const email = emailUnico('empresa-dados');
    const empresa = unico('Festa Completa');
    await page.goto('/login/empresa?modo=cadastrar');
    await expect(page.locator('#documento')).toHaveCount(0); // nada de CNPJ/endereço no cadastro
    await page.locator('#nome').fill('Dona Completa');
    await page.locator('#empresa').fill(empresa);
    await page.locator('#email').fill(email);
    await page.locator('#senha').fill(SENHA);
    await page.locator('#senha2').fill(SENHA + 'x');
    await page.getByTestId('aceite-termos').check();
    await page.getByRole('button', { name: 'Criar conta grátis' }).click();
    await expect(page.getByText('As senhas não são iguais')).toBeVisible();
    await page.locator('#senha2').fill(SENHA);
    await page.getByRole('button', { name: 'Criar conta grátis' }).click();
    await expect(page).toHaveURL(/\/proprietario\/crm$/);

    // Popup do primeiro acesso: documento válido, endereço pelo CEP, Pix e consentimento
    const popup = page.getByTestId('completar-cadastro');
    await expect(popup).toBeVisible();
    const cnpj = gerarCNPJ();
    const cnpjErrado = cnpj.slice(0, 13) + String((Number(cnpj[13]) + 1) % 10); // dígito verificador errado
    await popup.locator('#documento').fill(cnpjErrado);
    await popup.locator('#cep').fill('01001000');
    await expect(popup.locator('#logradouro')).toHaveValue('Praça da Sé');
    await expect(popup.locator('#cidade')).toHaveValue('São Paulo');
    await popup.locator('#numero').fill('100');
    await popup.locator('#pix-chave').fill('pix@festa.com');
    await popup.locator('#pix-nome').fill('Festa Completa');
    await popup.locator('#pix-cidade').fill('Sao Paulo');
    await popup.getByTestId('consentimento-caixa').check();
    await popup.getByTestId('completar-salvar').click();
    await expect(popup.getByText('CNPJ inválido').first()).toBeVisible();

    await popup.locator('#documento').fill(cnpj);
    await popup.getByTestId('consentimento-caixa').uncheck();
    await popup.getByTestId('completar-salvar').click();
    await expect(popup.getByText('marque a caixa de consentimento')).toBeVisible();
    await popup.getByTestId('consentimento-caixa').check();
    await popup.getByTestId('completar-salvar').click();
    await expect(page.getByTestId('completar-cadastro')).toHaveCount(0);

    const { data: perfil } = await admin().from('perfis').select('id').eq('empresa_nome', empresa).single();
    const { data: dados } = await admin().from('empresa_dados').select('*').eq('empresa_id', perfil!.id).single();
    expect(dados).toMatchObject({ doc_tipo: 'cnpj', documento: cnpj, cep: '01001000', cidade: 'São Paulo', uf: 'SP', numero: '100' });
    expect(dados!.consentimento_em).toBeTruthy();
    expect(dados!.consentimento_versao).toBeTruthy();
    const { data: pix } = await admin().from('crm_pix').select('chave').eq('empresa_id', perfil!.id).single();
    expect(pix?.chave).toBe('pix@festa.com');
  });

  test('empresa sem cadastro vê o popup, completa com CPF e o popup some', async ({ page }) => {
    await rotaCep(page);
    const e = await criarEmpresa({ semCadastro: true });
    await entrarComoEmpresa(page, e.email);
    await page.goto('/proprietario/crm');
    const popup = page.getByTestId('completar-cadastro');
    await expect(popup).toBeVisible();
    await popup.getByText('CPF (pessoa física)').click();
    const cpf = gerarCPF();
    await popup.locator('#documento').fill(cpf);
    await popup.locator('#cep').fill('01001-000');
    await expect(popup.locator('#cidade')).toHaveValue('São Paulo');
    await popup.locator('#numero').fill('s/n');
    await popup.getByTestId('consentimento-caixa').check();
    await popup.getByTestId('completar-salvar').click();
    await expect(page.getByTestId('completar-cadastro')).toHaveCount(0);
    const { data } = await admin().from('empresa_dados').select('doc_tipo, documento, consentimento_versao').eq('empresa_id', e.id).single();
    expect(data).toMatchObject({ doc_tipo: 'cpf', documento: cpf });
    expect(data!.consentimento_versao).toBeTruthy();
  });

  test('"Preencher depois" fecha o popup e a empresa apaga os dados cadastrais pelo Cadastro', async ({ page }) => {
    const e = await criarEmpresa();
    await entrarComoEmpresa(page, e.email);
    await page.goto('/proprietario/crm?aba=cadastro');
    await expect(page.getByTestId('completar-cadastro')).toHaveCount(0); // já tem cadastro e consentimento
    await expect(page.getByTestId('consentimento-registro')).toContainText('Consentimento dado em');
    page.once('dialog', d => d.accept());
    await page.getByTestId('apagar-dados-cadastrais').click();
    await expect.poll(async () => (await admin().from('empresa_dados').select('empresa_id').eq('empresa_id', e.id)).data?.length).toBe(0);
    await expect(page.getByTestId('completar-cadastro')).toBeVisible(); // pede de novo
    await page.getByTestId('completar-depois').click();
    await expect(page.getByTestId('completar-cadastro')).toHaveCount(0);
  });

  test('CPF/CNPJ é privado: outra empresa e recreador não leem; admin vê a cidade no painel', async ({ page }) => {
    const a = await criarEmpresa({ semCadastro: true });
    const b = await criarEmpresa({ semCadastro: true });
    const cnpjA = gerarCNPJ();
    const { error: erroA } = await admin().from('empresa_dados').insert({
      empresa_id: a.id, doc_tipo: 'cnpj', documento: cnpjA, cep: '01001000',
      logradouro: 'Praça da Sé', numero: '1', bairro: 'Sé', cidade: 'Campinas', uf: 'SP',
    });
    expect(erroA).toBeNull();
    const comoB = await comoUsuario(b.email);
    const { data: deB } = await comoB.from('empresa_dados').select('*').eq('empresa_id', a.id);
    expect(deB).toEqual([]);
    // Ninguém escreve direto na tabela (só pela função que valida)
    const { error: erroEscrita } = await comoB.from('empresa_dados').insert({
      empresa_id: b.id, doc_tipo: 'cpf', documento: gerarCPF(), cep: '01001000', logradouro: 'x', numero: '1', cidade: 'x', uf: 'SP' });
    expect(erroEscrita).not.toBeNull();
    // Documento inválido é recusado também no servidor
    const { error: invalido } = await comoB.rpc('salvar_dados_empresa', {
      p_doc_tipo: 'cpf', p_documento: '11111111111', p_cep: '01001000', p_logradouro: 'x', p_numero: '1',
      p_complemento: '', p_bairro: '', p_cidade: 'x', p_uf: 'SP' });
    expect(invalido?.message).toMatch(/DOCUMENTO_INVALIDO/);
    // Mesmo documento em duas contas: recusado
    const { error: duplicado } = await comoB.rpc('salvar_dados_empresa', {
      p_doc_tipo: 'cnpj', p_documento: cnpjA, p_cep: '01001000', p_logradouro: 'x', p_numero: '1',
      p_complemento: '', p_bairro: '', p_cidade: 'x', p_uf: 'SP' });
    expect(duplicado?.message).toMatch(/DOCUMENTO_JA_CADASTRADO/);

    const adm = await criarAdmin();
    await entrarComoEmpresa(page, adm.email);
    await page.goto('/admin');
    await expect(page.getByTestId('admin-dados-empresa').filter({ hasText: 'Campinas/SP' })).toBeVisible();
  });
});
