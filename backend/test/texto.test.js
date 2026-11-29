'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { nomeValido } = require('../src/utils/texto');

test('nomeValido: aceita um nome com acento e limpa os espaços', () => {
  assert.equal(nomeValido('  Maria   José  '), 'Maria José');
});

test('nomeValido: recusa o caractere inválido (acento corrompido)', () => {
  assert.throws(() => nomeValido('Usu\uFFFDrio de Teste'), /caracteres inválidos/);
});

test('nomeValido: recusa nome curto, longo demais ou que não seja texto', () => {
  assert.throws(() => nomeValido('ab'), /Informe o nome/);
  assert.throws(() => nomeValido('a'.repeat(200), { maximo: 150 }), /Informe o nome/);
  assert.throws(() => nomeValido(undefined), /Informe o nome/);
  assert.throws(() => nomeValido(123), /Informe o nome/);
});
