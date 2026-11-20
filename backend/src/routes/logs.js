'use strict';

const express = require('express');
const permissoes = require('../middlewares/permissoes');
const logs = require('../controllers/logController');

const router = express.Router();

router.get('/opcoes', permissoes('visualizar_logs'), logs.opcoes);
router.get('/', permissoes('visualizar_logs'), logs.listar);

module.exports = router;