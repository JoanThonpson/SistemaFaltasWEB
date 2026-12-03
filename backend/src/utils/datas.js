'use strict';

const { config } = require('../config/env');
const { ErroApi } = require('../middlewares/erros');

/** 'AAAA-MM-DD' que exista no calendário, ou null se não informado. */
function dataValida(valor, nome) {
  if (valor === undefined || valor === null || valor === '') return null;
  const valida =
    typeof valor === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(valor) &&
    !Number.isNaN(Date.parse(`${valor}T00:00:00Z`)) &&
    new Date(Date.parse(`${valor}T00:00:00Z`)).toISOString().slice(0, 10) === valor;
  if (!valida) throw ErroApi.requisicaoInvalida(`O campo "${nome}" deve ser uma data válida no formato AAAA-MM-DD.`);
  return valor;
}

/** 'HH:MM' (00:00 a 23:59), ou null se não informado. */
function horarioValido(valor, nome) {
  if (valor === undefined || valor === null || valor === '') return null;
  if (typeof valor !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(valor)) {
    throw ErroApi.requisicaoInvalida(`O campo "${nome}" deve estar no formato HH:MM.`);
  }
  return valor;
}

/** Data de hoje (AAAA-MM-DD) no fuso do sistema. */
function hoje() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: config.fusoHorario }).format(new Date());
}

/** Data de N dias atrás (AAAA-MM-DD), contando a partir de hoje no fuso do sistema. */
function diasAtras(dias) {
  const [ano, mes, dia] = hoje().split('-').map(Number);
  return new Date(Date.UTC(ano, mes - 1, dia) - dias * 86_400_000).toISOString().slice(0, 10);
}

module.exports = { dataValida, horarioValido, hoje, diasAtras };
