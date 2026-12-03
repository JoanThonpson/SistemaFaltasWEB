'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { dataValida, horarioValido, hoje, diasAtras } = require('../src/utils/datas');

test('dataValida: aceita datas reais e recusa as que não existem', () => {
  assert.equal(dataValida('2026-11-30', 'data'), '2026-11-30');
  assert.equal(dataValida(undefined, 'data'), null);
  assert.throws(() => dataValida('2026-02-30', 'data'), /AAAA-MM-DD/);
  assert.throws(() => dataValida('2026-13-45', 'data'), /AAAA-MM-DD/);
  assert.throws(() => dataValida('30/11/2026', 'data'), /AAAA-MM-DD/);
});

test('horarioValido: aceita HH:MM e recusa o resto', () => {
  assert.equal(horarioValido('07:30', 'h'), '07:30');
  assert.equal(horarioValido('', 'h'), null);
  assert.throws(() => horarioValido('24:00', 'h'), /HH:MM/);
  assert.throws(() => horarioValido('7:30', 'h'), /HH:MM/);
});

test('hoje: vem no formato AAAA-MM-DD', () => {
  assert.match(hoje(), /^\d{4}-\d{2}-\d{2}$/);
});

test('diasAtras: 0 é hoje e 30 é anterior', () => {
  assert.equal(diasAtras(0), hoje());
  assert.ok(diasAtras(30) < hoje());
  assert.match(diasAtras(30), /^\d{4}-\d{2}-\d{2}$/);
});
