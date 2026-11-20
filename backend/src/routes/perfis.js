'use strict';

const express = require('express');
const permissoes = require('../middlewares/permissoes');
const perfis = require('../controllers/perfilController');

const router = express.Router();

// Listar: quem gerencia perfis OU usuários (para escolher o perfil de um usuário).
router.get('/', permissoes.qualquerDe('gerenciar_perfis', 'gerenciar_usuarios', 'editar_usuario'), perfis.listar);
router.get('/permissoes', permissoes('gerenciar_perfis'), perfis.catalogo);
router.post('/', permissoes('gerenciar_perfis'), perfis.criar);
router.put('/:id', permissoes('gerenciar_perfis'), perfis.atualizar);
router.delete('/:id', permissoes('gerenciar_perfis'), perfis.excluir);

module.exports = router;