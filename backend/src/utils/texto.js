'use strict';

const { ErroApi } = require('../middlewares/erros');
const { limparNome } = require('./normalizar');

/** Nome limpo e validado: texto, tamanho e sem caracteres inválidos (�, sinal de acento corrompido). */
function nomeValido(valor, { minimo = 3, maximo = 120, mensagem } = {}) {
  const aviso = mensagem ?? `Informe o nome (de ${minimo} a ${maximo} caracteres).`;
  if (typeof valor !== 'string') throw ErroApi.requisicaoInvalida(aviso);
  const nome = limparNome(valor);
  if (nome.length < minimo || nome.length > maximo) throw ErroApi.requisicaoInvalida(aviso);
  if (nome.includes('\uFFFD')) {
    throw ErroApi.requisicaoInvalida('O nome contém caracteres inválidos. Confira os acentos e tente novamente.');
  }
  return nome;
}

module.exports = { nomeValido };
