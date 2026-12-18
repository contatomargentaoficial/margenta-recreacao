import test from 'node:test';
import assert from 'node:assert/strict';
import { agruparParticipantes } from '../lib/participantes.ts';

const l = (id, status) => ({ convite_id: id, status, nome: id, especialidades: null, da_minha_equipe: false });

test('separa confirmados, sem resposta e quem saiu', () => {
  const g = agruparParticipantes([l('a', 'confirmado'), l('b', 'pendente'), l('c', 'recusado'), l('d', 'desistiu'), l('e', 'removido')]);
  assert.deepEqual(g.confirmados.map(x => x.convite_id), ['a']);
  assert.deepEqual(g.pendentes.map(x => x.convite_id), ['b']);
  assert.deepEqual(g.sairam.map(x => x.convite_id), ['c', 'd', 'e']);
});
