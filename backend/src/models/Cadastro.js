'use strict';

const db = require('../db/database');
const { normalizar } = require('../utils/normalizar');

/**
 * Modelo genérico dos cadastros simples de nome único (disciplinas, cursos, justificativas).
 *   tabela : tabela principal (id, nome, nome_norm)
 *   codigos: { tabela, fk } códigos do RM (opcional). Item com código = veio do RM.
 *   usos   : [{ tabela, coluna }] onde o item é referenciado ("em uso").
 */
function criarModelo({ tabela, codigos = null, usos }) {
  const subRm = codigos ? `(SELECT COUNT(*) FROM ${codigos.tabela} c WHERE c.${codigos.fk} = t.id)` : '0';
  const subUsos = usos.map((u) => `(SELECT COUNT(*) FROM ${u.tabela} x WHERE x.${u.coluna} = t.id)`).join(' + ');
  const SELECT = `SELECT t.id, t.nome, ${subRm} AS codigos_rm, (${subUsos}) AS usos FROM ${tabela} t`;
  const paraApi = (r) => ({
    id: r.id,
    nome: r.nome,
    origem: r.codigos_rm > 0 ? 'RM' : 'MANUAL',
    em_uso: r.usos > 0,
    usos: r.usos,
  });

  return {
    listar: () => db.prepare(`${SELECT} ORDER BY t.nome COLLATE NOCASE`).all().map(paraApi),
    buscar(id) {
      const r = db.prepare(`${SELECT} WHERE t.id = ?`).get(id);
      return r ? paraApi(r) : undefined;
    },
    nomeEmUso(nome, ignorarId = -1) {
      return db.prepare(`SELECT id FROM ${tabela} WHERE nome_norm = ? AND id <> ?`).get(normalizar(nome), ignorarId) !== undefined;
    },
    criar(nome) {
      return Number(db.prepare(`INSERT INTO ${tabela} (nome, nome_norm) VALUES (?, ?)`).run(nome, normalizar(nome)).lastInsertRowid);
    },
    renomear(id, nome) {
      db.prepare(`UPDATE ${tabela} SET nome = ?, nome_norm = ? WHERE id = ?`).run(nome, normalizar(nome), id);
    },
    excluir(id) {
      db.prepare(`DELETE FROM ${tabela} WHERE id = ?`).run(id);
    },
  };
}

module.exports = {
  Disciplina: criarModelo({
    tabela: 'disciplinas',
    codigos: { tabela: 'disciplina_codigos', fk: 'disciplina_id' },
    usos: [
      { tabela: 'docente_disciplinas', coluna: 'disciplina_id' },
      { tabela: 'faltas', coluna: 'disciplina_id' },
    ],
  }),
  Curso: criarModelo({
    tabela: 'cursos',
    codigos: { tabela: 'curso_codigos', fk: 'curso_id' },
    usos: [
      { tabela: 'docente_cursos', coluna: 'curso_id' },
      { tabela: 'faltas', coluna: 'curso_id' },
    ],
  }),
  Justificativa: criarModelo({
    tabela: 'justificativas',
    usos: [{ tabela: 'faltas', coluna: 'justificativa_id' }],
  }),
};
