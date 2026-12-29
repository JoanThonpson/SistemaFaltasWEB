'use strict';

const { config } = require('../config/env');
const sincronizacao = require('../services/sincronizacao');
const rmFonte = require('../services/rmFonte');

// GET /api/dados/sincronizacao
function estado(req, res) {
  const historico = sincronizacao.historico(20);
  res.json({
    rm_configurado: config.rm.configurado,
    simulado: rmFonte.simulado(),
    disponivel: rmFonte.disponivel(),
    agendamento: { cron: config.sync.cron, fuso: config.fusoHorario },
    coligada: config.sync.coligada,
    ano_inicial: config.sync.anoInicial,
    em_andamento: sincronizacao.emAndamento(),
    ultima: historico[0] || null,
    historico,
  });
}

// POST /api/dados/sincronizar
async function sincronizar(req, res) {
  const resultado = await sincronizacao.executar({ origem: 'MANUAL', usuario: req.usuario });
  res.json({ mensagem: 'Sincronização concluída.', resultado });
}

module.exports = { estado, sincronizar };
