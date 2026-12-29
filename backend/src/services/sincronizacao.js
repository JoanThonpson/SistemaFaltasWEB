'use strict';

const db = require('../db/database');
const { ErroApi } = require('../middlewares/erros');
const { limparNome, normalizar } = require('../utils/normalizar');
const Log = require('../models/Log');
const rmFonte = require('./rmFonte');

const SISTEMA = { id: null, nome: 'Sistema (automático)', perfil_nome: null };
const MAX_ITENS_NO_LOG = 20;

let emExecucao = null; // { id, origem, iniciado_em } enquanto uma sincronização roda

const CADASTROS = {
  disciplina: { tabela: 'disciplinas', codigos: 'disciplina_codigos', colCodigo: 'cod_disc', colFk: 'disciplina_id', contador: 'disciplinas_novas', rotulo: 'disciplina' },
  curso: { tabela: 'cursos', codigos: 'curso_codigos', colCodigo: 'cod_curso', colFk: 'curso_id', contador: 'cursos_novos', rotulo: 'curso' },
};

/**
 * Concilia UMA disciplina (ou curso) do RM com o cadastro do sistema. Devolve o id.
 *  - código já conhecido: o RM prevalece no nome (renomeia no lugar; se o nome novo já é de outro item, só anota o conflito);
 *  - código novo + nome já existente (inclusive cadastrado à mão): liga o código a ele (passa a ser "do RM");
 *  - código novo + nome novo: cria.
 */
function conciliar(def, codigo, nomeRM, resumo) {
  const norma = normalizar(nomeRM);
  const mapeado = db
    .prepare(`SELECT t.id, t.nome, t.nome_norm FROM ${def.codigos} c JOIN ${def.tabela} t ON t.id = c.${def.colFk} WHERE c.${def.colCodigo} = ?`)
    .get(codigo);

  if (mapeado) {
    if (mapeado.nome_norm !== norma) {
      const outro = db.prepare(`SELECT id FROM ${def.tabela} WHERE nome_norm = ? AND id <> ?`).get(norma, mapeado.id);
      if (outro) {
        resumo.conflitos.push({ tipo: def.rotulo, codigo, nome_no_sistema: mapeado.nome, nome_no_rm: nomeRM });
      } else {
        db.prepare(`UPDATE ${def.tabela} SET nome = ?, nome_norm = ? WHERE id = ?`).run(nomeRM, norma, mapeado.id);
        resumo.renomeados += 1;
      }
    } else if (mapeado.nome !== nomeRM) {
      db.prepare(`UPDATE ${def.tabela} SET nome = ? WHERE id = ?`).run(nomeRM, mapeado.id); // só acento/maiúscula
    }
    return mapeado.id;
  }

  let id;
  const existente = db.prepare(`SELECT id FROM ${def.tabela} WHERE nome_norm = ?`).get(norma);
  if (existente) {
    id = existente.id;
    resumo.ligados += 1;
  } else {
    id = Number(db.prepare(`INSERT INTO ${def.tabela} (nome, nome_norm) VALUES (?, ?)`).run(nomeRM, norma).lastInsertRowid);
    resumo[def.contador] += 1;
  }
  db.prepare(`INSERT INTO ${def.codigos} (${def.colCodigo}, ${def.colFk}) VALUES (?, ?)`).run(codigo, id);
  return id;
}

/** Aplica as linhas do RM no banco. Deve rodar dentro de uma transação. Nunca apaga nem inativa nada. */
function processarLinhas(linhasBrutas) {
  const resumo = {
    linhas_lidas: Array.isArray(linhasBrutas) ? linhasBrutas.length : 0,
    ignoradas: 0,
    docentes_novos: 0,
    docentes_atualizados: 0,
    disciplinas_novas: 0,
    cursos_novos: 0,
    vinculos_novos: 0,
    renomeados: 0,
    ligados: 0,
    conflitos: [],
    duplicidades: [],
  };
  if (!Array.isArray(linhasBrutas)) throw new Error('O RM devolveu um resultado inesperado.');

  // Docentes cadastrados à mão, para avisar de possível duplicidade (nunca unir sozinho)
  const manuais = new Map();
  for (const d of db.prepare('SELECT id, nome FROM docentes WHERE cod_prof IS NULL').all()) {
    const chave = normalizar(d.nome);
    if (!manuais.has(chave)) manuais.set(chave, []);
    manuais.get(chave).push(d.id);
  }

  const docentes = new Map(); // CODPROF -> id
  const disciplinas = new Map(); // CODDISC -> id
  const cursos = new Map(); // CODCURSO -> id
  const feitos = new Set();

  for (const bruta of linhasBrutas) {
    const codProf = Number(bruta.CODPROF);
    const nomeProf = limparNome(bruta.PROFESSOR);
    const codDisc = limparNome(bruta.CODDISC);
    const nomeDisc = limparNome(bruta.NOME_DISC);
    const codCurso = limparNome(bruta.CODCURSO);
    const nomeCurso = limparNome(bruta.NOME_CURSO);
    if (!Number.isInteger(codProf) || codProf <= 0 || !nomeProf || !codDisc || !nomeDisc || !codCurso || !nomeCurso) {
      resumo.ignoradas += 1;
      continue;
    }

    if (!docentes.has(codProf)) {
      const atual = db.prepare('SELECT id, nome FROM docentes WHERE cod_prof = ?').get(codProf);
      if (atual) {
        if (atual.nome !== nomeProf) {
          db.prepare("UPDATE docentes SET nome = ?, atualizado_em = datetime('now') WHERE id = ?").run(nomeProf, atual.id); // o RM prevalece no nome
          resumo.docentes_atualizados += 1;
        }
        docentes.set(codProf, atual.id);
      } else {
        // docente novo entra ATIVO e com hora/aula 0 (o RM nunca traz hora/aula)
        const id = Number(db.prepare('INSERT INTO docentes (cod_prof, nome, aulas, ativo) VALUES (?, ?, 0, 1)').run(codProf, nomeProf).lastInsertRowid);
        resumo.docentes_novos += 1;
        docentes.set(codProf, id);
        const parecidos = manuais.get(normalizar(nomeProf));
        if (parecidos) resumo.duplicidades.push({ docente_rm_id: id, cod_prof: codProf, nome: nomeProf, docentes_do_sistema: parecidos });
      }
    }
    if (!disciplinas.has(codDisc)) disciplinas.set(codDisc, conciliar(CADASTROS.disciplina, codDisc, nomeDisc, resumo));
    if (!cursos.has(codCurso)) cursos.set(codCurso, conciliar(CADASTROS.curso, codCurso, nomeCurso, resumo));

    const docenteId = docentes.get(codProf);
    const chaveD = `d${docenteId}-${disciplinas.get(codDisc)}`;
    if (!feitos.has(chaveD)) {
      feitos.add(chaveD);
      resumo.vinculos_novos += db.prepare('INSERT OR IGNORE INTO docente_disciplinas (docente_id, disciplina_id) VALUES (?, ?)').run(docenteId, disciplinas.get(codDisc)).changes;
    }
    const chaveC = `c${docenteId}-${cursos.get(codCurso)}`;
    if (!feitos.has(chaveC)) {
      feitos.add(chaveC);
      resumo.vinculos_novos += db.prepare('INSERT OR IGNORE INTO docente_cursos (docente_id, curso_id) VALUES (?, ?)').run(docenteId, cursos.get(codCurso)).changes;
    }
  }
  return resumo;
}

const iso = (texto) => (texto ? `${texto.replace(' ', 'T')}Z` : null);

/** Roda uma sincronização completa. Só uma por vez. */
async function executar({ origem = 'AUTOMATICA', usuario = null, fonte = null } = {}) {
  if (emExecucao) throw ErroApi.operacaoEmAndamento('Já existe uma sincronização em andamento. Aguarde terminar.');
  if (!fonte && !rmFonte.disponivel()) {
    throw new ErroApi(503, 'RM_NAO_CONFIGURADO', 'O RM não está configurado. Preencha as variáveis RM_* no .env e reinicie o servidor.');
  }

  const inicio = Date.now();
  const id = Number(db.prepare('INSERT INTO sync_execucoes (origem, usuario_id) VALUES (?, ?)').run(origem, usuario?.id ?? null).lastInsertRowid);
  emExecucao = { id, origem, iniciado_em: new Date().toISOString() };
  const autor = usuario ?? SISTEMA;

  try {
    const linhas = await (fonte || rmFonte.ler)();
    const resumo = db.transaction(() => processarLinhas(linhas))();
    const duracao = Date.now() - inicio;
    db.prepare(
      `UPDATE sync_execucoes SET status = 'OK', finalizado_em = datetime('now'), duracao_ms = ?, linhas_lidas = ?,
         docentes_novos = ?, docentes_atualizados = ?, disciplinas_novas = ?, cursos_novos = ?, vinculos_novos = ? WHERE id = ?`
    ).run(duracao, resumo.linhas_lidas, resumo.docentes_novos, resumo.docentes_atualizados, resumo.disciplinas_novas, resumo.cursos_novos, resumo.vinculos_novos, id);

    Log.registrar({
      usuario: autor,
      acao: origem === 'MANUAL' ? 'SYNC_MANUAL' : 'SYNC_AUTOMATICA',
      modulo: 'Sincronização',
      detalhes: {
        execucao: id,
        linhas_lidas: resumo.linhas_lidas,
        ignoradas: resumo.ignoradas,
        docentes_novos: resumo.docentes_novos,
        docentes_atualizados: resumo.docentes_atualizados,
        disciplinas_novas: resumo.disciplinas_novas,
        cursos_novos: resumo.cursos_novos,
        vinculos_novos: resumo.vinculos_novos,
        itens_renomeados: resumo.renomeados,
        itens_ligados_a_cadastro_existente: resumo.ligados,
        conflitos: resumo.conflitos.slice(0, MAX_ITENS_NO_LOG),
        possiveis_duplicidades: resumo.duplicidades.length,
      },
    });
    return { id, status: 'OK', duracao_ms: duracao, ...resumo };
  } catch (e) {
    const mensagem = String((e && e.message) || e).slice(0, 500);
    db.prepare("UPDATE sync_execucoes SET status = 'ERRO', finalizado_em = datetime('now'), duracao_ms = ?, erro = ? WHERE id = ?").run(Date.now() - inicio, mensagem, id);
    Log.registrar({ usuario: autor, acao: 'SYNC_ERRO', modulo: 'Sincronização', detalhes: { execucao: id, origem, erro: mensagem } });
    const erro = new ErroApi(502, 'SINCRONIZACAO_FALHOU', `A sincronização falhou: ${mensagem}`);
    erro.execucaoId = id;
    throw erro;
  } finally {
    emExecucao = null;
  }
}

function emAndamento() {
  return emExecucao ? { ...emExecucao } : null;
}

/** Ao iniciar o servidor: execuções que ficaram "EXECUTANDO" (queda ou reinício) viram erro. */
function marcarInterrompidas() {
  return db
    .prepare("UPDATE sync_execucoes SET status = 'ERRO', finalizado_em = datetime('now'), erro = 'Interrompida: o servidor foi reiniciado durante a execução.' WHERE status = 'EXECUTANDO'")
    .run().changes;
}

function historico(limite = 20) {
  return db
    .prepare(
      `SELECT s.id, s.origem, s.iniciado_em, s.finalizado_em, s.duracao_ms, s.status, s.linhas_lidas, s.docentes_novos,
              s.docentes_atualizados, s.disciplinas_novas, s.cursos_novos, s.vinculos_novos, s.erro, u.nome AS usuario_nome
       FROM sync_execucoes s LEFT JOIN usuarios u ON u.id = s.usuario_id ORDER BY s.id DESC LIMIT ?`
    )
    .all(limite)
    .map((s) => ({ ...s, iniciado_em: iso(s.iniciado_em), finalizado_em: iso(s.finalizado_em) }));
}

module.exports = { processarLinhas, executar, emAndamento, marcarInterrompidas, historico };
