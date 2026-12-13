import { test, expect } from '@playwright/test';
import { SENHA, admin, comoUsuario, criarAdmin, criarEmpresa, emailUnico, unico } from '../helpers/banco';
import { entrarComoEmpresa } from '../helpers/telas';

const CNPJ_OK = '11.222.333/0001-81';
const CPF_OK = '529.982.247-25';

// Endereço do CEP vem do ViaCEP: simulamos para o teste não depender da internet
const rotaCep = async (page: import('@playwright/test').Page) =>
  page.route('https://viacep.com.br/ws/01001000/json/', (r) =>
    r.fulfill({ json: { logradouro: 'Praça da Sé', bairro: 'Sé', localidade: 'São Paulo', uf: 'SP' } }));

test.describe('Dados da empresa (CPF/CNPJ + endereço)', () => {
  test('cadastro novo exige documento válido e preenche o endereço pelo CEP', async ({ page }) => {
    await rotaCep(page);
    const email = emailUnico('empresa-dados');
    const empresa = unico('Festa Completa');
    await page.goto('/login/empresa?modo=cadastrar');
    await page.locator('#nome').fill('Dona Completa');
    await page.locator('#empresa').fill(empresa);
    await page.locator('#documento').fill('11.222.333/0001-80'); // dígito errado
    await page.locator('#cep').fill('01001000');
    await expect(page.locator('#logradouro')).toHaveValue('Praça da Sé');
    await expect(page.locator('#cidade')).toHaveValue('São Paulo');
    await expect(page.locator('#uf')).toHaveValue('SP');
    await page.locator('#numero').fill('100');
    await page.locator('#email').fill(email);
    await page.locator('#senha').fill(SENHA);
    await page.getByTestId('aceite-termos').check();
    await page.getByRole('button', { name: 'Criar conta grátis' }).click();
    await expect(page.getByText('CNPJ inválido').first()).toBeVisible();
    await expect(page).toHaveURL(/login\/empresa/);

    await page.locator('#documento').fill(CNPJ_OK);
    await page.getByRole('button', { name: 'Criar conta grátis' }).click();
    await expect(page).toHaveURL(/\/proprietario$/);

    const { data: perfil } = await admin().from('perfis').select('id').eq('empresa_nome', empresa).single();
    const { data: dados } = await admin().from('empresa_dados').select('*').eq('empresa_id', perfil!.id).single();
    expect(dados).toMatchObject({ doc_tipo: 'cnpj', documento: '11222333000181', cep: '01001000', cidade: 'São Paulo', uf: 'SP', numero: '100' });
    // Cadastro completo: sem aviso
    await expect(page.getByTestId('completar-cadastro')).toHaveCount(0);
  });

  test('empresa antiga vê o aviso, completa com CPF e o aviso some', async ({ page }) => {
    await rotaCep(page);
    const e = await criarEmpresa();
    await entrarComoEmpresa(page, e.email);
    await expect(page.getByTestId('completar-cadastro')).toBeVisible();
    await page.getByRole('button', { name: 'Completar agora' }).click();
    await page.getByText('CPF (pessoa física)').click();
    await page.locator('#documento').fill(CPF_OK);
    await page.locator('#cep').fill('01001-000');
    await expect(page.locator('#cidade')).toHaveValue('São Paulo');
    await page.locator('#numero').fill('s/n');
    await page.getByRole('button', { name: 'Salvar cadastro' }).click();
    await expect(page.getByTestId('completar-cadastro')).toHaveCount(0);
    const { data } = await admin().from('empresa_dados').select('doc_tipo, documento').eq('empresa_id', e.id).single();
    expect(data).toEqual({ doc_tipo: 'cpf', documento: '52998224725' });
  });

  test('CPF/CNPJ é privado: outra empresa e recreador não leem; admin vê a cidade no painel', async ({ page }) => {
    const a = await criarEmpresa();
    const b = await criarEmpresa();
    await admin().from('empresa_dados').insert({
      empresa_id: a.id, doc_tipo: 'cnpj', documento: '11222333000181', cep: '01001000',
      logradouro: 'Praça da Sé', numero: '1', bairro: 'Sé', cidade: 'Campinas', uf: 'SP',
    });
    const comoB = await comoUsuario(b.email);
    const { data: deB } = await comoB.from('empresa_dados').select('*').eq('empresa_id', a.id);
    expect(deB).toEqual([]);
    // Ninguém escreve direto na tabela (só pela função que valida)
    const { error: erroEscrita } = await comoB.from('empresa_dados').insert({
      empresa_id: b.id, doc_tipo: 'cpf', documento: '52998224725', cep: '01001000', logradouro: 'x', numero: '1', cidade: 'x', uf: 'SP' });
    expect(erroEscrita).not.toBeNull();
    // Documento inválido é recusado também no servidor
    const { error: invalido } = await comoB.rpc('salvar_dados_empresa', {
      p_doc_tipo: 'cpf', p_documento: '11111111111', p_cep: '01001000', p_logradouro: 'x', p_numero: '1',
      p_complemento: '', p_bairro: '', p_cidade: 'x', p_uf: 'SP' });
    expect(invalido?.message).toMatch(/DOCUMENTO_INVALIDO/);
    // Mesmo documento em duas contas: recusado
    const { error: duplicado } = await comoB.rpc('salvar_dados_empresa', {
      p_doc_tipo: 'cnpj', p_documento: '11222333000181', p_cep: '01001000', p_logradouro: 'x', p_numero: '1',
      p_complemento: '', p_bairro: '', p_cidade: 'x', p_uf: 'SP' });
    expect(duplicado?.message).toMatch(/DOCUMENTO_JA_CADASTRADO/);

    const adm = await criarAdmin();
    await entrarComoEmpresa(page, adm.email);
    await page.goto('/admin');
    await expect(page.getByTestId('admin-dados-empresa').filter({ hasText: 'Campinas/SP' })).toBeVisible();
  });
});
