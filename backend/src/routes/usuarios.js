'use strict';

const express = require('express');
const permissoes = require('../middlewares/permissoes');
const usuarios = require('../controllers/usuarioController');

const router = express.Router();

router.get('/', permissoes('gerenciar_usuarios'), usuarios.listar);
router.post('/', permissoes('gerenciar_usuarios'), usuarios.criar);
router.put('/:id', permissoes('editar_usuario'), usuarios.atualizar);
router.post('/:id/resetar-senha', permissoes('resetar_senhas'), usuarios.resetarSenha);
router.delete('/:id', permissoes('gerenciar_usuarios'), usuarios.excluir);

module.exports = router;