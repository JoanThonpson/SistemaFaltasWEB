'use strict';

const db = require('../db/database');
const { CHAVES } = require('../config/permissoes');
const { normalizar } = require('../utils/normalizar');

const SELECT_VISIVEL = `
  SELECT p.id, p.nome, p.descricao, p.predefinido,
         (SELECT COUNT(*) FROM usuarios u WHERE u.perfil_id = p.id) AS total_usuarios
  FROM perfis p
  WHERE p.oculto = 0`;

function paraApi(p) {
  return {
    id: p.id,
    nome: p.nome,
    descricao: p.descricao,
    predefinido: p.predefinido === 1,
    total_usuarios: p.total_usuarios,
  };
}

/** Perfis que aparecem nas telas (o Master é oculto). Predefinidos primeiro. */
function listarVisiveis() {
  return db
    .prepare(`${SELECT_VISIVEL} ORDER BY p.predefinido DESC, p.nome COLLATE NOCASE`)
    .all()
    .map(paraApi);
}

/** Devolve o perfil ou undefined (também para o Master, que não existe para a API). */
function buscarVisivel(id) {
  const p = db.prepare(`${SELECT_VISIVEL} AND p.id = ?`).get(id);
  return p ? paraApi(p) : undefined;
}

/** { chave: true/false } com as 23 permissões. */
function permissoesDoPerfil(perfilId) {
  const mapa = Object.fromEntries(CHAVES.map((chave) => [chave, false]));
  const linhas = db.prepare('SELECT chave, permitido FROM perfil_permissoes WHERE perfil_id = ?').all(perfilId);
  for (const linha of linhas) {
    if (Object.hasOwn(mapa, linha.chave)) mapa[linha.chave] = linha.permitido === 1;
  }
  return mapa;
}

/** Nome já usado por outro perfil? (sem diferenciar maiúsculas e acentos; inclui o Master) */
function nomeEmUso(nome, ignorarId = null) {
  const alvo = normalizar(nome);
  return db
    .prepare('SELECT id, nome FROM perfis')
    .all()
    .some((p) => p.id !== ignorarId && normalizar(p.nome) === alvo);
}

function concedeGerenciarUsuarios(perfilId) {
  const linha = db
    .prepare("SELECT 1 AS ok FROM perfil_permissoes WHERE perfil_id = ? AND chave = 'gerenciar_usuarios' AND permitido = 1")
    .get(perfilId);
  return linha !== undefined;
}

/** Cria o perfil e as 23 permissões (as não informadas ficam desmarcadas). */
function criar({ nome, descricao, permissoes }) {
  const inserirPerfil = db.prepare(
    'INSERT INTO perfis (nome, descricao, editavel, predefinido, oculto) VALUES (?, ?, 1, 0, 0)'
  );
  const inserirPermissao = db.prepare('INSERT INTO perfil_permissoes (perfil_id, chave, permitido) VALUES (?, ?, ?)');
  return db.transaction(() => {
    const id = Number(inserirPerfil.run(nome, descricao).lastInsertRowid);
    for (const chave of CHAVES) inserirPermissao.run(id, chave, permissoes[chave] ? 1 : 0);
    return id;
  })();
}

/** nome/descricao: só se informados (perfis predefinidos não passam). permissoes: só as que mudaram. */
function atualizar(id, { nome, descricao, permissoes }) {
  const atualizarDados = db.prepare('UPDATE perfis SET nome = ?, descricao = ? WHERE id = ?');
  const gravarPermissao = db.prepare(
    `INSERT INTO perfil_permissoes (perfil_id, chave, permitido) VALUES (?, ?, ?)
     ON CONFLICT(perfil_id, chave) DO UPDATE SET permitido = excluded.permitido`
  );
  db.transaction(() => {
    if (nome !== undefined) atualizarDados.run(nome, descricao ?? null, id);
    for (const [chave, valor] of Object.entries(permissoes ?? {})) gravarPermissao.run(id, chave, valor ? 1 : 0);
  })();
}

function excluir(id) {
  db.prepare('DELETE FROM perfis WHERE id = ?').run(id);
}

module.exports = {
  listarVisiveis,
  buscarVisivel,
  permissoesDoPerfil,
  nomeEmUso,
  concedeGerenciarUsuarios,
  criar,
  atualizar,
  excluir,
};