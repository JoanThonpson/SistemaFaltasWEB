'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { config } = require('../config/env');

/**
 * Consulta do RM (somente leitura). Os dois parâmetros vêm do .env:
 *   @CODCOLIGADA <- SYNC_COLIGADA   |   @ANO_INICIAL <- SYNC_ANO_INICIAL
 * O ano é comparado como TEXTO de propósito: assim o SQL Server nunca tenta converter
 * períodos como "EXT23" para número (o que daria erro conforme o plano de execução).
 */
const CONSULTA = `
SELECT DISTINCT
    SP.CODPROF,
    LTRIM(RTRIM(P2.NOME))  AS PROFESSOR,
    ST.CODDISC,
    LTRIM(RTRIM(SD.NOME))  AS NOME_DISC,
    SH.CODCURSO,
    LTRIM(RTRIM(SC.NOME))  AS NOME_CURSO
FROM SPROFESSOR AS SP
    INNER JOIN PPESSOA AS P2 ON P2.CODIGO = SP.CODPESSOA
    INNER JOIN SPROFESSORTURMA AS S2
        ON S2.CODCOLIGADA = SP.CODCOLIGADA AND S2.CODPROF = SP.CODPROF
    INNER JOIN STURMADISC AS ST
        ON ST.CODCOLIGADA = S2.CODCOLIGADA AND ST.IDTURMADISC = S2.IDTURMADISC
    INNER JOIN SDISCIPLINA AS SD
        ON SD.CODCOLIGADA = ST.CODCOLIGADA AND SD.CODDISC = ST.CODDISC
    INNER JOIN SPLETIVO AS S3
        ON S3.CODCOLIGADA = ST.CODCOLIGADA AND S3.IDPERLET = ST.IDPERLET
    INNER JOIN STURMA AS ST2
        ON ST2.CODCOLIGADA = ST.CODCOLIGADA
       AND ST2.IDPERLET    = ST.IDPERLET
       AND ST2.CODTURMA    = ST.CODTURMA
    INNER JOIN SHABILITACAOFILIAL AS SH
        ON SH.CODCOLIGADA = ST2.CODCOLIGADA
       AND SH.IDHABILITACAOFILIAL = ST2.IDHABILITACAOFILIAL
    INNER JOIN SCURSO AS SC
        ON SC.CODCOLIGADA = SH.CODCOLIGADA AND SC.CODCURSO = SH.CODCURSO
WHERE SP.CODCOLIGADA = @CODCOLIGADA
  AND S3.CODPERLET LIKE '[0-9][0-9][0-9][0-9]%'
  AND LEFT(S3.CODPERLET, 4) >= @ANO_INICIAL;`;

/** Modo simulado: só em desenvolvimento, para testar o fluxo sem acesso ao RM. */
function simulado() {
  return process.env.SYNC_SIMULADO === 'true' && !config.producao;
}

function arquivoSimulado() {
  const dados = path.join(config.pastaBackend, 'data', 'rm-simulado.json');
  if (fs.existsSync(dados)) return dados;
  return path.join(config.pastaBackend, 'dados-exemplo', 'rm-simulado.exemplo.json');
}

/** Dá para sincronizar? (RM configurado ou modo simulado ligado) */
function disponivel() {
  return simulado() || config.rm.configurado;
}

/**
 * Monta a configuração da conexão.
 *  - Login do SQL Server: RM_USER + RM_PASSWORD.
 *  - Login do Windows/AD: acrescente RM_DOMAIN (ex.: PIODECIMO) e use em RM_USER só o usuário;
 *    também vale escrever RM_USER=PIODECIMO\\usuario. A conexão usa NTLM com esse usuário e senha.
 */
function montarConfiguracao(rm = config.rm, dominioEnv = process.env.RM_DOMAIN) {
  let usuario = rm.user;
  let dominio = dominioEnv ? String(dominioEnv).trim() : '';
  if (!dominio && usuario.includes('\\')) {
    [dominio, usuario] = [usuario.split('\\')[0], usuario.split('\\').slice(1).join('\\')];
  }
  const configuracao = {
    server: rm.host,
    port: rm.port,
    database: rm.database,
    user: usuario,
    password: rm.password,
    connectionTimeout: rm.timeoutMs,
    requestTimeout: rm.timeoutMs,
    pool: { max: 1, min: 0 },
    options: { encrypt: rm.encrypt, trustServerCertificate: rm.trustServerCertificate },
  };
  if (dominio) configuracao.domain = dominio;
  return configuracao;
}

/** Texto curto para mostrar como a conexão se autentica (sem a senha). */
function descricaoAutenticacao(rm = config.rm, dominioEnv = process.env.RM_DOMAIN) {
  const c = montarConfiguracao(rm, dominioEnv);
  return c.domain ? `Windows/AD (${c.domain}\\${c.user})` : `SQL Server (${c.user})`;
}

async function lerDoRM() {
  const sql = require('mssql'); // carregado só quando precisa
  const pool = new sql.ConnectionPool(montarConfiguracao());
  try {
    await pool.connect();
    const resposta = await pool
      .request()
      .input('CODCOLIGADA', sql.Int, config.sync.coligada)
      .input('ANO_INICIAL', sql.VarChar(4), String(config.sync.anoInicial))
      .query(CONSULTA);
    return resposta.recordset;
  } finally {
    await pool.close().catch(() => {});
  }
}

function lerSimulado() {
  const arquivo = arquivoSimulado();
  try {
    return JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  } catch (erro) {
    throw new Error(`Não foi possível ler o arquivo simulado (${arquivo}): ${erro.message}`);
  }
}

/** Devolve as linhas { CODPROF, PROFESSOR, CODDISC, NOME_DISC, CODCURSO, NOME_CURSO }. */
async function ler() {
  if (simulado()) return lerSimulado();
  if (!config.rm.configurado) throw new Error('O RM não está configurado (variáveis RM_* do .env).');
  return lerDoRM();
}

module.exports = { CONSULTA, simulado, disponivel, ler, lerDoRM, arquivoSimulado, montarConfiguracao, descricaoAutenticacao };
