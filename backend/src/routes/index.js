'use strict';

const express = require('express');
const cadastros = require('./cadastros');

/**
 * Lista ÚNICA de rotas da API (prefixo relativo a /api).
 * O server.js monta tudo daqui e o teste test/rotas.test.js percorre esta mesma lista
 * para garantir que nenhuma rota fique sem permissão.
 */
const MONTAGEM = [
  ['/auth', require('./auth')],
  ['/usuarios', require('./usuarios')],
  ['/perfis', require('./perfis')],
  ['/logs', require('./logs')],
  ['/disciplinas', cadastros.disciplinas],
  ['/cursos', cadastros.cursos],
  ['/justificativas', cadastros.justificativas],
  ['/docentes', require('./docentes')],
  ['/faltas', require('./faltas')],
  ['/relatorios', require('./relatorios')],
  ['/dados', require('./dados')],
];

const router = express.Router();
for (const [prefixo, rotas] of MONTAGEM) router.use(prefixo, rotas);

module.exports = { router, MONTAGEM };
