'use strict';

const db = require('../db/database');
const { config } = require('../config/env');
const { ErroApi } = require('../middlewares/erros');

const POR_PAGINA_PADRAO = 50;
const POR_PAGINA_MAX = 200;
const DIAS_PADRAO = 30;
const DIA_MS = 86_400_000;

function inteiroPositivo(valor, nome, padrao, maximo = Infinity) {
  if (valor === undefined || valor === '') return padrao;
  const numero = Number(valor);
  if (!Number.isInteger(numero) || numero < 1) {
    throw ErroApi.requisicaoInvalida(`O parâmetro "${nome}" deve ser um número inteiro positivo.`);
  }
  return Math.min(numero, maximo);
}

/** 'AAAA-MM-DD' válido ou null (se não informado). */
function dataIso(valor, nome) {
  if (valor === undefined || valor === '') return null;
  const valida =
    typeof valor === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(valor) &&
    !Number.isNaN(Date.parse(`${valor}T00:00:00Z`)) &&
    new Date(Date.parse(`${valor}T00:00:00Z`)).toISOString().slice(0, 10) === valor;
  if (!valida) throw ErroApi.requisicaoInvalida(`O parâmetro "${nome}" deve ser uma data válida no formato AAAA-MM-DD.`);
  return valor;
}

/** Instante UTC em que começa o dia 'AAAA-MM-DD' no fuso do sistema (o banco guarda UTC). */
function inicioDoDiaEmUtc(data) {
  const base = Date.parse(`${data}T00:00:00Z`);
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: config.fusoHorario,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(base)
      .map((p) => [p.type, p.value])
  );
  const comoLocal = Date.UTC(+partes.year, +partes.month - 1, +partes.day, +partes.hour, +partes.minute, +partes.second);
  return new Date(base - (comoLocal - base));
}

function diaSeguinte(data) {
  return new Date(Date.parse(`${data}T00:00:00Z`) + DIA_MS).toISOString().slice(0, 10);
}

const paraSql = (data) => data.toISOString().slice(0, 19).replace('T', ' ');
const textoParaIso = (texto) => `${texto.replace(' ', 'T')}Z`;

// GET /api/logs?usuario_id=&acao=&modulo=&de=AAAA-MM-DD&ate=AAAA-MM-DD&pagina=1&porPagina=50
function listar(req, res) {
  const q = req.query;
  const pagina = inteiroPositivo(q.pagina, 'pagina', 1);
  const porPagina = inteiroPositivo(q.porPagina, 'porPagina', POR_PAGINA_PADRAO, POR_PAGINA_MAX);
  const de = dataIso(q.de, 'de');
  const ate = dataIso(q.ate, 'ate');
  if (de && ate && de > ate) throw ErroApi.requisicaoInvalida('A data inicial não pode ser maior que a final.');

  // Sem data inicial: só os últimos 30 dias (nunca varre a tabela inteira).
  const inicio = de ? inicioDoDiaEmUtc(de) : new Date(Date.now() - DIAS_PADRAO * DIA_MS);
  const fim = ate ? inicioDoDiaEmUtc(diaSeguinte(ate)) : null;

  const condicoes = ['l.criado_em >= ?'];
  const parametros = [paraSql(inicio)];
  if (fim) {
    condicoes.push('l.criado_em < ?');
    parametros.push(paraSql(fim));
  }
  if (q.usuario_id !== undefined && q.usuario_id !== '') {
    condicoes.push('l.usuario_id = ?');
    parametros.push(inteiroPositivo(q.usuario_id, 'usuario_id', null));
  }
  if (typeof q.acao === 'string' && q.acao !== '') {
    condicoes.push('l.acao = ?');
    parametros.push(q.acao);
  }
  if (typeof q.modulo === 'string' && q.modulo !== '') {
    condicoes.push('l.modulo = ?');
    parametros.push(q.modulo);
  }

  const onde = condicoes.join(' AND ');
  const total = db.prepare(`SELECT COUNT(*) AS total FROM logs l WHERE ${onde}`).get(...parametros).total;
  const linhas = db
    .prepare(
      `SELECT l.id, l.usuario_id, l.usuario_nome, l.perfil_nome, l.acao, l.modulo, l.detalhes, l.ip, l.criado_em
       FROM logs l
       WHERE ${onde}
       ORDER BY l.criado_em DESC, l.id DESC
       LIMIT ? OFFSET ?`
    )
    .all(...parametros, porPagina, (pagina - 1) * porPagina);

  res.json({
    itens: linhas.map((l) => ({ ...l, criado_em: textoParaIso(l.criado_em) })),
    pagina,
    porPagina,
    total,
    totalPaginas: Math.max(1, Math.ceil(total / porPagina)),
    periodo: { de: inicio.toISOString(), ate: fim ? fim.toISOString() : null },
  });
}

// GET /api/logs/opcoes   (valores para montar os filtros da tela)
function opcoes(req, res) {
  const acoes = db.prepare('SELECT DISTINCT acao FROM logs ORDER BY acao').all().map((l) => l.acao);
  const modulos = db
    .prepare('SELECT DISTINCT modulo FROM logs WHERE modulo IS NOT NULL ORDER BY modulo')
    .all()
    .map((l) => l.modulo);
  const usuarios = db
    .prepare(
      `SELECT DISTINCT usuario_id AS id, usuario_nome AS nome FROM logs
       WHERE usuario_nome IS NOT NULL ORDER BY usuario_nome COLLATE NOCASE`
    )
    .all();
  res.json({ acoes, modulos, usuarios });
}

module.exports = { listar, opcoes };