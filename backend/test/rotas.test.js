'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { MONTAGEM } = require('../src/routes');
const guardaApi = require('../src/middlewares/guardaApi');
const permissoes = require('../src/middlewares/permissoes');
const { CHAVES, GRUPOS } = require('../src/config/permissoes');
const { MATRIZ } = require('../src/db/seed');

// Rotas que NÃO declaram permissão de propósito: só exigem login (ou são públicas).
// Se uma rota nova aparecer sem permissão e não estiver aqui, o teste FALHA.
const SEM_PERMISSAO_DE_PROPOSITO = new Set([
  'POST /api/auth/login',
  'POST /api/auth/logout',
  'GET /api/auth/me',
  'POST /api/auth/trocar-senha',
]);

/** Percorre todos os roteadores e devolve { chave: 'GET /api/x', permissoes: [...] }. */
function listarRotas() {
  const rotas = [];
  for (const [prefixo, roteador] of MONTAGEM) {
    for (const camada of roteador.stack) {
      if (!camada.route) continue;
      const declaradas = [];
      for (const c of camada.route.stack) {
        if (c.handle.permissao) declaradas.push(c.handle.permissao);
        if (c.handle.permissoes) declaradas.push(...c.handle.permissoes);
      }
      const metodos = [...new Set(camada.route.stack.map((c) => c.method).filter(Boolean))];
      for (const metodo of metodos) {
        rotas.push({ chave: `${metodo.toUpperCase()} /api${prefixo}${camada.route.path}`, permissoes: declaradas });
      }
    }
  }
  return rotas;
}

test('catálogo: são 23 permissões e cada uma está em exatamente um grupo', () => {
  assert.equal(CHAVES.length, 23);
  assert.deepEqual(GRUPOS.flatMap((g) => g.chaves).sort(), [...CHAVES].sort());
});

test('seed e catálogo têm exatamente as mesmas permissões', () => {
  assert.deepEqual(MATRIZ.map(([chave]) => chave).sort(), [...CHAVES].sort());
});

test('o teste enxerga todas as rotas da API', () => {
  assert.ok(listarRotas().length >= 16, `rotas encontradas: ${listarRotas().length}`);
});

test('toda rota declara uma permissão válida (ou está na lista de exceções)', () => {
  const semPermissao = listarRotas()
    .filter((r) => r.permissoes.length === 0 && !SEM_PERMISSAO_DE_PROPOSITO.has(r.chave))
    .map((r) => r.chave);
  assert.deepEqual(semPermissao, [], `Rotas SEM permissão: ${semPermissao.join(', ')}`);

  const invalidas = listarRotas().flatMap((r) => r.permissoes).filter((chave) => !CHAVES.includes(chave));
  assert.deepEqual(invalidas, []);
});

test('as exceções da lista existem de verdade (sem sobras)', () => {
  const existentes = new Set(listarRotas().map((r) => r.chave));
  const sobras = [...SEM_PERMISSAO_DE_PROPOSITO].filter((chave) => !existentes.has(chave));
  assert.deepEqual(sobras, []);
});

test('permissoes() recusa uma chave que não existe', () => {
  assert.throws(() => permissoes('nao_existe'), /desconhecida/);
  assert.throws(() => permissoes.qualquerDe('ver_faltas', 'nao_existe'), /desconhecida/);
});

test('guarda: as únicas rotas públicas são saúde, login e logout', () => {
  assert.deepEqual([...guardaApi.PUBLICAS].sort(), ['GET /saude', 'POST /auth/login', 'POST /auth/logout']);
});

test('guarda: rota pública passa sem login', () => {
  let resultado = 'não chamou';
  guardaApi({ method: 'GET', path: '/saude', cookies: {} }, {}, (erro) => {
    resultado = erro;
  });
  assert.equal(resultado, undefined);
});

test('guarda: rota que não está na lista exige login (401)', () => {
  let resultado;
  guardaApi({ method: 'GET', path: '/rota-nova-esquecida', cookies: {} }, {}, (erro) => {
    resultado = erro;
  });
  assert.equal(resultado.status, 401);
});

// Garantia contra o teste "travar": se algo mantiver o processo vivo, encerra.
test.after(() => {
  setTimeout(() => process.exit(0), 300).unref();
});