import test from 'node:test';
import assert from 'node:assert/strict';
import { festaConcluida } from '../lib/festaConcluida.ts';

const f = (data_evento, hora_inicio, hora_fim) => ({ data_evento, hora_inicio, hora_fim });

test('dia anterior está concluída; dia futuro não', () => {
  assert.equal(festaConcluida(f('2026-12-17', '22:14:00', '18:00:00'), '2026-12-18', '01:00'), true);
  assert.equal(festaConcluida(f('2026-12-19', '10:00:00', '12:00:00'), '2026-12-18', '23:59'), false);
});
test('hoje: só depois da hora de fim', () => {
  assert.equal(festaConcluida(f('2026-12-18', '10:00:00', '12:00:00'), '2026-12-18', '11:59'), false);
  assert.equal(festaConcluida(f('2026-12-18', '10:00:00', '12:00:00'), '2026-12-18', '12:00'), true);
});
test('fim antes do início (passa da meia-noite) não encerra no mesmo dia', () => {
  assert.equal(festaConcluida(f('2026-12-18', '22:00:00', '02:00:00'), '2026-12-18', '23:30'), false);
  assert.equal(festaConcluida(f('2026-12-18', '22:00:00', '02:00:00'), '2026-12-19', '00:10'), true);
});
