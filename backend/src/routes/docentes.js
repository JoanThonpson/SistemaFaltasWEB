'use strict';

const express = require('express');
const permissoes = require('../middlewares/permissoes');
const docentes = require('../controllers/docenteController');

const router = express.Router();

// Ver: perfis de consulta e quem precisa escolher o docente ao lançar ou editar faltas.
const LEITURA = ['ver_docentes', 'ver_faltas', 'registrar_falta', 'editar_falta', 'cadastrar_docente', 'editar_docente'];

router.get('/', permissoes.qualquerDe(...LEITURA), docentes.listar);
router.get('/:id', permissoes.qualquerDe(...LEITURA), docentes.obter);
router.post('/', permissoes('cadastrar_docente'), docentes.criar);
router.put('/:id', permissoes('editar_docente'), docentes.atualizar);
router.delete('/:id', permissoes('excluir_docente'), docentes.excluir);

module.exports = router;
