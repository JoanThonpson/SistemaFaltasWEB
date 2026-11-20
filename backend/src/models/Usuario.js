'use strict';

const db = require('../db/database');
const { formatarCpf } = require('../utils/validadores');

// O Master (perfil oculto) NUNCA aparece: toda consulta passa por este filtro.
const SELECT_VISIVEL = `
  SELECT u.id, u.nome, u.cpf, u.ativo, u.deve_trocar_senha, u.ultimo_login, u.criado_em,
         p.id AS perfil_id, p.nome AS perfil_nome
  FROM usuarios u
  JOIN perfis p ON p.id = u.perfil_id
  WHERE p.oculto = 0 AND u.master = 0`;

function paraIso(textoUtc) {
  return textoUtc ? `${textoUtc.replace(' ', 'T')}Z` : null;
}

function paraApi(u) {
  return {
    id: u.id,
    nome: u.nome,
    cpf: u.cpf ? formatarCpf(u.cpf) : null,
    ativo: u.ativo === 1,
    deve_trocar_senha: u.deve_trocar_senha === 1,
    ultimo_login: paraIso(u.ultimo_login),
    criado_em: paraIso(u.criado_em),
    perfil: { id: u.perfil_id, nome: u.perfil_nome },
  };
}

function listar() {
  return db.prepare(`${SELECT_VISIVEL} ORDER BY u.nome COLLATE NOCASE`).all().map(paraApi);
}

function buscarVisivel(id) {
  const u = db.prepare(`${SELECT_VISIVEL} AND u.id = ?`).get(id);
  return u ? paraApi(u) : undefined;
}

function cpfEmUso(cpf, ignorarId = -1) {
  return db.prepare('SELECT id FROM usuarios WHERE cpf = ? AND id <> ?').get(cpf, ignorarId) !== undefined;
}

function criar({ nome, cpf, perfilId, senhaHash }) {
  const r = db
    .prepare(
      `INSERT INTO usuarios (nome, cpf, senha_hash, perfil_id, master, ativo, deve_trocar_senha)
       VALUES (?, ?, ?, ?, 0, 1, 1)`
    )
    .run(nome, cpf, senhaHash, perfilId);
  return Number(r.lastInsertRowid);
}

function atualizar(id, { nome, cpf, perfilId, ativo }) {
  db.prepare('UPDATE usuarios SET nome = ?, cpf = ?, perfil_id = ?, ativo = ? WHERE id = ?').run(
    nome,
    cpf,
    perfilId,
    ativo ? 1 : 0,
    id
  );
}

/** Define uma senha provisória: a pessoa será obrigada a trocá-la no próximo acesso. */
function definirSenhaTemporaria(id, senhaHash) {
  db.prepare('UPDATE usuarios SET senha_hash = ?, deve_trocar_senha = 1 WHERE id = ?').run(senhaHash, id);
}

/**
 * Quantos usuários VISÍVEIS e ativos têm a permissão gerenciar_usuarios.
 * Dá para "simular" a saída de um usuário ou de um perfil inteiro.
 */
function contarGestoresAtivos({ excetoUsuarioId = null, excetoPerfilId = null } = {}) {
  return db
    .prepare(
      `SELECT COUNT(*) AS total
       FROM usuarios u
       JOIN perfis p ON p.id = u.perfil_id
       JOIN perfil_permissoes pp
         ON pp.perfil_id = p.id AND pp.chave = 'gerenciar_usuarios' AND pp.permitido = 1
       WHERE u.ativo = 1 AND u.master = 0 AND p.oculto = 0
         AND u.id <> ? AND p.id <> ?`
    )
    .get(excetoUsuarioId ?? -1, excetoPerfilId ?? -1).total;
}

/** Lançamentos e registros que impedem a exclusão (o log NÃO impede). */
function contarRegistros(id) {
  const conta = (sql) => db.prepare(sql).get(id).total;
  return {
    faltas: conta('SELECT COUNT(*) AS total FROM faltas WHERE registrado_por = ?'),
    sincronizacoes: conta('SELECT COUNT(*) AS total FROM sync_execucoes WHERE usuario_id = ?'),
    backups: conta('SELECT COUNT(*) AS total FROM backup_execucoes WHERE usuario_id = ?'),
  };
}

/** Exclui o usuário mantendo o histórico do log (o nome fica gravado em cada linha). */
function excluir(id) {
  db.transaction(() => {
    db.prepare('UPDATE logs SET usuario_id = NULL WHERE usuario_id = ?').run(id);
    db.prepare('DELETE FROM usuarios WHERE id = ?').run(id);
  })();
}

module.exports = {
  listar,
  buscarVisivel,
  cpfEmUso,
  criar,
  atualizar,
  definirSenhaTemporaria,
  contarGestoresAtivos,
  contarRegistros,
  excluir,
};