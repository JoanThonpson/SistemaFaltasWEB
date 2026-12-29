'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Banco TEMPORÁRIO: este teste nunca toca no banco de verdade.
const arquivoBanco = path.join(os.tmpdir(), `sync-teste-${process.pid}-${Date.now()}.db`);
process.env.DB_PATH = arquivoBanco;
process.env.JWT_SECRET = process.env.JWT_SECRET || `teste-${'x'.repeat(48)}`;

const db = require('../src/db/database');
db.exec(fs.readFileSync(path.join(__dirname, '../src/db/schema.sql'), 'utf8'));
const sincronizacao = require('../src/services/sincronizacao');

const L = (codProf, prof, codDisc, disc, codCurso, curso) => ({ CODPROF: codProf, PROFESSOR: prof, CODDISC: codDisc, NOME_DISC: disc, CODCURSO: codCurso, NOME_CURSO: curso });
const contar = (tabela) => db.prepare(`SELECT COUNT(*) AS n FROM ${tabela}`).get().n;
const aplicar = (linhas) => db.transaction(() => sincronizacao.processarLinhas(linhas))();
const BASE = [
  L(1001, 'ANA SOUZA', 'D1', 'ANATOMIA', 'C1', 'VETERINARIA'),
  L(1001, 'ANA SOUZA', 'D2', 'FISIOLOGIA', 'C1', 'VETERINARIA'),
  L(1002, 'BRUNO LIMA', 'D1', 'ANATOMIA', 'C2', 'ZOOTECNIA'),
];

test.beforeEach(() => {
  for (const t of ['docente_disciplinas', 'docente_cursos', 'docentes', 'disciplina_codigos', 'curso_codigos', 'disciplinas', 'cursos', 'sync_execucoes', 'logs', 'usuarios', 'perfis']) {
    db.exec(`DELETE FROM ${t}`);
  }
});

test.after(() => {
  try { db.close(); } catch { /* ignora */ }
  for (const sufixo of ['', '-wal', '-shm']) fs.rmSync(arquivoBanco + sufixo, { force: true });
});

test('primeira sincronização cria docentes, disciplinas, cursos e vínculos', () => {
  const r = aplicar(BASE);
  assert.equal(r.docentes_novos, 2);
  assert.equal(r.disciplinas_novas, 2);
  assert.equal(r.cursos_novos, 2);
  assert.equal(r.vinculos_novos, 5);
  const docente = db.prepare('SELECT * FROM docentes WHERE cod_prof = 1001').get();
  assert.equal(docente.ativo, 1);
  assert.equal(docente.aulas, 0); // o RM nunca traz hora/aula
});

test('rodar de novo não duplica nada', () => {
  aplicar(BASE);
  const r = aplicar(BASE);
  assert.deepEqual([r.docentes_novos, r.docentes_atualizados, r.disciplinas_novas, r.cursos_novos, r.vinculos_novos], [0, 0, 0, 0, 0]);
  assert.equal(contar('docentes'), 2);
  assert.equal(contar('disciplinas'), 2);
});

test('o RM muda o nome do docente, mas nunca o status nem a hora/aula', () => {
  aplicar(BASE);
  db.exec('UPDATE docentes SET ativo = 0, aulas = 20 WHERE cod_prof = 1001');
  const r = aplicar([L(1001, 'ANA SOUZA SILVA', 'D1', 'ANATOMIA', 'C1', 'VETERINARIA')]);
  assert.equal(r.docentes_atualizados, 1);
  const d = db.prepare('SELECT nome, ativo, aulas FROM docentes WHERE cod_prof = 1001').get();
  assert.deepEqual({ ...d }, { nome: 'ANA SOUZA SILVA', ativo: 0, aulas: 20 });
});

test('disciplina cadastrada à mão com o mesmo nome é ligada ao código do RM', () => {
  db.exec("INSERT INTO disciplinas (nome, nome_norm) VALUES ('Anatômica', 'ANATOMICA')");
  const r = aplicar([L(1001, 'ANA SOUZA', 'D9', 'ANATOMICA', 'C1', 'VETERINARIA')]);
  assert.equal(r.disciplinas_novas, 0);
  assert.equal(r.ligados, 1);
  assert.equal(contar('disciplinas'), 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM disciplina_codigos WHERE cod_disc = 'D9'").get().n, 1);
});

test('nome que muda no RM renomeia no lugar; se colidir, só anota o conflito', () => {
  aplicar(BASE);
  const renomeou = aplicar([L(1001, 'ANA SOUZA', 'D1', 'ANATOMIA GERAL', 'C1', 'VETERINARIA')]);
  assert.equal(renomeou.renomeados, 1);
  assert.equal(db.prepare("SELECT nome FROM disciplinas WHERE nome_norm = 'ANATOMIA GERAL'").get().nome, 'ANATOMIA GERAL');
  const colidiu = aplicar([L(1001, 'ANA SOUZA', 'D2', 'ANATOMIA GERAL', 'C1', 'VETERINARIA')]);
  assert.equal(colidiu.conflitos.length, 1);
  assert.equal(db.prepare("SELECT d.nome FROM disciplina_codigos c JOIN disciplinas d ON d.id = c.disciplina_id WHERE c.cod_disc = 'D2'").get().nome, 'FISIOLOGIA');
});

test('docente novo do RM com nome de docente do sistema vira possível duplicidade, sem unir', () => {
  db.exec("INSERT INTO docentes (nome) VALUES ('Carlos Lima')");
  const r = aplicar([L(2001, 'CARLOS LIMA', 'D1', 'ANATOMIA', 'C1', 'VETERINARIA')]);
  assert.equal(r.duplicidades.length, 1);
  assert.equal(r.duplicidades[0].cod_prof, 2001);
  assert.equal(contar('docentes'), 2);
});

test('linhas incompletas são ignoradas', () => {
  const r = aplicar([...BASE, L(3001, '', 'D1', 'ANATOMIA', 'C1', 'VETERINARIA'), L(null, 'SEM CODIGO', 'D1', 'ANATOMIA', 'C1', 'VETERINARIA')]);
  assert.equal(r.ignoradas, 2);
  assert.equal(r.docentes_novos, 2);
});

test('erro no meio da leitura não deixa dados pela metade', () => {
  const quebrada = { get CODPROF() { throw new Error('boom'); } };
  assert.throws(() => aplicar([BASE[0], quebrada]), /boom/);
  assert.equal(contar('docentes'), 0);
  assert.equal(contar('disciplinas'), 0);
});

test('executar registra a execução e o log, e só roda uma por vez', async () => {
  db.exec("INSERT INTO perfis (nome) VALUES ('Teste')");
  db.exec("INSERT INTO usuarios (nome, cpf, senha_hash, perfil_id) VALUES ('Quem Clicou', '52998224725', 'x', 1)");
  const usuario = { id: 1, nome: 'Quem Clicou', perfil_nome: 'Teste' };

  const lenta = sincronizacao.executar({ origem: 'MANUAL', usuario, fonte: async () => { await new Promise((r) => setTimeout(r, 80)); return BASE; } });
  await assert.rejects(sincronizacao.executar({ origem: 'MANUAL', usuario, fonte: async () => BASE }), (e) => e.status === 409 && e.codigo === 'OPERACAO_EM_ANDAMENTO');
  assert.equal(sincronizacao.emAndamento().origem, 'MANUAL');
  const r = await lenta;

  assert.equal(r.status, 'OK');
  assert.equal(sincronizacao.emAndamento(), null);
  const linha = db.prepare('SELECT * FROM sync_execucoes WHERE id = ?').get(r.id);
  assert.equal(linha.status, 'OK');
  assert.equal(linha.docentes_novos, 2);
  assert.equal(linha.usuario_id, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM logs WHERE acao = 'SYNC_MANUAL'").get().n, 1);
});

test('falha na leitura do RM: registra o erro, responde 502 e libera a próxima', async () => {
  await assert.rejects(
    sincronizacao.executar({ origem: 'AUTOMATICA', fonte: async () => { throw new Error('timeout ao conectar'); } }),
    (e) => e.status === 502 && /timeout ao conectar/.test(e.message)
  );
  const linha = db.prepare('SELECT status, erro, usuario_id FROM sync_execucoes ORDER BY id DESC LIMIT 1').get();
  assert.equal(linha.status, 'ERRO');
  assert.match(linha.erro, /timeout/);
  assert.equal(linha.usuario_id, null);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM logs WHERE acao = 'SYNC_ERRO'").get().n, 1);
  const depois = await sincronizacao.executar({ origem: 'AUTOMATICA', fonte: async () => BASE });
  assert.equal(depois.status, 'OK');
});

test('execuções que ficaram "EXECUTANDO" viram erro ao iniciar o servidor', () => {
  db.exec("INSERT INTO sync_execucoes (origem, status) VALUES ('AUTOMATICA', 'EXECUTANDO')");
  assert.equal(sincronizacao.marcarInterrompidas(), 1);
  assert.equal(db.prepare('SELECT status FROM sync_execucoes').get().status, 'ERRO');
});
