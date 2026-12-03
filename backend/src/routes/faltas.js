'use strict';

const express = require('express');
const permissoes = require('../middlewares/permissoes');
const faltas = require('../controllers/faltaController');

const router = express.Router();

router.get('/', permissoes('ver_faltas'), faltas.listar);
router.get('/:id', permissoes('ver_faltas'), faltas.obter);
router.post('/', permissoes('registrar_falta'), faltas.criar);
router.put('/:id', permissoes('editar_falta'), faltas.atualizar);
router.delete('/:id', permissoes('excluir_falta'), faltas.excluir);

module.exports = router;
