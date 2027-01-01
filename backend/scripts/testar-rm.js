'use strict';

/**
 * Testa a conexão com o RM e conta o que a consulta devolve. NÃO grava nada no sistema.
 * Rode de dentro da pasta backend:   node scripts/testar-rm.js
 * (no Docker:  docker compose exec <serviço> node backend/scripts/testar-rm.js)
 */
const { config } = require('../src/config/env');
const { lerDoRM, descricaoAutenticacao } = require('../src/services/rmFonte');

const rm = config.rm;
console.log('--- Teste de conexão com o RM (somente leitura) ---');
if (!rm.configurado) {
  console.log('RM não configurado. Preencha no .env: RM_HOST, RM_DATABASE, RM_USER e RM_PASSWORD.');
  process.exit(1);
}
console.log(`Servidor : ${rm.host}:${rm.port}`);
console.log(`Banco    : ${rm.database}`);
console.log(`Login    : ${descricaoAutenticacao()}`);
console.log(`Consulta : coligada ${config.sync.coligada}, períodos a partir de ${config.sync.anoInicial}`);

const inicio = Date.now();
lerDoRM()
  .then((linhas) => {
    const distintos = (campo) => new Set(linhas.map((l) => String(l[campo]).trim())).size;
    console.log(`\nConexão OK em ${Date.now() - inicio} ms.`);
    console.log(`Linhas: ${linhas.length} | professores: ${distintos('CODPROF')} | disciplinas: ${distintos('CODDISC')} | cursos: ${distintos('CODCURSO')}`);
    console.log('Exemplos:');
    linhas.slice(0, 3).forEach((l) => console.log(`  ${l.CODPROF} | ${l.PROFESSOR} | ${l.NOME_DISC} | ${l.NOME_CURSO}`));
    console.log('\nNada foi gravado no sistema.');
  })
  .catch((erro) => {
    console.log(`\nFALHOU: ${erro.message}`);
    if (/ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|Timeout|timeout/i.test(erro.message)) {
      console.log('Dica: você está na rede da instituição? O servidor e a porta do RM estão liberados para esta máquina?');
    } else if (/login failed|Login failed/i.test(erro.message)) {
      console.log('Dica: confira RM_USER e RM_PASSWORD (o usuário precisa de permissão de leitura nesse banco).');
      console.log('Se você entra no SSMS com a conta do Windows/AD, preencha também RM_DOMAIN (o que aparece antes da barra no comando whoami) e use em RM_USER só o usuário.');
      console.log('Senha com # ou espaço no .env: coloque entre aspas, por exemplo RM_PASSWORD="minha#senha".');
    }
    process.exit(1);
  });
