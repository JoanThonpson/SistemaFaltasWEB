'use strict';

/**
 * SistemaStorage (Sprint 4): mesma interface da demo, mas os dados vêm do SERVIDOR.
 *  - Ao abrir a tela, carrega tudo de uma vez (leitura síncrona, só no carregamento) e guarda em memória.
 *  - As listas mantêm o formato que o app.js já usa (ex.: disciplinas = lista de nomes).
 *  - Pacotes 1 e 2: somente LEITURA. As gravações (adicionar/atualizar/remover) entram no pacote 3 e,
 *    até lá, avisam em vez de gravar no navegador.
 */
const SistemaStorage = (() => {
  const PAGINA_DE_LOGIN = 'login.html';
  const estado = {
    usuarioAtual: null,
    perfilAtual: null,
    perfis: [],
    usuarios: [],
    disciplinas: [],
    cursos: [],
    justificativas: [],
    docentes: [],
    faltas: [],
    logs: [],
    info: { disciplinas: [], cursos: [], justificativas: [] }, // objetos do servidor (id, origem, em_uso)
  };

  // ---------- leitura síncrona (apenas no carregamento da página) ----------
  function pegar(caminho) {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', caminho, false);
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.send();
    let dados = null;
    try { dados = JSON.parse(xhr.responseText); } catch { dados = null; }
    if (xhr.status >= 200 && xhr.status < 300) return dados;
    const erro = (dados && dados.erro) || {};
    const e = new Error(erro.mensagem || 'Erro ao carregar os dados.');
    e.status = xhr.status;
    e.codigo = erro.codigo;
    throw e;
  }

  const ordenar = (lista) => [...lista].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
  const nomes = (lista) => lista.map((x) => x.nome);

  function carregarTudo() {
    const eu = pegar('/api/auth/me').usuario;
    if (eu.deve_trocar_senha) {
      const e = new Error('Troca de senha obrigatória.');
      e.codigo = 'TROCA_SENHA_OBRIGATORIA';
      throw e;
    }
    const pode = (...chaves) => eu.master || chaves.some((c) => eu.permissoes[c]);
    const ler = (caminho, ...chaves) => (pode(...chaves) ? pegar(caminho) : null);

    estado.usuarioAtual = {
      id: eu.id, nome: eu.nome, login: '', cpf: '', email: '', ativo: true, master: eu.master, perfil_id: 'atual',
    };
    estado.perfilAtual = { id: 'atual', nome: eu.perfil, permissoes: eu.permissoes, editavel: true, predefinido: false };

    const cadastros = ['ver_docentes', 'ver_faltas', 'cadastrar_docente', 'editar_docente', 'registrar_falta', 'editar_falta'];
    const disciplinas = ler('/api/disciplinas', ...cadastros, 'gerenciar_disciplinas');
    const cursos = ler('/api/cursos', ...cadastros, 'gerenciar_cursos');
    const justificativas = ler('/api/justificativas', 'ver_justificativas', 'registrar_falta', 'editar_falta', 'editar_justificativas', 'gerenciar_justificativas');
    estado.info.disciplinas = disciplinas ? disciplinas.disciplinas : [];
    estado.info.cursos = cursos ? cursos.cursos : [];
    estado.info.justificativas = justificativas ? justificativas.justificativas : [];
    estado.disciplinas = nomes(estado.info.disciplinas);
    estado.cursos = nomes(estado.info.cursos);
    estado.justificativas = nomes(estado.info.justificativas);

    const docentes = ler('/api/docentes', ...cadastros);
    estado.docentes = (docentes ? docentes.docentes : []).map((d) => ({
      id: d.id,
      nome: d.nome,
      disciplinas: nomes(d.disciplinas),
      cursos: nomes(d.cursos),
      aulas: d.aulas,
      ativo: d.ativo,
      cod_prof: d.cod_prof,
      origem: d.origem,
      total_faltas: d.total_faltas,
    }));

    estado.faltas = [];
    if (pode('ver_faltas')) {
      let pagina = 1;
      let total = 1;
      while (pagina <= total) {
        const r = pegar(`/api/faltas?de=2000-01-01&porPagina=200&pagina=${pagina}`);
        total = r.totalPaginas;
        for (const f of r.itens) {
          estado.faltas.push({
            id: f.id,
            docenteId: f.docente.id,
            disciplina: f.disciplina.nome,
            curso: f.curso.nome,
            quantidadeFaltas: f.quantidade,
            justificada: f.justificada,
            justificativa: f.justificativa ? f.justificativa.nome : '',
            observacoes: f.observacoes || '',
            data: f.data,
            horarioInicio: f.horario_inicio || '',
            horarioFim: f.horario_fim || '',
            registrado_por: f.registrado_por.nome,
          });
        }
        pagina += 1;
      }
    }

    const perfis = ler('/api/perfis', 'gerenciar_perfis', 'gerenciar_usuarios', 'editar_usuario');
    estado.perfis = (perfis ? perfis.perfis : []).map((p) => ({
      id: p.id, nome: p.nome, descricao: p.descricao || '', permissoes: p.permissoes || {},
      editavel: true, predefinido: !!p.predefinido, master: false,
    }));
    const usuarios = ler('/api/usuarios', 'gerenciar_usuarios');
    estado.usuarios = (usuarios ? usuarios.usuarios : []).map((u) => ({
      id: u.id, nome: u.nome, cpf: u.cpf || '', login: u.cpf || '', email: '', perfil_id: u.perfil.id,
      ativo: u.ativo, master: false, ultimo_login: u.ultimo_login, data_cadastro: u.criado_em,
      deve_trocar_senha: u.deve_trocar_senha,
    }));
  }

  function tratarFalhaDeCarga(e) {
    if (e.status === 401 || e.codigo === 'TROCA_SENHA_OBRIGATORIA') {
      window.location.replace(PAGINA_DE_LOGIN);
      return;
    }
    alert(`❌ Não foi possível carregar os dados do sistema.\n\n${e.message}`);
  }

  function naoConectado(nome) {
    return () => {
      throw new Error(`${nome}: a gravação pelo servidor entra no próximo pacote da Sprint 4.`);
    };
  }

  try {
    carregarTudo();
  } catch (e) {
    tratarFalhaDeCarga(e);
  }

  // ---------- interface compatível com o app.js ----------
  const sobre = (chave, nome) => estado.info[chave].find((x) => x.nome === nome);
  return {
    get usuarios() { return estado.usuarios; },
    get perfis() { return estado.perfis; },
    get disciplinas() { return estado.disciplinas; },
    get cursos() { return estado.cursos; },
    get justificativas() { return estado.justificativas; },
    get docentes() { return estado.docentes; },
    get faltas() { return estado.faltas; },
    get logs() { return estado.logs; },

    getUsuarioAtual: () => estado.usuarioAtual,
    setUsuarioAtual: () => {},
    getUsuarioPorId: (id) => estado.usuarios.find((u) => u.id === id) || (estado.usuarioAtual && estado.usuarioAtual.id === id ? estado.usuarioAtual : undefined),
    getPerfilPorId: (id) => (id === 'atual' ? estado.perfilAtual : estado.perfis.find((p) => p.id === id)),
    getNomePerfil: (id) => (id === 'atual' ? estado.perfilAtual.nome : (estado.perfis.find((p) => p.id === id) || {}).nome || 'Sem perfil'),
    getDocentePorId: (id) => estado.docentes.find((d) => d.id === id),
    getDisciplinasPorDocente: (id) => (estado.docentes.find((d) => d.id === id) || { disciplinas: [] }).disciplinas,
    getCursosPorDocente: (id) => (estado.docentes.find((d) => d.id === id) || { cursos: [] }).cursos,
    getDisciplinasOrdenadas: () => ordenar(estado.disciplinas),
    getCursosOrdenados: () => ordenar(estado.cursos),
    getJustificativasOrdenadas: () => ordenar(estado.justificativas),
    disciplinaEmUso: (nome) => !!(sobre('disciplinas', nome) || {}).em_uso,
    cursoEmUso: (nome) => !!(sobre('cursos', nome) || {}).em_uso,
    justificativaEmUso: (nome) => !!(sobre('justificativas', nome) || {}).em_uso,

    // O servidor registra o log sozinho; o navegador não guarda mais nada.
    registrarLog: () => {},
    salvar: () => true,
    autenticarUsuario: naoConectado('autenticarUsuario'),

    logout() {
      try {
        fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin', keepalive: true });
      } catch { /* a sessão expira sozinha */ }
    },

    // Gravações: pacote 3 (cadastros, docentes e faltas) e pacote 4 (usuários e perfis).
    adicionarDisciplina: naoConectado('adicionarDisciplina'),
    adicionarCurso: naoConectado('adicionarCurso'),
    adicionarJustificativa: naoConectado('adicionarJustificativa'),
    removerDisciplina: naoConectado('removerDisciplina'),
    removerCurso: naoConectado('removerCurso'),
    adicionarDocente: naoConectado('adicionarDocente'),
    atualizarDocente: naoConectado('atualizarDocente'),
    removerDocente: naoConectado('removerDocente'),
    adicionarFalta: naoConectado('adicionarFalta'),
    atualizarFalta: naoConectado('atualizarFalta'),
    removerFalta: naoConectado('removerFalta'),
    adicionarUsuario: naoConectado('adicionarUsuario'),
    atualizarUsuario: naoConectado('atualizarUsuario'),
    removerUsuario: naoConectado('removerUsuario'),
    usuarioPodeSerExcluido: naoConectado('usuarioPodeSerExcluido'),
    adicionarPerfil: naoConectado('adicionarPerfil'),
    atualizarPerfil: naoConectado('atualizarPerfil'),
    removerPerfil: naoConectado('removerPerfil'),
  };
})();

window.SistemaStorage = SistemaStorage;
