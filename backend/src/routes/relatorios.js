'use strict';

const express = require('express');
const permissoes = require('../middlewares/permissoes');
const relatorios = require('../controllers/relatorioController');

const router = express.Router();

router.get('/estatisticas', permissoes('ver_relatorios'), relatorios.estatisticas);
router.get('/docentes', permissoes('ver_relatorios'), relatorios.docentes);
router.post('/exportacoes', permissoes('gerar_relatorio_pdf'), relatorios.exportar);

module.exports = router;
