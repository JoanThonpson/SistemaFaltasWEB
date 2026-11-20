'use strict';

const bcrypt = require('bcryptjs');
const { ErroApi } = require('../middlewares/erros');
const { cpfValido, somenteDigitos } = require('../utils/validadores');
const { limparNome } = require('../utils/normalizar');
const { gerarSenhaTemporaria } = require('../utils/senhaTemporaria');
const Usuario = require('../models/usuario');
const Perfil = require('../models/Perfil');
const Log = require('../models/Log');

const CUSTO_BCRYPT = 12;
const AVISO_SENHA = 'Anote a senha temporária agora: ela não será mostrada de novo. Envie-a à pessoa por e-mail.';

function corpoDe(req) {
  return req.body && typeof req.body === 'object' ? req.body : {};
}

function idDaRota(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) throw ErroApi.naoEncontrado('Usuário não encontrado.');
  return id;
}

/** Usuário visível ou 404. O Master nunca é visível. */
function usuarioOuErro(id) {
  const usuario = Usuario.buscarVisivel(id);
  if (!usuario) throw ErroApi.naoEncontrado('Usuário não encontrado.');
  return usuario;
}

function validarNome(valor) {
  const nome = limparNome(valor);
  if (nome.length < 3 || nome.length > 120) {
    throw ErroApi.requisicaoInvalida('Informe o nome completo (de 3 a 120 caracteres).');
  }
  return nome;
}

function validarCpf(valor) {
  if ((typeof valor !== 'string' && typeof valor !== 'number') || !cpfValido(valor)) {
    throw ErroApi.requisicaoInvalida('Informe um CPF válido.');
  }
  return somenteDigitos(valor);
}

/** O perfil precisa existir e não pode ser o do Master. */
function perfilAtribuivel(valor) {
  if (!Number.isInteger(valor)) throw ErroApi.requisicaoInvalida('Informe o perfil do usuário.');
  const perfil = Perfil.buscarVisivel(valor);
  if (!perfil) throw ErroApi.requisicaoInvalida('Perfil inválido.');
  return perfil;
}

// GET /api/usuarios
function listar(req, res) {
  res.json({ usuarios: Usuario.listar() });
}

// POST /api/usuarios   { nome, cpf, perfil_id }
async function criar(req, res) {
  const corpo = corpoDe(req);
  const nome = validarNome(corpo.nome);
  const cpf = validarCpf(corpo.cpf);
  const perfil = perfilAtribuivel(corpo.perfil_id);
  if (Usuario.cpfEmUso(cpf)) throw ErroApi.conflito('Já existe um usuário com este CPF.');

  const senhaTemporaria = gerarSenhaTemporaria();
  const senhaHash = await bcrypt.hash(senhaTemporaria, CUSTO_BCRYPT);
  const id = Usuario.criar({ nome, cpf, perfilId: perfil.id, senhaHash });

  Log.registrar({
    usuario: req.usuario,
    acao: 'CRIAR_USUARIO',
    modulo: 'Usuários',
    detalhes: { criado: nome, cpf, perfil: perfil.nome },
    ip: Log.ipDe(req),
  });
  res.status(201).json({ usuario: Usuario.buscarVisivel(id), senhaTemporaria, aviso: AVISO_SENHA });
}

// PUT /api/usuarios/:id   { nome?, cpf?, perfil_id?, ativo? }
function atualizar(req, res) {
  const id = idDaRota(req);
  const atual = usuarioOuErro(id);
  const corpo = corpoDe(req);

  const informados = ['nome', 'cpf', 'perfil_id', 'ativo'].filter((campo) => corpo[campo] !== undefined);
  if (informados.length === 0) throw ErroApi.requisicaoInvalida('Informe ao menos um campo para alterar.');

  const cpfAtual = atual.cpf ? somenteDigitos(atual.cpf) : null;
  const novo = {
    nome: corpo.nome !== undefined ? validarNome(corpo.nome) : atual.nome,
    cpf: corpo.cpf !== undefined ? validarCpf(corpo.cpf) : cpfAtual,
    perfil: corpo.perfil_id !== undefined ? perfilAtribuivel(corpo.perfil_id) : atual.perfil,
    ativo: corpo.ativo !== undefined ? corpo.ativo : atual.ativo,
  };
  if (typeof novo.ativo !== 'boolean') {
    throw ErroApi.requisicaoInvalida('O campo "ativo" deve ser verdadeiro ou falso.');
  }

  const euMesmo = id === req.usuario.id;
  const inativando = atual.ativo && !novo.ativo;

  // O usuário pode trocar o próprio perfil, mas não pode se inativar.
  if (euMesmo && inativando) throw ErroApi.conflito('Você não pode inativar o seu próprio usuário.');

  if (novo.cpf !== cpfAtual && Usuario.cpfEmUso(novo.cpf, id)) {
    throw ErroApi.conflito('Já existe um usuário com este CPF.');
  }

  // Nunca pode ficar sem um usuário visível e ativo com a permissão gerenciar_usuarios.
  const antes = Usuario.contarGestoresAtivos();
  const contribuicaoDepois = novo.ativo && Perfil.concedeGerenciarUsuarios(novo.perfil.id) ? 1 : 0;
  const depois = Usuario.contarGestoresAtivos({ excetoUsuarioId: id }) + contribuicaoDepois;
  if (antes > 0 && depois === 0) {
    if (inativando) {
      throw ErroApi.conflito(
        'Este é o último usuário ativo com permissão para gerenciar usuários. ' +
          'Ele não pode ser inativado até que outro usuário ativo tenha essa mesma permissão.'
      );
    }
    throw ErroApi.conflito(
      euMesmo
        ? 'Você é o último usuário ativo com permissão para gerenciar usuários. ' +
            'Para trocar o seu perfil, antes conceda essa permissão a outro usuário.'
        : 'Esta alteração deixaria o sistema sem nenhum usuário ativo com permissão para gerenciar usuários. ' +
            'Conceda essa permissão a outro usuário antes de continuar.'
    );
  }

  const alteracoes = {};
  if (novo.nome !== atual.nome) alteracoes.nome = { de: atual.nome, para: novo.nome };
  if (novo.cpf !== cpfAtual) alteracoes.cpf = 'alterado';
  if (novo.perfil.id !== atual.perfil.id) alteracoes.perfil = { de: atual.perfil.nome, para: novo.perfil.nome };
  if (novo.ativo !== atual.ativo) alteracoes.ativo = { de: atual.ativo, para: novo.ativo };

  if (Object.keys(alteracoes).length > 0) {
    Usuario.atualizar(id, { nome: novo.nome, cpf: novo.cpf, perfilId: novo.perfil.id, ativo: novo.ativo });

    const soAtivo = Object.keys(alteracoes).length === 1 && alteracoes.ativo;
    let acao = 'EDITAR_USUARIO';
    if (soAtivo) acao = novo.ativo ? 'REATIVAR_USUARIO' : 'INATIVAR_USUARIO';
    Log.registrar({
      usuario: req.usuario,
      acao,
      modulo: 'Usuários',
      detalhes: { usuario: atual.nome, alteracoes },
      ip: Log.ipDe(req),
    });
  }

  res.json({ usuario: Usuario.buscarVisivel(id) });
}

// POST /api/usuarios/:id/resetar-senha
async function resetarSenha(req, res) {
  const id = idDaRota(req);
  const alvo = usuarioOuErro(id);

  const senhaTemporaria = gerarSenhaTemporaria();
  Usuario.definirSenhaTemporaria(id, await bcrypt.hash(senhaTemporaria, CUSTO_BCRYPT));

  Log.registrar({
    usuario: req.usuario,
    acao: 'RESETAR_SENHA',
    modulo: 'Usuários',
    detalhes: { usuario: alvo.nome },
    ip: Log.ipDe(req),
  });
  res.json({ mensagem: 'Senha redefinida. A pessoa deverá trocá-la no próximo acesso.', senhaTemporaria, aviso: AVISO_SENHA });
}

// DELETE /api/usuarios/:id
function excluir(req, res) {
  const id = idDaRota(req);
  const alvo = usuarioOuErro(id);

  if (id === req.usuario.id) throw ErroApi.conflito('Você não pode excluir o seu próprio usuário.');

  const antes = Usuario.contarGestoresAtivos();
  const depois = Usuario.contarGestoresAtivos({ excetoUsuarioId: id });
  if (antes > 0 && depois === 0) {
    throw ErroApi.conflito(
      'Este é o último usuário ativo com permissão para gerenciar usuários e não pode ser excluído ' +
        'até que outro usuário ativo tenha essa mesma permissão.'
    );
  }

  const registros = Usuario.contarRegistros(id);
  if (registros.faltas + registros.sincronizacoes + registros.backups > 0) {
    throw ErroApi.conflito(
      'Não é possível excluir este usuário: ele possui lançamentos ou registros no sistema ' +
        '(faltas, sincronizações ou backups). Inative-o em vez de excluir.',
      registros
    );
  }

  Usuario.excluir(id);
  Log.registrar({
    usuario: req.usuario,
    acao: 'EXCLUIR_USUARIO',
    modulo: 'Usuários',
    detalhes: { excluido: alvo.nome },
    ip: Log.ipDe(req),
  });
  res.json({ mensagem: 'Usuário excluído. O histórico dele no log foi mantido.' });
}

module.exports = { listar, criar, atualizar, resetarSenha, excluir };