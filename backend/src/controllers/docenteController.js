'use strict';

const { ErroApi } = require('../middlewares/erros');
const { temPermissao } = require('../middlewares/permissoes');
const { nomeValido } = require('../utils/texto');
const Docente = require('../models/Docente');
const Log = require('../models/Log');

const SEM_PERMISSAO_AULA = 'Você não tem permissão para cadastrar hora/aula (quantidade de aulas).';
const MSG_RM = 'Cadastro sincronizado do RM: edite no RM e depois sincronize.';
const MSG_NOME = 'Informe o nome do docente (de 3 a 120 caracteres).';

function corpoDe(req) {
  return req.body && typeof req.body === 'object' ? req.body : {};
}

function idDaRota(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) throw ErroApi.naoEncontrado('Docente não encontrado.');
  return id;
}

function docenteOuErro(id) {
  const docente = Docente.buscar(id);
  if (!docente) throw ErroApi.naoEncontrado('Docente não encontrado.');
  return docente;
}

/** Dois docentes DO SISTEMA não podem ter o mesmo nome (evita o mesmo professor repetido). */
function conferirNomeDoSistema(nome, ignorarId) {
  const repetido = Docente.buscarDoSistemaPorNome(nome, ignorarId);
  if (!repetido) return;
  throw ErroApi.conflito(
    repetido.ativo === 1
      ? 'Já existe um docente do sistema com este nome.'
      : 'Já existe um docente do sistema com este nome, mas ele está inativo. Reative-o em vez de cadastrar de novo.'
  );
}

function validarAulas(valor) {
  if (!Number.isInteger(valor) || valor < 0 || valor > 999) {
    throw ErroApi.requisicaoInvalida('A quantidade de aulas (hora/aula) deve ser um número inteiro de 0 a 999.');
  }
  return valor;
}

/** Lista de ids sem repetição, todos existentes na tabela ('disciplinas' ou 'cursos'). */
function validarIds(valor, rotulo, tabela) {
  if (!Array.isArray(valor) || !valor.every((v) => Number.isInteger(v) && v > 0)) {
    throw ErroApi.requisicaoInvalida(`"${rotulo}" deve ser uma lista de números (ids).`);
  }
  const unicos = [...new Set(valor)];
  const existentes = Docente.existentes(tabela, unicos);
  const invalidos = unicos.filter((v) => !existentes.includes(v));
  if (invalidos.length > 0) {
    throw ErroApi.requisicaoInvalida(`Item(ns) inexistente(s) em "${rotulo}": ${invalidos.join(', ')}.`, invalidos);
  }
  return unicos;
}

function diferenca(atuais, novos) {
  return {
    adicionados: novos.filter((v) => !atuais.includes(v)),
    removidos: atuais.filter((v) => !novos.includes(v)),
  };
}

// GET /api/docentes?busca=&ativo=true|false|todos&origem=rm|sistema
function listar(req, res) {
  const { busca, ativo: ativoTexto, origem: origemTexto } = req.query;
  let ativo = null;
  if (ativoTexto === 'true') ativo = true;
  else if (ativoTexto === 'false') ativo = false;
  else if (ativoTexto !== undefined && ativoTexto !== '' && ativoTexto !== 'todos') {
    throw ErroApi.requisicaoInvalida('O parâmetro "ativo" deve ser true, false ou todos.');
  }
  let origem = null;
  if (origemTexto === 'rm') origem = 'RM';
  else if (origemTexto === 'sistema') origem = 'SISTEMA';
  else if (origemTexto !== undefined && origemTexto !== '') {
    throw ErroApi.requisicaoInvalida('O parâmetro "origem" deve ser rm ou sistema.');
  }
  res.json({ docentes: Docente.listar({ busca: typeof busca === 'string' ? busca : '', ativo, origem }) });
}

// GET /api/docentes/:id
function obter(req, res) {
  res.json({ docente: docenteOuErro(idDaRota(req)) });
}

// POST /api/docentes   { nome, aulas?, disciplinas?: [ids], cursos?: [ids] }
function criar(req, res) {
  const corpo = corpoDe(req);
  const nome = nomeValido(corpo.nome, { minimo: 3, maximo: 120, mensagem: MSG_NOME });
  conferirNomeDoSistema(nome, -1);
  const aulas = corpo.aulas !== undefined ? validarAulas(corpo.aulas) : 0;
  if (aulas !== 0 && !temPermissao(req.usuario, 'cadastrar_aula')) throw ErroApi.semPermissao(SEM_PERMISSAO_AULA);
  const disciplinas = corpo.disciplinas !== undefined ? validarIds(corpo.disciplinas, 'disciplinas', 'disciplinas') : [];
  const cursos = corpo.cursos !== undefined ? validarIds(corpo.cursos, 'cursos', 'cursos') : [];

  const id = Docente.criar({ nome, aulas });
  Docente.definirVinculos(id, { disciplinas, cursos });
  Log.registrar({
    usuario: req.usuario,
    acao: 'CRIAR_DOCENTE',
    modulo: 'Docentes',
    detalhes: { docente: nome, aulas, disciplinas: disciplinas.length, cursos: cursos.length },
    ip: Log.ipDe(req),
  });
  const aviso = Docente.existeDoRmComNome(nome)
    ? 'Já existe um docente do RM com este nome. Quando o RM trouxer o mesmo professor, use "Vincular" para unificar os cadastros.'
    : undefined;
  res.status(201).json({ docente: Docente.buscar(id), ...(aviso && { aviso }) });
}

// PUT /api/docentes/:id   { nome?, aulas?, ativo?, disciplinas?: [ids], cursos?: [ids] }
function atualizar(req, res) {
  const id = idDaRota(req);
  const atual = docenteOuErro(id);
  const corpo = corpoDe(req);

  const informados = ['nome', 'aulas', 'ativo', 'disciplinas', 'cursos'].filter((c) => corpo[c] !== undefined);
  if (informados.length === 0) throw ErroApi.requisicaoInvalida('Informe ao menos um campo para alterar.');

  const novo = { nome: atual.nome, aulas: atual.aulas, ativo: atual.ativo };

  if (corpo.nome !== undefined) {
    const nome = nomeValido(corpo.nome, { minimo: 3, maximo: 120, mensagem: MSG_NOME });
    if (nome !== atual.nome) {
      if (atual.origem === 'RM') throw ErroApi.conflito(MSG_RM); // o RM sempre prevalece sobre o nome
      conferirNomeDoSistema(nome, id);
      novo.nome = nome;
    }
  }
  if (corpo.aulas !== undefined) {
    const aulas = validarAulas(corpo.aulas);
    if (aulas !== atual.aulas) {
      if (!temPermissao(req.usuario, 'cadastrar_aula')) throw ErroApi.semPermissao(SEM_PERMISSAO_AULA);
      novo.aulas = aulas;
    }
  }
  if (corpo.ativo !== undefined) {
    if (typeof corpo.ativo !== 'boolean') throw ErroApi.requisicaoInvalida('O campo "ativo" deve ser verdadeiro ou falso.');
    novo.ativo = corpo.ativo;
  }
  const disciplinas = corpo.disciplinas !== undefined ? validarIds(corpo.disciplinas, 'disciplinas', 'disciplinas') : undefined;
  const cursos = corpo.cursos !== undefined ? validarIds(corpo.cursos, 'cursos', 'cursos') : undefined;

  const alteracoes = {};
  if (novo.nome !== atual.nome) alteracoes.nome = { de: atual.nome, para: novo.nome };
  if (novo.aulas !== atual.aulas) alteracoes.aulas = { de: atual.aulas, para: novo.aulas };
  if (novo.ativo !== atual.ativo) alteracoes.ativo = { de: atual.ativo, para: novo.ativo };
  const dif = {
    disciplinas: disciplinas && diferenca(atual.disciplinas.map((d) => d.id), disciplinas),
    cursos: cursos && diferenca(atual.cursos.map((c) => c.id), cursos),
  };
  for (const [chave, d] of Object.entries(dif)) {
    if (d && (d.adicionados.length > 0 || d.removidos.length > 0)) alteracoes[chave] = d;
  }

  if (Object.keys(alteracoes).length > 0) {
    if (novo.nome !== atual.nome || novo.aulas !== atual.aulas || novo.ativo !== atual.ativo) {
      Docente.atualizar(id, novo);
    }
    if (alteracoes.disciplinas || alteracoes.cursos) {
      Docente.definirVinculos(id, {
        disciplinas: alteracoes.disciplinas ? disciplinas : undefined,
        cursos: alteracoes.cursos ? cursos : undefined,
      });
    }
    let acao = 'EDITAR_DOCENTE';
    if (Object.keys(alteracoes).length === 1 && alteracoes.ativo) acao = novo.ativo ? 'REATIVAR_DOCENTE' : 'INATIVAR_DOCENTE';
    Log.registrar({ usuario: req.usuario, acao, modulo: 'Docentes', detalhes: { docente: atual.nome, alteracoes }, ip: Log.ipDe(req) });
  }
  res.json({ docente: Docente.buscar(id) });
}

// DELETE /api/docentes/:id
function excluir(req, res) {
  const id = idDaRota(req);
  const atual = docenteOuErro(id);
  if (atual.origem === 'RM') {
    throw ErroApi.conflito('Docente sincronizado do RM não pode ser excluído. Inative-o em vez de excluir.');
  }
  if (atual.total_faltas > 0) {
    throw ErroApi.conflito(
      `Não é possível excluir: o docente possui ${atual.total_faltas} falta(s) lançada(s). Inative-o em vez de excluir.`,
      { faltas: atual.total_faltas }
    );
  }
  Docente.excluir(id);
  Log.registrar({ usuario: req.usuario, acao: 'EXCLUIR_DOCENTE', modulo: 'Docentes', detalhes: { docente: atual.nome }, ip: Log.ipDe(req) });
  res.json({ mensagem: 'Docente excluído.' });
}

module.exports = { listar, obter, criar, atualizar, excluir };
