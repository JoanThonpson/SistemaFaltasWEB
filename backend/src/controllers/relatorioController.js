'use strict';

const { ErroApi } = require('../middlewares/erros');
const { dataValida } = require('../utils/datas');
const Relatorio = require('../models/Relatorio');
const Log = require('../models/Log');

const RELATORIOS = ['docentes', 'estatisticas', 'faltas'];

function periodoDe(fonte) {
  const de = dataValida(fonte.de, 'de');
  const ate = dataValida(fonte.ate, 'ate');
  if (de && ate && de > ate) throw ErroApi.requisicaoInvalida('A data inicial não pode ser maior que a final.');
  return { de, ate };
}

// GET /api/relatorios/estatisticas?de=AAAA-MM-DD&ate=AAAA-MM-DD
function estatisticas(req, res) {
  const periodo = periodoDe(req.query);
  res.json({ periodo, ...Relatorio.estatisticas(periodo.de, periodo.ate) });
}

// GET /api/relatorios/docentes?de=&ate=
function docentes(req, res) {
  const periodo = periodoDe(req.query);
  res.json({ periodo, docentes: Relatorio.docentes(periodo.de, periodo.ate) });
}

// POST /api/relatorios/exportacoes   { relatorio: 'docentes'|'estatisticas'|'faltas', de?, ate? }
// A tela chama ANTES de montar o PDF: o servidor confere a permissão e registra quem exportou.
function exportar(req, res) {
  const corpo = req.body && typeof req.body === 'object' ? req.body : {};
  if (!RELATORIOS.includes(corpo.relatorio)) {
    throw ErroApi.requisicaoInvalida(`O campo "relatorio" deve ser um destes: ${RELATORIOS.join(', ')}.`);
  }
  const periodo = periodoDe(corpo);
  Log.registrar({
    usuario: req.usuario,
    acao: 'EXPORTAR_RELATORIO',
    modulo: 'Relatórios',
    detalhes: { relatorio: corpo.relatorio, de: periodo.de, ate: periodo.ate },
    ip: Log.ipDe(req),
  });
  res.status(201).json({ autorizado: true, relatorio: corpo.relatorio, periodo, gerado_em: new Date().toISOString() });
}

module.exports = { estatisticas, docentes, exportar };
