'use strict';

const { autenticar, autenticarPermitindoTroca } = require('./auth');

/**
 * "Nega por padrão": TUDO em /api exige login, exceto as rotas públicas abaixo.
 * Uma rota nova esquecida (sem permissão) continua exigindo, no mínimo, estar logado.
 * Os caminhos são relativos a /api.
 */
const PUBLICAS = new Set(['GET /saude', 'POST /auth/login', 'POST /auth/logout']);

// Quem ainda tem senha provisória só pode ver quem é e trocar a senha.
const COM_SENHA_PENDENTE = new Set(['GET /auth/me', 'POST /auth/trocar-senha']);

function guardaApi(req, res, next) {
  const chave = `${req.method} ${req.path}`;
  if (PUBLICAS.has(chave)) return next();
  const verificar = COM_SENHA_PENDENTE.has(chave) ? autenticarPermitindoTroca : autenticar;
  return verificar(req, res, next);
}

module.exports = guardaApi;
module.exports.PUBLICAS = PUBLICAS;