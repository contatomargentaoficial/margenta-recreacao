import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

// O app importa sem extensão ('./utils'); o Node precisa de ajuda para achar o .ts.
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  try { return await next(spec, ctx); }
  catch (e) { if (e.code === 'ERR_MODULE_NOT_FOUND' && spec.startsWith('.')) return next(spec + '.ts', ctx); throw e; }
}`));
const { lembretesOrcamento, textoAvisoResposta, TEXTO_SEM_PIX } = await import('../lib/orcamento.ts');

const clientes = [{ id: 'c1', nome: 'Ana' }];
const neg = (o = {}) => ({ id: 'n1', cliente_id: 'c1', titulo: 'Festa da Bia', status: 'negociando', sinal_valor: 500, sinal_pago: false, ...o });
const aceito = [{ negocio_id: 'n1', resposta: 'aceito', resposta_recado: null }];

test('aceite em Negociando com sinal gera lembrete de cobrar sinal', () => {
  const l = lembretesOrcamento(clientes, [neg()], aceito);
  assert.equal(l.length, 1);
  assert.equal(l[0].tipo, 'sinal');
  assert.equal(l[0].chave, 'sinal-n1');
  assert.match(l[0].texto, /Cobrar o sinal de/);
});
test('sem sinal combinado mantém o lembrete antigo de combinar o sinal', () => {
  const l = lembretesOrcamento(clientes, [neg({ sinal_valor: 0 })], aceito);
  assert.equal(l[0].chave, 'orc-aceito-n1');
});
test('sinal já pago, festa fechada ou ajuste: não cobra pelo aceite', () => {
  assert.equal(lembretesOrcamento(clientes, [neg({ sinal_pago: true })], aceito)[0].chave, 'orc-aceito-n1');
  assert.equal(lembretesOrcamento(clientes, [neg({ status: 'fechado' })], aceito).length, 0);
  assert.equal(lembretesOrcamento(clientes, [neg()], [{ negocio_id: 'n1', resposta: 'ajuste', resposta_recado: 'x' }])[0].chave, 'orc-ajuste-n1');
});
test('textos de aviso', () => {
  assert.match(textoAvisoResposta('aceito', 'Ana', 'Festa').title, /Ana aceitou/);
  assert.match(textoAvisoResposta('ajuste', 'Ana', 'Festa').title, /pediu ajuste/);
  assert.match(TEXTO_SEM_PIX, /dados de pagamento do sinal/);
});
