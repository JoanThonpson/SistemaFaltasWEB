'use strict';

const { ErroApi } = require('../middlewares/erros');
const { nomeValido } = require('../utils/texto');
const Log = require('../models/Log');
const { Disciplina, Curso, Justificativa } = require('../models/Cadastro');

const maiuscula = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);

/** Controlador dos cadastros simples (disciplinas, cursos e justificativas). */
function criarControlador({ modelo, plural, singular, feminino, modulo, sufixoAcao, usadoEm }) {
  const artigo = feminino ? 'uma' : 'um';
  const este = feminino ? 'Esta' : 'Este';
  const encontrado = feminino ? 'encontrada' : 'encontrado';
  const renomeado = feminino ? 'renomeada' : 'renomeado';
  const excluido = feminino ? 'excluída' : 'excluído';
  const mensagemNome = `Informe o nome ${feminino ? 'da' : 'do'} ${singular} (de 2 a 150 caracteres).`;

  function idDaRota(req) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) throw ErroApi.naoEncontrado(`${maiuscula(singular)} não ${encontrado}.`);
    return id;
  }

  function itemOuErro(id) {
    const item = modelo.buscar(id);
    if (!item) throw ErroApi.naoEncontrado(`${maiuscula(singular)} não ${encontrado}.`);
    return item;
  }

  return {
    listar(req, res) {
      res.json({ [plural]: modelo.listar() });
    },

    criar(req, res) {
      const nome = nomeValido(req.body?.nome, { minimo: 2, maximo: 150, mensagem: mensagemNome });
      if (modelo.nomeEmUso(nome)) throw ErroApi.conflito(`Já existe ${artigo} ${singular} com este nome.`);
      const id = modelo.criar(nome);
      Log.registrar({ usuario: req.usuario, acao: `CRIAR_${sufixoAcao}`, modulo, detalhes: { [singular]: nome }, ip: Log.ipDe(req) });
      res.status(201).json({ [singular]: modelo.buscar(id) });
    },

    atualizar(req, res) {
      const id = idDaRota(req);
      const atual = itemOuErro(id);
      if (atual.origem === 'RM') {
        throw ErroApi.conflito(`${este} ${singular} veio do RM e não pode ser ${renomeado} aqui. Edite no RM e sincronize.`);
      }
      const nome = nomeValido(req.body?.nome, { minimo: 2, maximo: 150, mensagem: mensagemNome });
      if (modelo.nomeEmUso(nome, id)) throw ErroApi.conflito(`Já existe ${artigo} ${singular} com este nome.`);
      if (nome !== atual.nome) {
        modelo.renomear(id, nome);
        Log.registrar({ usuario: req.usuario, acao: `RENOMEAR_${sufixoAcao}`, modulo, detalhes: { de: atual.nome, para: nome }, ip: Log.ipDe(req) });
      }
      res.json({ [singular]: modelo.buscar(id) });
    },

    excluir(req, res) {
      const id = idDaRota(req);
      const atual = itemOuErro(id);
      if (atual.origem === 'RM') {
        throw ErroApi.conflito(`${este} ${singular} veio do RM e não pode ser ${excluido} aqui. Edite no RM e sincronize.`);
      }
      if (atual.em_uso) {
        throw ErroApi.conflito(
          `Não é possível excluir: ${este.toLowerCase()} ${singular} está em uso por ${usadoEm} (${atual.usos} registro(s)).`,
          { usos: atual.usos }
        );
      }
      modelo.excluir(id);
      Log.registrar({ usuario: req.usuario, acao: `EXCLUIR_${sufixoAcao}`, modulo, detalhes: { [singular]: atual.nome }, ip: Log.ipDe(req) });
      res.json({ mensagem: `${maiuscula(singular)} ${excluido}.` });
    },
  };
}

module.exports = {
  disciplinas: criarControlador({ modelo: Disciplina, plural: 'disciplinas', singular: 'disciplina', feminino: true, modulo: 'Disciplinas', sufixoAcao: 'DISCIPLINA', usadoEm: 'docentes ou faltas' }),
  cursos: criarControlador({ modelo: Curso, plural: 'cursos', singular: 'curso', feminino: false, modulo: 'Cursos', sufixoAcao: 'CURSO', usadoEm: 'docentes ou faltas' }),
  justificativas: criarControlador({ modelo: Justificativa, plural: 'justificativas', singular: 'justificativa', feminino: true, modulo: 'Justificativas', sufixoAcao: 'JUSTIFICATIVA', usadoEm: 'faltas' }),
};
