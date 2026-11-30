'use strict';

const db = require('../db/database');
const { normalizar } = require('../utils/normalizar');

const SELECT = `
  SELECT d.id, d.cod_prof, d.nome, d.aulas, d.ativo,
         (SELECT COUNT(*) FROM faltas f WHERE f.docente_id = d.id) AS total_faltas
  FROM docentes d`;

function agrupar(linhas) {
  const mapa = new Map();
  for (const l of linhas) {
    if (!mapa.has(l.docente_id)) mapa.set(l.docente_id, []);
    mapa.get(l.docente_id).push({ id: l.id, nome: l.nome });
  }
  return mapa;
}

/** Disciplinas e cursos de um docente (ou de todos, se nenhum id for informado). */
function vinculos(id) {
  const todos = id === undefined;
  const args = todos ? [] : [id];
  const disciplinas = agrupar(
    db
      .prepare(
        `SELECT v.docente_id, x.id, x.nome FROM docente_disciplinas v JOIN disciplinas x ON x.id = v.disciplina_id
         ${todos ? '' : 'WHERE v.docente_id = ?'} ORDER BY x.nome COLLATE NOCASE`
      )
      .all(...args)
  );
  const cursos = agrupar(
    db
      .prepare(
        `SELECT v.docente_id, x.id, x.nome FROM docente_cursos v JOIN cursos x ON x.id = v.curso_id
         ${todos ? '' : 'WHERE v.docente_id = ?'} ORDER BY x.nome COLLATE NOCASE`
      )
      .all(...args)
  );
  return { disciplinas, cursos };
}

function montar(linhas, { disciplinas, cursos }) {
  return linhas.map((d) => ({
    id: d.id,
    cod_prof: d.cod_prof,
    origem: d.cod_prof === null ? 'SISTEMA' : 'RM',
    nome: d.nome,
    aulas: d.aulas,
    ativo: d.ativo === 1,
    total_faltas: d.total_faltas,
    disciplinas: disciplinas.get(d.id) ?? [],
    cursos: cursos.get(d.id) ?? [],
  }));
}

/** Lista com filtros opcionais: busca (nome sem acento/caixa ou CODPROF), ativo (true/false), origem ('RM'/'SISTEMA'). */
function listar({ busca = '', ativo = null, origem = null } = {}) {
  let itens = montar(db.prepare(`${SELECT} ORDER BY d.nome COLLATE NOCASE`).all(), vinculos());
  if (ativo !== null) itens = itens.filter((d) => d.ativo === ativo);
  if (origem) itens = itens.filter((d) => d.origem === origem);
  const termo = normalizar(busca);
  if (termo) {
    itens = itens.filter((d) => normalizar(d.nome).includes(termo) || String(d.cod_prof ?? '') === busca.trim());
  }
  return itens;
}

function buscar(id) {
  const linha = db.prepare(`${SELECT} WHERE d.id = ?`).get(id);
  return linha ? montar([linha], vinculos(id))[0] : undefined;
}

/** Docente cadastrado no sistema (sem CODPROF). */
function criar({ nome, aulas }) {
  return Number(db.prepare('INSERT INTO docentes (nome, aulas) VALUES (?, ?)').run(nome, aulas).lastInsertRowid);
}

function atualizar(id, { nome, aulas, ativo }) {
  db.prepare("UPDATE docentes SET nome = ?, aulas = ?, ativo = ?, atualizado_em = datetime('now') WHERE id = ?").run(
    nome,
    aulas,
    ativo ? 1 : 0,
    id
  );
}

/** Quais dos ids existem na tabela ('disciplinas' ou 'cursos'). */
function existentes(tabela, ids) {
  if (ids.length === 0) return [];
  const marcas = ids.map(() => '?').join(',');
  return db.prepare(`SELECT id FROM ${tabela} WHERE id IN (${marcas})`).all(...ids).map((r) => r.id);
}

function aplicar(tabela, coluna, id, desejadas) {
  if (desejadas === undefined) return;
  const atuais = db.prepare(`SELECT ${coluna} AS v FROM ${tabela} WHERE docente_id = ?`).all(id).map((r) => r.v);
  for (const v of atuais) {
    if (!desejadas.includes(v)) db.prepare(`DELETE FROM ${tabela} WHERE docente_id = ? AND ${coluna} = ?`).run(id, v);
  }
  for (const v of desejadas) {
    if (!atuais.includes(v)) db.prepare(`INSERT INTO ${tabela} (docente_id, ${coluna}) VALUES (?, ?)`).run(id, v);
  }
}

/** Troca as listas inteiras (a que for undefined não é mexida). */
function definirVinculos(id, { disciplinas, cursos }) {
  db.transaction(() => {
    aplicar('docente_disciplinas', 'disciplina_id', id, disciplinas);
    aplicar('docente_cursos', 'curso_id', id, cursos);
  })();
}

/** Docente cadastrado no SISTEMA (sem CODPROF) com este nome (sem diferenciar acento/caixa)? Devolve { id, nome, ativo } ou undefined. */
function buscarDoSistemaPorNome(nome, ignorarId = -1) {
  const alvo = normalizar(nome);
  return db
    .prepare('SELECT id, nome, ativo FROM docentes WHERE cod_prof IS NULL AND id <> ?')
    .all(ignorarId)
    .find((d) => normalizar(d.nome) === alvo);
}

/** Já existe um docente VINDO DO RM com este nome? */
function existeDoRmComNome(nome) {
  const alvo = normalizar(nome);
  return db.prepare('SELECT nome FROM docentes WHERE cod_prof IS NOT NULL').all().some((d) => normalizar(d.nome) === alvo);
}

function excluir(id) {
  db.prepare('DELETE FROM docentes WHERE id = ?').run(id); // os vínculos saem em cascata
}

module.exports = { listar, buscar, criar, atualizar, existentes, definirVinculos, buscarDoSistemaPorNome, existeDoRmComNome, excluir };
