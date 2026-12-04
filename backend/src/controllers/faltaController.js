'use strict';

const { ErroApi } = require('../middlewares/erros');
const { dataValida, horarioValido, hoje, diasAtras } = require('../utils/datas');
const Falta = require('../models/Falta');
const Docente = require('../models/Docente');
const { Justificativa } = require('../models/Cadastro');
const Log = require('../models/Log');

const POR_PAGINA_PADRAO = 50;
const POR_PAGINA_MAX = 200;
const DIAS_PADRAO = 30;

function corpoDe(req) {
  return req.body && typeof req.body === 'object' ? req.body : {};
}

function idDaRota(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) throw ErroApi.naoEncontrado('Falta não encontrada.');
  return id;
}

const MSG_INATIVO = 'Docente inativo: reative-o antes de alterar as faltas dele.';

/** Faltas de docente inativo não se alteram nem se excluem: reativar primeiro (a reativação fica no log). */
function exigirDocenteAtivo(falta) {
  const docente = Docente.buscar(falta.docente.id);
  if (docente && !docente.ativo) throw ErroApi.conflito(MSG_INATIVO);
}

function faltaOuErro(id) {
  const falta = Falta.buscar(id);
  if (!falta) throw ErroApi.naoEncontrado('Falta não encontrada.');
  return falta;
}

function idObrigatorio(valor, nome) {
  if (!Number.isInteger(valor) || valor < 1) throw ErroApi.requisicaoInvalida(`Informe o campo "${nome}".`);
  return valor;
}

/** Valida e normaliza uma falta. "atual" só existe na edição. */
function validar(d, atual) {
  const docenteId = idObrigatorio(d.docenteId, 'docente_id');
  const disciplinaId = idObrigatorio(d.disciplinaId, 'disciplina_id');
  const cursoId = idObrigatorio(d.cursoId, 'curso_id');

  if (!Number.isInteger(d.quantidade) || d.quantidade < 1 || d.quantidade > 99) {
    throw ErroApi.requisicaoInvalida('A quantidade de faltas deve ser um número inteiro de 1 a 99.');
  }
  const data = dataValida(d.data, 'data');
  if (!data) throw ErroApi.requisicaoInvalida('Informe a data da falta.');
  if (data > hoje()) throw ErroApi.requisicaoInvalida('Não é possível lançar falta com data futura.');

  const justificada = d.justificada === undefined ? false : d.justificada;
  if (typeof justificada !== 'boolean') throw ErroApi.requisicaoInvalida('O campo "justificada" deve ser verdadeiro ou falso.');
  const justificativaId = d.justificativaId === undefined ? null : d.justificativaId;
  if (justificada) {
    if (justificativaId === null) throw ErroApi.requisicaoInvalida('Escolha a justificativa da falta.');
    if (!Number.isInteger(justificativaId) || !Justificativa.buscar(justificativaId)) {
      throw ErroApi.requisicaoInvalida('Justificativa inválida.');
    }
  } else if (justificativaId !== null) {
    throw ErroApi.requisicaoInvalida('Uma falta não justificada não pode ter justificativa.');
  }

  const horarioInicio = horarioValido(d.horarioInicio, 'horario_inicio');
  const horarioFim = horarioValido(d.horarioFim, 'horario_fim');
  if ((horarioInicio === null) !== (horarioFim === null)) {
    throw ErroApi.requisicaoInvalida('Informe o horário de início e o de fim, ou nenhum dos dois.');
  }
  if (horarioInicio && horarioFim <= horarioInicio) {
    throw ErroApi.requisicaoInvalida('O horário final deve ser depois do inicial.');
  }

  let observacoes = null;
  if (d.observacoes !== undefined && d.observacoes !== null && d.observacoes !== '') {
    if (typeof d.observacoes !== 'string') throw ErroApi.requisicaoInvalida('As observações devem ser um texto.');
    observacoes = d.observacoes.trim();
    if (observacoes.length > 500) throw ErroApi.requisicaoInvalida('As observações podem ter no máximo 500 caracteres.');
    if (observacoes.includes('\uFFFD')) throw ErroApi.requisicaoInvalida('As observações contêm caracteres inválidos. Confira os acentos.');
    if (observacoes === '') observacoes = null;
  }

  // Docente, disciplina e curso: só confere quando é falta nova ou quando algum deles mudou.
  const docente = Docente.buscar(docenteId);
  if (!docente) throw ErroApi.requisicaoInvalida('Docente inválido.');
  const mudouAlvo =
    !atual || atual.docente.id !== docenteId || atual.disciplina.id !== disciplinaId || atual.curso.id !== cursoId;
  if (mudouAlvo) {
    if (!docente.ativo) throw ErroApi.conflito('Docente inativo: reative-o antes de lançar faltas.');
    if (!docente.disciplinas.some((x) => x.id === disciplinaId)) {
      throw ErroApi.requisicaoInvalida('Esta disciplina não está entre as disciplinas do docente.');
    }
    if (!docente.cursos.some((x) => x.id === cursoId)) {
      throw ErroApi.requisicaoInvalida('Este curso não está entre os cursos do docente.');
    }
  }
  return { docenteId, disciplinaId, cursoId, quantidade: d.quantidade, data, justificada, justificativaId, observacoes, horarioInicio, horarioFim, docenteNome: docente.nome };
}

function doCorpo(corpo, atual) {
  const pegar = (chave, padrao) => (corpo[chave] !== undefined ? corpo[chave] : padrao);
  return {
    docenteId: pegar('docente_id', atual?.docente.id),
    disciplinaId: pegar('disciplina_id', atual?.disciplina.id),
    cursoId: pegar('curso_id', atual?.curso.id),
    quantidade: pegar('quantidade', atual?.quantidade),
    data: pegar('data', atual?.data),
    justificada: pegar('justificada', atual?.justificada),
    justificativaId: pegar('justificativa_id', atual?.justificativa?.id ?? null),
    observacoes: pegar('observacoes', atual?.observacoes ?? null),
    horarioInicio: pegar('horario_inicio', atual?.horario_inicio ?? null),
    horarioFim: pegar('horario_fim', atual?.horario_fim ?? null),
  };
}

function inteiroOpcional(valor, nome) {
  if (valor === undefined || valor === '') return null;
  const n = Number(valor);
  if (!Number.isInteger(n) || n < 1) throw ErroApi.requisicaoInvalida(`O parâmetro "${nome}" deve ser um número inteiro positivo.`);
  return n;
}

// GET /api/faltas?docente_id=&disciplina_id=&curso_id=&justificada=true|false&de=&ate=&pagina=1&porPagina=50
function listar(req, res) {
  const q = req.query;
  const pagina = inteiroOpcional(q.pagina, 'pagina') ?? 1;
  const porPagina = Math.min(inteiroOpcional(q.porPagina, 'porPagina') ?? POR_PAGINA_PADRAO, POR_PAGINA_MAX);
  let justificada = null;
  if (q.justificada === 'true') justificada = true;
  else if (q.justificada === 'false') justificada = false;
  else if (q.justificada !== undefined && q.justificada !== '') {
    throw ErroApi.requisicaoInvalida('O parâmetro "justificada" deve ser true ou false.');
  }
  const ate = dataValida(q.ate, 'ate');
  const de = dataValida(q.de, 'de') ?? diasAtras(DIAS_PADRAO); // sem data inicial: só os últimos 30 dias
  if (ate && de > ate) throw ErroApi.requisicaoInvalida('A data inicial não pode ser maior que a final.');

  const { itens, total } = Falta.listar(
    {
      docenteId: inteiroOpcional(q.docente_id, 'docente_id'),
      disciplinaId: inteiroOpcional(q.disciplina_id, 'disciplina_id'),
      cursoId: inteiroOpcional(q.curso_id, 'curso_id'),
      justificada,
      de,
      ate,
    },
    pagina,
    porPagina
  );
  res.json({ itens, pagina, porPagina, total, totalPaginas: Math.max(1, Math.ceil(total / porPagina)), periodo: { de, ate } });
}

// GET /api/faltas/:id
function obter(req, res) {
  res.json({ falta: faltaOuErro(idDaRota(req)) });
}

// POST /api/faltas
function criar(req, res) {
  const dados = validar(doCorpo(corpoDe(req), undefined), undefined);
  const id = Falta.criar(dados, req.usuario.id); // quem lançou é sempre o usuário logado
  Log.registrar({
    usuario: req.usuario,
    acao: 'REGISTRAR_FALTA',
    modulo: 'Faltas',
    detalhes: { docente: dados.docenteNome, data: dados.data, quantidade: dados.quantidade, justificada: dados.justificada },
    ip: Log.ipDe(req),
  });
  res.status(201).json({ falta: Falta.buscar(id) });
}

// PUT /api/faltas/:id   (qualquer campo; quem lançou não muda)
function atualizar(req, res) {
  const id = idDaRota(req);
  const atual = faltaOuErro(id);
  exigirDocenteAtivo(atual);
  const corpo = corpoDe(req);
  const campos = ['docente_id', 'disciplina_id', 'curso_id', 'quantidade', 'data', 'justificada', 'justificativa_id', 'observacoes', 'horario_inicio', 'horario_fim'];
  if (!campos.some((c) => corpo[c] !== undefined)) throw ErroApi.requisicaoInvalida('Informe ao menos um campo para alterar.');

  // Marcar como "não justificada" limpa a justificativa automaticamente.
  if (corpo.justificada === false && corpo.justificativa_id === undefined) corpo.justificativa_id = null;
  const dados = validar(doCorpo(corpo, atual), atual);

  const antes = { docente_id: atual.docente.id, disciplina_id: atual.disciplina.id, curso_id: atual.curso.id, quantidade: atual.quantidade, data: atual.data, justificada: atual.justificada, justificativa_id: atual.justificativa?.id ?? null, observacoes: atual.observacoes, horario_inicio: atual.horario_inicio, horario_fim: atual.horario_fim };
  const depois = { docente_id: dados.docenteId, disciplina_id: dados.disciplinaId, curso_id: dados.cursoId, quantidade: dados.quantidade, data: dados.data, justificada: dados.justificada, justificativa_id: dados.justificativaId, observacoes: dados.observacoes, horario_inicio: dados.horarioInicio, horario_fim: dados.horarioFim };
  const alteracoes = {};
  for (const chave of Object.keys(antes)) {
    if (antes[chave] !== depois[chave]) alteracoes[chave] = chave === 'observacoes' ? 'alterado' : { de: antes[chave], para: depois[chave] };
  }
  if (Object.keys(alteracoes).length > 0) {
    Falta.atualizar(id, dados);
    Log.registrar({ usuario: req.usuario, acao: 'EDITAR_FALTA', modulo: 'Faltas', detalhes: { falta: id, docente: dados.docenteNome, alteracoes }, ip: Log.ipDe(req) });
  }
  res.json({ falta: Falta.buscar(id) });
}

// DELETE /api/faltas/:id
function excluir(req, res) {
  const id = idDaRota(req);
  const atual = faltaOuErro(id);
  exigirDocenteAtivo(atual);
  Falta.excluir(id);
  Log.registrar({
    usuario: req.usuario,
    acao: 'EXCLUIR_FALTA',
    modulo: 'Faltas',
    detalhes: { falta: id, docente: atual.docente.nome, data: atual.data, quantidade: atual.quantidade },
    ip: Log.ipDe(req),
  });
  res.json({ mensagem: 'Falta excluída.' });
}

module.exports = { listar, obter, criar, atualizar, excluir };
