'use strict';

const db = require('../db/database');

function filtro(de, ate) {
  const condicoes = [];
  const parametros = [];
  if (de) { condicoes.push('f.data >= ?'); parametros.push(de); }
  if (ate) { condicoes.push('f.data <= ?'); parametros.push(ate); }
  return { onde: condicoes.length > 0 ? `WHERE ${condicoes.join(' AND ')}` : '', parametros };
}

const SOMAS = `COALESCE(SUM(f.quantidade), 0) AS total,
               COALESCE(SUM(CASE WHEN f.justificada = 1 THEN f.quantidade ELSE 0 END), 0) AS justificadas`;

function agrupado(tabela, coluna, onde, parametros, limite) {
  return db
    .prepare(
      `SELECT x.id, x.nome, ${SOMAS}
       FROM faltas f JOIN ${tabela} x ON x.id = f.${coluna}
       ${onde} GROUP BY x.id ORDER BY total DESC, x.nome COLLATE NOCASE LIMIT ?`
    )
    .all(...parametros, limite)
    .map((l) => ({ id: l.id, nome: l.nome, total: l.total, justificadas: l.justificadas, nao_justificadas: l.total - l.justificadas }));
}

/** Números da aba de estatísticas (o período é opcional; sem ele, considera tudo). */
function estatisticas(de, ate) {
  const { onde, parametros } = filtro(de, ate);
  const docentes = db.prepare('SELECT COUNT(*) AS total, COALESCE(SUM(ativo), 0) AS ativos FROM docentes').get();
  const t = db
    .prepare(`SELECT ${SOMAS}, COUNT(*) AS registros, COUNT(DISTINCT f.docente_id) AS docentes_com_faltas FROM faltas f ${onde}`)
    .get(...parametros);
  const ultimas = db
    .prepare(
      `SELECT f.id, f.data, f.quantidade, f.justificada, d.nome AS docente
       FROM faltas f JOIN docentes d ON d.id = f.docente_id ${onde} ORDER BY f.data DESC, f.id DESC LIMIT 3`
    )
    .all(...parametros)
    .map((l) => ({ id: l.id, data: l.data, docente: l.docente, quantidade: l.quantidade, justificada: l.justificada === 1 }));
  return {
    docentes: { total: docentes.total, ativos: docentes.ativos, inativos: docentes.total - docentes.ativos },
    faltas: {
      total: t.total,
      justificadas: t.justificadas,
      nao_justificadas: t.total - t.justificadas,
      percentual_justificadas: t.total > 0 ? Math.round((t.justificadas / t.total) * 1000) / 10 : 0,
      registros: t.registros,
      docentes_com_faltas: t.docentes_com_faltas,
    },
    ultimas,
    por_curso: agrupado('cursos', 'curso_id', onde, parametros, 20),
    por_disciplina: agrupado('disciplinas', 'disciplina_id', onde, parametros, 20),
    por_docente: agrupado('docentes', 'docente_id', onde, parametros, 20),
  };
}

/** Uma linha por docente, com disciplinas, cursos e totais de faltas no período. */
function docentes(de, ate) {
  const { onde, parametros } = filtro(de, ate);
  const totais = new Map(
    db
      .prepare(`SELECT f.docente_id AS id, ${SOMAS} FROM faltas f ${onde} GROUP BY f.docente_id`)
      .all(...parametros)
      .map((l) => [l.id, l])
  );
  const nomes = (tabela, ligacao, coluna) =>
    new Map(
      db
        .prepare(`SELECT v.docente_id AS id, GROUP_CONCAT(x.nome, ' | ') AS nomes FROM ${ligacao} v JOIN ${tabela} x ON x.id = v.${coluna} GROUP BY v.docente_id`)
        .all()
        .map((l) => [l.id, l.nomes.split(' | ')])
    );
  const disciplinas = nomes('disciplinas', 'docente_disciplinas', 'disciplina_id');
  const cursos = nomes('cursos', 'docente_cursos', 'curso_id');
  return db
    .prepare('SELECT id, cod_prof, nome, aulas, ativo FROM docentes ORDER BY nome COLLATE NOCASE')
    .all()
    .map((d) => {
      const t = totais.get(d.id) ?? { total: 0, justificadas: 0 };
      return {
        id: d.id,
        cod_prof: d.cod_prof,
        origem: d.cod_prof === null ? 'SISTEMA' : 'RM',
        nome: d.nome,
        aulas: d.aulas,
        ativo: d.ativo === 1,
        disciplinas: disciplinas.get(d.id) ?? [],
        cursos: cursos.get(d.id) ?? [],
        faltas: { total: t.total, justificadas: t.justificadas, nao_justificadas: t.total - t.justificadas },
      };
    });
}

module.exports = { estatisticas, docentes };
