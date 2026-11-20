'use strict';

const db = require('../db/database');
const { ErroApi } = require('./erros');
const { ROTULOS, CHAVES } = require('../config/permissoes');

/** O usuário tem a permissão? (o Master tem todas) */
function temPermissao(usuario, chave) {
  if (!usuario) return false;
  if (usuario.master === 1) return true;
  const linha = db
    .prepare('SELECT permitido FROM perfil_permissoes WHERE perfil_id = ? AND chave = ?')
    .get(usuario.perfil_id, chave);
  return Boolean(linha && linha.permitido === 1);
}

function conferirChaves(chaves) {
  for (const chave of chaves) {
    if (!Object.hasOwn(ROTULOS, chave)) throw new Error(`Permissão desconhecida: "${chave}"`);
  }
}

/**
 * Uso na rota:  router.post('/', permissoes('registrar_falta'), controller.criar);
 * Se a chave estiver digitada errada, o servidor nem sobe (o erro aparece na hora).
 */
function permissoes(chave) {
  conferirChaves([chave]);
  const verificarPermissao = function verificarPermissao(req, res, next) {
    if (!req.usuario) return next(ErroApi.naoAutenticado('Faça login para continuar.'));
    if (temPermissao(req.usuario, chave)) return next();
    return next(ErroApi.semPermissao(`Você não tem permissão para ${ROTULOS[chave]}.`));
  };
  verificarPermissao.permissao = chave; // o teste das rotas lê isto
  return verificarPermissao;
}

/** Libera se o usuário tiver QUALQUER uma das permissões. */
permissoes.qualquerDe = function qualquerDe(...chaves) {
  conferirChaves(chaves);
  const verificarQualquer = function verificarQualquerPermissao(req, res, next) {
    if (!req.usuario) return next(ErroApi.naoAutenticado('Faça login para continuar.'));
    if (chaves.some((chave) => temPermissao(req.usuario, chave))) return next();
    return next(ErroApi.semPermissao('Você não tem permissão para esta ação.'));
  };
  verificarQualquer.permissoes = chaves; // o teste das rotas lê isto
  return verificarQualquer;
};

module.exports = permissoes;
module.exports.temPermissao = temPermissao;
module.exports.CHAVES = CHAVES;