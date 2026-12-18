import test from 'node:test';
import assert from 'node:assert/strict';
import * as a from '../lib/atualizar.ts';

function ambiente(visivel = true) {
  const e = { visivel, cbIntervalo: null, cbVoltar: null, limpou: 0, desligou: 0 };
  e.amb = {
    visivel: () => e.visivel,
    aoVoltar: cb => { e.cbVoltar = cb; return () => { e.desligou++; }; },
    setIntervalo: cb => { e.cbIntervalo = cb; return 7; },
    limparIntervalo: id => { assert.equal(id, 7); e.limpou++; },
  };
  return e;
}
const esperar = () => new Promise(r => setTimeout(r, 5));

test('busca a cada intervalo com a tela visível', async () => {
  const e = ambiente(); let n = 0;
  a.criarAtualizador(() => { n++; }, e.amb);
  e.cbIntervalo(); await esperar();
  e.cbIntervalo(); await esperar();
  assert.equal(n, 2);
});
test('aba escondida não consulta o banco', async () => {
  const e = ambiente(false); let n = 0;
  a.criarAtualizador(() => { n++; }, e.amb);
  e.cbIntervalo(); e.cbVoltar(); await esperar();
  assert.equal(n, 0);
});
test('ao voltar para a aba busca na hora', async () => {
  const e = ambiente(); let n = 0;
  a.criarAtualizador(() => { n++; }, e.amb);
  e.cbVoltar(); await esperar();
  assert.equal(n, 1);
});
test('não empilha buscas enquanto a anterior não terminou', async () => {
  const e = ambiente(); let n = 0; let liberar;
  a.criarAtualizador(() => { n++; return new Promise(r => { liberar = r; }); }, e.amb);
  e.cbIntervalo(); e.cbIntervalo(); e.cbVoltar(); await esperar();
  assert.equal(n, 1);
  liberar(); await esperar();
  e.cbIntervalo(); await esperar();
  assert.equal(n, 2);
});
test('erro na busca não derruba a atualização seguinte', async () => {
  const e = ambiente(); let n = 0;
  a.criarAtualizador(() => { n++; if (n === 1) throw new Error('rede'); }, e.amb);
  e.cbIntervalo(); await esperar(); e.cbIntervalo(); await esperar();
  assert.equal(n, 2);
});
test('parar limpa o intervalo e o ouvinte', () => {
  const e = ambiente();
  const parar = a.criarAtualizador(() => {}, e.amb);
  parar();
  assert.equal(e.limpou, 1); assert.equal(e.desligou, 1);
});
test('endereço da aba do CRM (links antigos continuam valendo)', () => {
  assert.equal(a.abaParaEndereco('funil', 'servicos', 'resumo'), 'funil');
  assert.equal(a.abaParaEndereco('configuracao', 'assinatura', 'resumo'), 'assinatura');
  assert.equal(a.abaParaEndereco('financeiro', 'servicos', 'painel'), 'painel');
  assert.equal(a.abaParaEndereco('financeiro', 'servicos', 'resumo'), 'financeiro');
});
test('estado salvo: lê, grava e ignora storage quebrado', () => {
  const mem = new Map();
  const st = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.equal(a.lerSalvo('x', 'padrao', st), 'padrao');
  a.gravarSalvo('x', { f: 1 }, st);
  assert.deepEqual(a.lerSalvo('x', null, st), { f: 1 });
  mem.set('margenta:y', '{quebrado');
  assert.equal(a.lerSalvo('y', 'ok', st), 'ok');
  assert.equal(a.lerSalvo('z', 1, { getItem: () => { throw new Error('bloqueado'); } }), 1);
});
