'use strict';

const db = require('../db/database');

const SELECT = `
  SELECT f.id, f.data, f.quantidade, f.justificada, f.observacoes, f.horario_inicio, f.horario_fim, f.criado_em,
         f.docente_id, d.nome AS docente_nome, f.disciplina_id, di.nome AS disciplina_nome,
         f.curso_id, c.nome AS curso_nome, f.justificativa_id, j.nome AS justificativa_nome,
         f.registrado_por, u.nome AS registrado_por_nome
  FROM faltas f
  JOIN docentes d ON d.id = f.docente_id
  JOIN disciplinas di ON di.id = f.disciplina_id
  JOIN cursos c ON c.id = f.curso_id
  LEFT JOIN justificativas j ON j.id = f.justificativa_id
  JOIN usuarios u ON u.id = f.registrado_por`;

function paraApi(f) {
  return {
    id: f.id,
    data: f.data,
    docente: { id: f.docente_id, nome: f.docente_nome },
    disciplina: { id: f.disciplina_id, nome: f.disciplina_nome },
    curso: { id: f.curso_id, nome: f.curso_nome },
    quantidade: f.quantidade,
    justificada: f.justificada === 1,
    justificativa: f.justificativa_id ? { id: f.justificativa_id, nome: f.justificativa_nome } : null,
    observacoes: f.observacoes,
    horario_inicio: f.horario_inicio,
    horario_fim: f.horario_fim,
    registrado_por: { id: f.registrado_por, nome: f.registrado_por_nome },
    criado_em: `${f.criado_em.replace(' ', 'T')}Z`,
  };
}

function buscar(id) {
  const f = db.prepare(`${SELECT} WHERE f.id = ?`).get(id);
  return f ? paraApi(f) : undefined;
}

/** Filtros: docenteId, disciplinaId, cursoId, justificada (true/false), de, ate (AAAA-MM-DD, inclusivos). */
function listar({ docenteId, disciplinaId, cursoId, justificada, de, ate }, pagina, porPagina) {
  const condicoes = [];
  const parametros = [];
  if (docenteId) { condicoes.push('f.docente_id = ?'); parametros.push(docenteId); }
  if (disciplinaId) { condicoes.push('f.disciplina_id = ?'); parametros.push(disciplinaId); }
  if (cursoId) { condicoes.push('f.curso_id = ?'); parametros.push(cursoId); }
  if (justificada !== null && justificada !== undefined) { condicoes.push('f.justificada = ?'); parametros.push(justificada ? 1 : 0); }
  if (de) { condicoes.push('f.data >= ?'); parametros.push(de); }
  if (ate) { condicoes.push('f.data <= ?'); parametros.push(ate); }
  const onde = condicoes.length > 0 ? `WHERE ${condicoes.join(' AND ')}` : '';

  const total = db.prepare(`SELECT COUNT(*) AS total FROM faltas f ${onde}`).get(...parametros).total;
  const itens = db
    .prepare(`${SELECT} ${onde} ORDER BY f.data DESC, f.id DESC LIMIT ? OFFSET ?`)
    .all(...parametros, porPagina, (pagina - 1) * porPagina)
    .map(paraApi);
  return { itens, total };
}

function criar(d, registradoPor) {
  const r = db
    .prepare(
      `INSERT INTO faltas (docente_id, disciplina_id, curso_id, quantidade, justificada, justificativa_id,
                           observacoes, data, horario_inicio, horario_fim, registrado_por)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(d.docenteId, d.disciplinaId, d.cursoId, d.quantidade, d.justificada ? 1 : 0, d.justificativaId,
         d.observacoes, d.data, d.horarioInicio, d.horarioFim, registradoPor);
  return Number(r.lastInsertRowid);
}

function atualizar(id, d) {
  db.prepare(
    `UPDATE faltas SET docente_id = ?, disciplina_id = ?, curso_id = ?, quantidade = ?, justificada = ?,
            justificativa_id = ?, observacoes = ?, data = ?, horario_inicio = ?, horario_fim = ? WHERE id = ?`
  ).run(d.docenteId, d.disciplinaId, d.cursoId, d.quantidade, d.justificada ? 1 : 0, d.justificativaId,
        d.observacoes, d.data, d.horarioInicio, d.horarioFim, id);
}

function excluir(id) {
  db.prepare('DELETE FROM faltas WHERE id = ?').run(id);
}

module.exports = { buscar, listar, criar, atualizar, excluir };
