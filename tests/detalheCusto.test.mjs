import test from 'node:test';
import assert from 'node:assert/strict';
import { margemDaFesta, detalheCusto, totalDoCliente } from '../lib/margem.ts';

const neg = (o = {}) => ({ id: 'n1', cliente_id: 'c1', titulo: 'Aniversário', status: 'realizado', valor: 750, nf_emitida: false, sinal_valor: 0, sinal_pago: false, saldo_pago: true, evento_id: 'e1', data_evento: '2026-12-17', etapa_desde: '2026-12-01', ...o });

test('detalhe soma equipe, despesas, imposto e depreciação e bate com o total do cliente', () => {
  const desp = [{ id: 'd1', negocio_id: 'n1', descricao: 'Bolo', valor: 40, data: null, categoria: 'material' }];
  const m = margemDaFesta(neg({ nf_emitida: true }), desp, { evento_id: 'e1', total: 200, qtd: 1, qtd_a_definir: 0 }, 8, 7);
  const d = detalheCusto([m]);
  assert.equal(d.festas.length, 1);
  assert.deepEqual(d.festas[0].itens.map(i => i.valor), [200, 40, 60, 52.5]);
  assert.equal(d.total, 352.5);
  assert.equal(d.total, totalDoCliente([m]).custo);
});

test('festa com custo incompleto aparece, mas fora do total; sem custo nem aparece', () => {
  const inc = margemDaFesta(neg({ id: 'n2' }), [], { evento_id: 'e2', total: 100, qtd: 1, qtd_a_definir: 0 }, null, null);
  const vazio = margemDaFesta(neg({ id: 'n3' }), [], undefined, null, null);
  const d = detalheCusto([inc, vazio]);
  assert.equal(d.festas.length, 1);
  assert.equal(d.festas[0].entra, false);
  assert.equal(d.total, 0);
});

test('festa futura não entra no detalhe', () => {
  const m = margemDaFesta(neg({ status: 'fechado' }), [], { evento_id: 'e1', total: 100, qtd: 1, qtd_a_definir: 0 }, null, 0);
  assert.equal(detalheCusto([m]).festas.length, 0);
});
