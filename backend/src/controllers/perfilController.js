'use strict';

const { ErroApi } = require('../middlewares/erros');
const { temPermissao } = require('../middlewares/permissoes');
const { CHAVES, catalogo: catalogoDePermissoes } = require('../config/permissoes');
const { limparNome } = require('../utils/normalizar');
const Perfil = require('../models/Perfil');
const Usuario = require('../models/usuario');
const Log = require('../models/Log');

function corpoDe(req) {
  return req.body && typeof req.body === 'object' ? req.body : {};
}

function idDaRota(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) throw ErroApi.naoEncontrado('Perfil não encontrado.');
  return id;
}

/** Perfil visível ou 404. O perfil do Master nunca é visível. */
function perfilOuErro(id) {
  const perfil = Perfil.buscarVisivel(id);
  if (!perfil) throw ErroApi.naoEncontrado('Perfil não encontrado.');
  return perfil;
}

function validarNomePerfil(valor, ignorarId = null) {
  const nome = limparNome(valor);
  if (nome.length < 3 || nome.length > 60) {
    throw ErroApi.requisicaoInvalida('Informe o nome do perfil (de 3 a 60 caracteres).');
  }
  if (Perfil.nomeEmUso(nome, ignorarId)) throw ErroApi.conflito('Já existe um perfil com este nome.');
  return nome;
}

function validarDescricao(valor) {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== 'string') throw ErroApi.requisicaoInvalida('A descrição deve ser um texto.');
  const descricao = limparNome(valor);
  if (descricao.length > 200) throw ErroApi.requisicaoInvalida('A descrição pode ter no máximo 200 caracteres.');
  return descricao === '' ? null : descricao;
}

/** undefined se não veio; senão um objeto só com chaves conhecidas e valores verdadeiro/falso. */
function validarPermissoes(valor) {
  if (valor === undefined) return undefined;
  if (valor === null || typeof valor !== 'object' || Array.isArray(valor)) {
    throw ErroApi.requisicaoInvalida('"permissoes" deve ser um objeto no formato { chave: true/false }.');
  }
  const desconhecidas = Object.keys(valor).filter((chave) => !CHAVES.includes(chave));
  if (desconhecidas.length > 0) {
    throw ErroApi.requisicaoInvalida(`Permissões desconhecidas: ${desconhecidas.join(', ')}.`, desconhecidas);
  }
  const invalidas = Object.entries(valor).filter(([, v]) => typeof v !== 'boolean').map(([chave]) => chave);
  if (invalidas.length > 0) {
    throw ErroApi.requisicaoInvalida(`Use verdadeiro ou falso em: ${invalidas.join(', ')}.`, invalidas);
  }
  return valor;
}

function perfilCompleto(id) {
  return { ...Perfil.buscarVisivel(id), permissoes: Perfil.permissoesDoPerfil(id) };
}

// GET /api/perfis   (quem só gerencia usuários recebe a lista simples, sem as permissões)
function listar(req, res) {
  const completo = temPermissao(req.usuario, 'gerenciar_perfis');
  const perfis = Perfil.listarVisiveis().map((p) =>
    completo ? { ...p, permissoes: Perfil.permissoesDoPerfil(p.id) } : { id: p.id, nome: p.nome, descricao: p.descricao }
  );
  res.json({ perfis });
}

// GET /api/perfis/permissoes   (catálogo para montar o editor de permissões)
function catalogo(req, res) {
  res.json({ grupos: catalogoDePermissoes() });
}

// POST /api/perfis   { nome, descricao?, permissoes? }
function criar(req, res) {
  const corpo = corpoDe(req);
  const nome = validarNomePerfil(corpo.nome);
  const descricao = validarDescricao(corpo.descricao);
  const permissoes = validarPermissoes(corpo.permissoes) ?? {};

  const id = Perfil.criar({ nome, descricao, permissoes });
  Log.registrar({
    usuario: req.usuario,
    acao: 'CRIAR_PERFIL',
    modulo: 'Perfis',
    detalhes: { perfil: nome, permissoes: CHAVES.filter((chave) => permissoes[chave]) },
    ip: Log.ipDe(req),
  });
  res.status(201).json({ perfil: perfilCompleto(id) });
}

// PUT /api/perfis/:id   { nome?, descricao?, permissoes? }
function atualizar(req, res) {
  const id = idDaRota(req);
  const atual = perfilOuErro(id);
  const corpo = corpoDe(req);
  const permissoes = validarPermissoes(corpo.permissoes) ?? {};

  let nome;
  let descricao;
  if (corpo.nome !== undefined || corpo.descricao !== undefined) {
    if (atual.predefinido) {
      const mudouNome = corpo.nome !== undefined && limparNome(corpo.nome) !== atual.nome;
      const mudouDescricao =
        corpo.descricao !== undefined && validarDescricao(corpo.descricao) !== (atual.descricao ?? null);
      if (mudouNome || mudouDescricao) {
        throw ErroApi.conflito('Os perfis predefinidos não podem ser renomeados. Apenas as permissões podem ser alteradas.');
      }
    } else {
      nome = corpo.nome !== undefined ? validarNomePerfil(corpo.nome, id) : atual.nome;
      descricao = corpo.descricao !== undefined ? validarDescricao(corpo.descricao) : atual.descricao;
    }
  }

  const antes = Perfil.permissoesDoPerfil(id);
  const mudancas = {};
  for (const [chave, valor] of Object.entries(permissoes)) {
    if (antes[chave] !== valor) mudancas[chave] = valor;
  }

  // Tirar gerenciar_usuarios deste perfil não pode deixar o sistema sem gestor visível e ativo.
  if (mudancas.gerenciar_usuarios === false) {
    const gestoresAntes = Usuario.contarGestoresAtivos();
    const gestoresDepois = Usuario.contarGestoresAtivos({ excetoPerfilId: id });
    if (gestoresAntes > 0 && gestoresDepois === 0) {
      throw ErroApi.conflito(
        'Esta alteração deixaria o sistema sem nenhum usuário ativo com permissão para gerenciar usuários. ' +
          'Conceda essa permissão a outro perfil antes de continuar.'
      );
    }
  }

  const renomeou = nome !== undefined && nome !== atual.nome;
  const mudouDescricao = nome !== undefined && (descricao ?? null) !== (atual.descricao ?? null);
  if (renomeou || mudouDescricao || Object.keys(mudancas).length > 0) {
    Perfil.atualizar(id, { nome: renomeou || mudouDescricao ? nome : undefined, descricao, permissoes: mudancas });
    Log.registrar({
      usuario: req.usuario,
      acao: 'EDITAR_PERFIL',
      modulo: 'Perfis',
      detalhes: {
        perfil: atual.nome,
        nome: renomeou ? { de: atual.nome, para: nome } : undefined,
        permissoes: Object.keys(mudancas).length > 0 ? mudancas : undefined,
      },
      ip: Log.ipDe(req),
    });
  }

  res.json({ perfil: perfilCompleto(id) });
}

// DELETE /api/perfis/:id
function excluir(req, res) {
  const id = idDaRota(req);
  const atual = perfilOuErro(id);

  if (atual.predefinido) throw ErroApi.conflito('Os perfis predefinidos não podem ser excluídos.');
  if (atual.total_usuarios > 0) {
    throw ErroApi.conflito(
      `Não é possível excluir: ${atual.total_usuarios} usuário(s) usam este perfil. Troque o perfil deles antes.`
    );
  }

  Perfil.excluir(id);
  Log.registrar({
    usuario: req.usuario,
    acao: 'EXCLUIR_PERFIL',
    modulo: 'Perfis',
    detalhes: { perfil: atual.nome },
    ip: Log.ipDe(req),
  });
  res.json({ mensagem: 'Perfil excluído.' });
}

module.exports = { listar, catalogo, criar, atualizar, excluir };