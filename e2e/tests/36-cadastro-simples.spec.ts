import { test, expect } from '@playwright/test';
import { SENHA, admin, comoUsuario, criarEmpresa, emailUnico, gerarCPF, unico } from '../helpers/banco';

/** Conta que entrou com Google: nasce sem perfil (handle_new_user só cria perfil quando há tipo no cadastro). */
async function contaGoogle(provedor = 'google') {
  const email = emailUnico('google');
  const { data, error } = await admin().auth.admin.createUser({
    email, password: SENHA, email_confirm: true,
    app_metadata: { provider: provedor, providers: [provedor] },
    user_metadata: { full_name: 'Gabi Google' },
  });
  if (error) throw error;
  return { id: data.user.id, email };
}

test.describe('Cadastro simples, Google e consentimento', () => {
  test('conta Google sem perfil cria a empresa só com o nome e fica em teste grátis', async () => {
    const g = await contaGoogle();
    const { data: antes } = await admin().from('perfis').select('id').eq('id', g.id);
    expect(antes).toHaveLength(0);

    const c = await comoUsuario(g.email);
    const empresa = unico('Festa Google');
    const { error: semAceite } = await c.rpc('criar_perfil_empresa_google', { p_nome: 'Gabi', p_empresa_nome: empresa, p_aceite_versao: '' });
    expect(semAceite?.message).toMatch(/ACEITE_OBRIGATORIO/);
    const { error } = await c.rpc('criar_perfil_empresa_google', { p_nome: 'Gabi', p_empresa_nome: empresa, p_aceite_versao: '2026-12-v2' });
    expect(error).toBeNull();

    const { data: perfil } = await admin().from('perfis').select('tipo, nome, empresa_nome, aceite_termos_em, aceite_termos_versao').eq('id', g.id).single();
    expect(perfil).toMatchObject({ tipo: 'proprietario', nome: 'Gabi', empresa_nome: empresa, aceite_termos_versao: '2026-12-v2' });
    expect(perfil!.aceite_termos_em).toBeTruthy();
    const { data: plano } = await admin().from('assinaturas').select('status, eventos_criados').eq('empresa_id', g.id).single();
    expect(plano).toMatchObject({ status: 'teste', eventos_criados: 0 });

    // Segunda vez: já tem perfil
    const { error: de_novo } = await c.rpc('criar_perfil_empresa_google', { p_nome: 'Gabi', p_empresa_nome: empresa, p_aceite_versao: 'x' });
    expect(de_novo?.message).toMatch(/PERFIL_JA_EXISTE/);
  });

  test('conta que não é do Google não cria perfil por essa função', async () => {
    const g = await contaGoogle('email');
    const c = await comoUsuario(g.email);
    const { error } = await c.rpc('criar_perfil_empresa_google', { p_nome: 'X', p_empresa_nome: 'Empresa X', p_aceite_versao: 'v' });
    expect(error?.message).toMatch(/SO_GOOGLE/);
    const { data } = await admin().from('perfis').select('id').eq('id', g.id);
    expect(data).toHaveLength(0);
  });

  test('consentimento guarda data e versão; mesma versão não muda a data; só a própria empresa chama', async () => {
    const e = await criarEmpresa({ semCadastro: true });
    const c = await comoUsuario(e.email);
    const { error: semDados } = await c.rpc('registrar_consentimento_empresa', { p_versao: 'v1' });
    expect(semDados?.message).toMatch(/SEM_DADOS_CADASTRAIS/);
    const dados = { p_doc_tipo: 'cpf', p_documento: gerarCPF(), p_cep: '01001000', p_logradouro: 'Praça da Sé', p_numero: '1', p_complemento: '', p_bairro: 'Sé', p_cidade: 'São Paulo', p_uf: 'SP' };
    const { error: semConsent } = await c.rpc('salvar_cadastro_empresa', { ...dados, p_consentimento_versao: '' });
    expect(semConsent?.message).toMatch(/CONSENTIMENTO_OBRIGATORIO/);
    const { error } = await c.rpc('salvar_cadastro_empresa', { ...dados, p_consentimento_versao: '2026-12-d1' });
    expect(error).toBeNull();
    const { data: um } = await admin().from('empresa_dados').select('consentimento_em, consentimento_versao').eq('empresa_id', e.id).single();
    expect(um!.consentimento_versao).toBe('2026-12-d1');
    await c.rpc('salvar_cadastro_empresa', { ...dados, p_consentimento_versao: '2026-12-d1' });
    const { data: dois } = await admin().from('empresa_dados').select('consentimento_em').eq('empresa_id', e.id).single();
    expect(dois!.consentimento_em).toBe(um!.consentimento_em);
    // Texto novo = novo aceite com data nova
    await c.rpc('registrar_consentimento_empresa', { p_versao: '2027-01-d2' });
    const { data: tres } = await admin().from('empresa_dados').select('consentimento_em, consentimento_versao').eq('empresa_id', e.id).single();
    expect(tres!.consentimento_versao).toBe('2027-01-d2');
    expect(new Date(tres!.consentimento_em).getTime()).toBeGreaterThanOrEqual(new Date(um!.consentimento_em).getTime());

    // Baixar meus dados inclui o consentimento
    const { data: meus } = await c.rpc('meus_dados');
    expect((meus as { dados_empresa: { consentimento_versao: string } }).dados_empresa.consentimento_versao).toBe('2027-01-d2');

    // Apagar os dados cadastrais: some a linha, a conta continua
    const { error: apagar } = await c.rpc('apagar_dados_empresa');
    expect(apagar).toBeNull();
    expect((await admin().from('empresa_dados').select('empresa_id').eq('empresa_id', e.id)).data).toHaveLength(0);
    expect((await admin().from('perfis').select('id').eq('id', e.id)).data).toHaveLength(1);
  });

  test('a página de entrada da empresa oferece o botão do Google', async ({ page }) => {
    await page.goto('/login/empresa');
    await expect(page.getByTestId('entrar-google')).toContainText('Entrar com Google');
    await page.goto('/login/empresa?modo=cadastrar');
    await expect(page.getByTestId('entrar-google')).toContainText('Cadastrar com Google');
    await expect(page.locator('#senha2')).toBeVisible();
    // Recreador não ganha o botão
    await page.goto('/login/recreador');
    await expect(page.getByTestId('entrar-google')).toHaveCount(0);
  });
});
