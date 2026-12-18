import test from 'node:test';
import assert from 'node:assert/strict';
import * as p from '../lib/formularioPerfil.ts';

test('perfil por segmento', () => {
  for (const s of ['Aniversário', 'Buffet Infantil', 'Dia das Crianças', 'Colônia de Férias', 'Escola', null, '']) assert.equal(p.perfilFesta(s), 'infantil', String(s));
  for (const s of ['Casamento', 'Formatura', 'Evento Corporativo', 'Churrasco', 'Chá de Bebê', 'Outro']) assert.equal(p.perfilFesta(s), 'geral', s);
});
test('filhos só em festa infantil e não com faixa Adultos', () => {
  assert.equal(p.mostraFilhos('Aniversário', '3 a 5 anos'), true);
  assert.equal(p.mostraFilhos('Aniversário', 'Adultos'), false);
  assert.equal(p.mostraFilhos('Casamento', ''), false);
});
test('rótulos de quantidade', () => {
  assert.equal(p.rotuloQuantidade('Aniversário'), 'Quantas crianças?');
  assert.equal(p.rotuloQuantidade('Casamento'), 'Quantas pessoas, aproximadamente?');
  assert.equal(p.rotuloQuantidade('Aniversário', 'Adultos'), 'Quantas pessoas, aproximadamente?');
  assert.equal(p.textoQuantidade(25, 'Formatura'), '25 pessoas');
  assert.equal(p.textoQuantidade(1, 'Escola'), '1 criança');
  assert.equal(p.textoQuantidade(1, 'Casamento'), '1 pessoa');
});
test('textos não falam de filhos/crianças fora da festa infantil', () => {
  for (const t of [p.avisoDados('Casamento', '', 'X'), p.itensDoFormulario('Casamento'), p.descricaoColeta('Casamento'), p.placeholderImportante('Casamento')]) {
    assert.doesNotMatch(t.replace('Sem campos de filhos.', ''), /filho|crian|aniversário/i);
  }
  assert.match(p.avisoDados('Aniversário', '3 a 5 anos', 'X'), /filhos/);
  assert.equal(p.rotuloHomenageado('Casamento'), 'Quem são os noivos?');
});
test('valores iniciais e só mudanças', () => {
  const ini = p.valoresIniciais({ local: 'Rua A, 1', horario: '14:00:00', tema: 'Frozen', criancas: 25, idade: '3 a 5 anos' });
  assert.deepEqual(ini, { local: 'Rua A, 1', horario: '14:00', horario_fim: '', tema: 'Frozen', homenageado: '', criancas: '25', faixa_etaria: '3 a 5 anos' });
  assert.deepEqual(p.soMudancas({ ...ini, tema: 'Patrulha', homenageado: ' Lia ' }, ini), { tema: 'Patrulha', homenageado: 'Lia' });
  assert.deepEqual(p.soMudancas(p.valoresIniciais(null), p.valoresIniciais(null)), {});
});
