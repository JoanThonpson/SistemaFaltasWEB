'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET = process.env.JWT_SECRET || `teste-${'x'.repeat(48)}`;
const { montarConfiguracao, descricaoAutenticacao } = require('../src/services/rmFonte');

const RM = { host: '10.0.0.5', port: 1433, database: 'CorporeRM', user: 'joan.santos', password: 's3nha', timeoutMs: 15000, encrypt: false, trustServerCertificate: true };

test('sem domínio: conecta com login do SQL Server', () => {
  const c = montarConfiguracao(RM, '');
  assert.equal(c.domain, undefined);
  assert.equal(c.user, 'joan.santos');
  assert.equal(c.server, '10.0.0.5');
  assert.equal(c.database, 'CorporeRM');
  assert.equal(descricaoAutenticacao(RM, ''), 'SQL Server (joan.santos)');
});

test('com RM_DOMAIN: conecta com o login do Windows/AD', () => {
  const c = montarConfiguracao(RM, ' PIODECIMO ');
  assert.equal(c.domain, 'PIODECIMO');
  assert.equal(c.user, 'joan.santos');
  assert.equal(descricaoAutenticacao(RM, 'PIODECIMO'), 'Windows/AD (PIODECIMO\\joan.santos)');
});

test('RM_USER no formato DOMINIO\\usuario também funciona', () => {
  const c = montarConfiguracao({ ...RM, user: 'PIODECIMO\\joan.santos' }, '');
  assert.equal(c.domain, 'PIODECIMO');
  assert.equal(c.user, 'joan.santos');
});

test('a descrição da autenticação nunca mostra a senha', () => {
  assert.ok(!descricaoAutenticacao(RM, 'PIODECIMO').includes('s3nha'));
});
