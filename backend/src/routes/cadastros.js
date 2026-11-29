'use strict';

const express = require('express');
const permissoes = require('../middlewares/permissoes');
const { disciplinas, cursos, justificativas } = require('../controllers/cadastroController');

/**
 * ler    : quem pode VER a lista (perfis só de consulta e quem preenche formulários)
 * alterar: criar e renomear
 * excluir: excluir
 */
function montar(controlador, { ler, alterar, excluir }) {
  const router = express.Router();
  router.get('/', permissoes.qualquerDe(...ler), controlador.listar);
  router.post('/', permissoes(alterar), controlador.criar);
  router.put('/:id', permissoes(alterar), controlador.atualizar);
  router.delete('/:id', permissoes(excluir), controlador.excluir);
  return router;
}

const LEITURA = ['ver_docentes', 'ver_faltas', 'cadastrar_docente', 'editar_docente', 'registrar_falta', 'editar_falta'];

module.exports = {
  disciplinas: montar(disciplinas, {
    ler: [...LEITURA, 'gerenciar_disciplinas'],
    alterar: 'gerenciar_disciplinas',
    excluir: 'gerenciar_disciplinas',
  }),
  cursos: montar(cursos, {
    ler: [...LEITURA, 'gerenciar_cursos'],
    alterar: 'gerenciar_cursos',
    excluir: 'gerenciar_cursos',
  }),
  justificativas: montar(justificativas, {
    ler: ['ver_justificativas', 'registrar_falta', 'editar_falta', 'editar_justificativas', 'gerenciar_justificativas'],
    alterar: 'editar_justificativas',
    excluir: 'gerenciar_justificativas',
  }),
};
