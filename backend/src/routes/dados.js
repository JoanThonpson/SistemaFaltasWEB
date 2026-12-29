'use strict';

const express = require('express');
const permissoes = require('../middlewares/permissoes');
const dados = require('../controllers/dadosController');

const router = express.Router();

router.get('/sincronizacao', permissoes('gerenciar_dados'), dados.estado);
router.post('/sincronizar', permissoes('gerenciar_dados'), dados.sincronizar);

module.exports = router;
