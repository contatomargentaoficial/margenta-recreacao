/** Foto e documentos do recreador: privacidade, conferência do admin e selo. */
import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { admin, comoUsuario, criarAdmin, criarEmpresa, criarRecreador, criarTalento } from '../helpers/banco';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

async function enviar(email: string, userId: string, tipo: string) {
  const c = await comoUsuario(email);
  const path = `${userId}/${randomUUID()}.png`;
  const up = await c.storage.from('documentos-recreador').upload(path, PNG, { contentType: 'image/png' });
  expect(up.error).toBeNull();
  const r = await c.rpc('enviar_documento', { p_tipo: tipo, p_path: path });
  expect(r.error).toBeNull();
  return path;
}

test.describe('Foto e documentos do recreador', () => {
  test('documento é privado, 3 aprovados dão o selo e reenviar tira o selo', async () => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    await admin().from('assinaturas').update({ status: 'ativa' }).eq('empresa_id', empresa.id);
    const r = await criarRecreador({ talentos: [talento], disponivel_rede: true });
    const adm = await criarAdmin();
    const ca = await comoUsuario(adm.email);

    const path = await enviar(r.email, r.user_id, 'doc_frente');
    await enviar(r.email, r.user_id, 'doc_verso');
    await enviar(r.email, r.user_id, 'cpf');

    // empresa não abre o arquivo; admin e dono abrem
    const ce = await comoUsuario(empresa.email);
    expect((await ce.storage.from('documentos-recreador').download(path)).error).not.toBeNull();
    expect((await ca.storage.from('documentos-recreador').download(path)).error).toBeNull();
    expect((await (await comoUsuario(r.email)).storage.from('documentos-recreador').download(path)).error).toBeNull();

    // não grava na pasta de outra pessoa nem pela função
    const outro = await comoUsuario(r.email);
    expect((await outro.rpc('enviar_documento', { p_tipo: 'cpf', p_path: `${randomUUID()}/${randomUUID()}.png` })).error?.message).toContain('ARQUIVO_INVALIDO');

    // empresa e recreador não conferem
    const lista = (await ca.rpc('admin_listar_documentos')).data as { user_id: string; documentos: { id: string }[] }[];
    const meus = lista.find(x => x.user_id === r.user_id)!;
    expect((await ce.rpc('admin_conferir_documento', { p_id: meus.documentos[0].id, p_aprovar: true, p_motivo: '' })).error).not.toBeNull();
    expect((await outro.rpc('admin_conferir_documento', { p_id: meus.documentos[0].id, p_aprovar: true, p_motivo: '' })).error).not.toBeNull();

    // recusar exige motivo
    expect((await ca.rpc('admin_conferir_documento', { p_id: meus.documentos[0].id, p_aprovar: false, p_motivo: '' })).error?.message).toContain('MOTIVO_OBRIGATORIO');

    for (const d of meus.documentos) expect((await ca.rpc('admin_conferir_documento', { p_id: d.id, p_aprovar: true, p_motivo: '' })).error).toBeNull();
    const perfil = (await ce.rpc('perfil_recreador', { p_prof: r.profissional_id })).data;
    expect(perfil.verificado).toBe(true);
    expect(JSON.stringify(perfil)).not.toContain(path);

    // reenviar um documento volta para conferência e tira o selo
    await enviar(r.email, r.user_id, 'cpf');
    expect((await ce.rpc('perfil_recreador', { p_prof: r.profissional_id })).data.verificado).toBe(false);
  });

  test('foto aparece no perfil para a empresa e só entra na própria pasta', async () => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    await admin().from('assinaturas').update({ status: 'ativa' }).eq('empresa_id', empresa.id);
    const r = await criarRecreador({ talentos: [talento], disponivel_rede: true });
    const c = await comoUsuario(r.email);
    const path = `${r.user_id}/${randomUUID()}.png`;
    expect((await c.storage.from('fotos-recreador').upload(path, PNG, { contentType: 'image/png' })).error).toBeNull();
    expect((await c.storage.from('fotos-recreador').upload(`${randomUUID()}/${randomUUID()}.png`, PNG, { contentType: 'image/png' })).error).not.toBeNull();
    expect((await c.rpc('salvar_foto', { p_path: path })).error).toBeNull();
    const perfil = (await (await comoUsuario(empresa.email)).rpc('perfil_recreador', { p_prof: r.profissional_id })).data;
    expect(perfil.foto).toBe(path);
  });

  test('com CNH o CPF não é exigido; com RG é', async () => {
    const talento = await criarTalento();
    const empresa = await criarEmpresa();
    await admin().from('assinaturas').update({ status: 'ativa' }).eq('empresa_id', empresa.id);
    const r = await criarRecreador({ talentos: [talento], disponivel_rede: true });
    const adm = await criarAdmin();
    const ca = await comoUsuario(adm.email);
    const ce = await comoUsuario(empresa.email);
    const c = await comoUsuario(r.email);

    expect((await c.rpc('definir_modelo_documento', { p_modelo: 'xx' })).error).not.toBeNull();
    expect((await c.rpc('definir_modelo_documento', { p_modelo: 'cnh' })).error).toBeNull();
    await enviar(r.email, r.user_id, 'doc_frente');
    await enviar(r.email, r.user_id, 'doc_verso');
    const lista = (await ca.rpc('admin_listar_documentos')).data as { user_id: string; modelo: string; documentos: { id: string; tipo: string }[] }[];
    const meus = lista.find(x => x.user_id === r.user_id)!;
    expect(meus.modelo).toBe('cnh');
    for (const d of meus.documentos) expect((await ca.rpc('admin_conferir_documento', { p_id: d.id, p_aprovar: true, p_motivo: '' })).error).toBeNull();
    expect((await ce.rpc('perfil_recreador', { p_prof: r.profissional_id })).data.verificado).toBe(true);

    // trocar para RG sem CPF aprovado tira o selo; enviar e aprovar o CPF devolve
    expect((await c.rpc('definir_modelo_documento', { p_modelo: 'rg' })).error).toBeNull();
    expect((await ce.rpc('perfil_recreador', { p_prof: r.profissional_id })).data.verificado).toBe(false);
    await enviar(r.email, r.user_id, 'cpf');
    const depois = (await ca.rpc('admin_listar_documentos')).data as typeof lista;
    const cpf = depois.find(x => x.user_id === r.user_id)!.documentos.find(d => d.tipo === 'cpf')!;
    expect((await ca.rpc('admin_conferir_documento', { p_id: cpf.id, p_aprovar: true, p_motivo: '' })).error).toBeNull();
    expect((await ce.rpc('perfil_recreador', { p_prof: r.profissional_id })).data.verificado).toBe(true);
  });
});
