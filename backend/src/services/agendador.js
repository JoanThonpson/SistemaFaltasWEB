'use strict';

const cron = require('node-cron');
const { config } = require('../config/env');
const log = require('../utils/logger').criar('agendador');
const sincronizacao = require('./sincronizacao');
const rmFonte = require('./rmFonte');

let tarefa = null;
let avisouSemRm = false;

async function rodar() {
  if (!rmFonte.disponivel()) {
    if (!avisouSemRm) {
      avisouSemRm = true;
      log.aviso('Sincronização automática ignorada: o RM não está configurado (variáveis RM_* do .env).');
    }
    return;
  }
  try {
    await sincronizacao.executar({ origem: 'AUTOMATICA' });
  } catch (erro) {
    // O RM fora do ar não derruba o sistema: o erro já foi gravado na execução e no log.
    log.aviso(`Sincronização automática não concluída: ${erro.message}`);
  }
}

/** Liga o agendamento (cron do .env, no fuso de Maceió). */
function iniciar() {
  if (tarefa) return;
  tarefa = cron.schedule(config.sync.cron, rodar, { timezone: config.fusoHorario });
  log.info(`Sincronização automática agendada: "${config.sync.cron}" (${config.fusoHorario}).`);
}

function parar() {
  if (tarefa) tarefa.stop();
  tarefa = null;
}

module.exports = { iniciar, parar, rodar };
