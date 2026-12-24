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
      editavel: true, predefinido: !!p.predefinido, master: false, total_usuarios: p.total_usuarios,
    }));
    const usuarios = ler('/api/usuarios', 'gerenciar_usuarios');
    estado.usuarios = (usuarios ? usuarios.usuarios : []).map((u) => ({
      id: u.id, nome: u.nome, cpf: u.cpf || '', login: u.cpf || '', email: '', perfil_id: u.perfil.id,
      ativo: u.ativo, master: false, ultimo_login: u.ultimo_login, data_cadastro: u.criado_em,
      deve_trocar_senha: u.deve_trocar_senha,
    }));
  }


  // ---------- gravação (também síncrona: a tela espera a resposta e mostra a mensagem do servidor) ----------
  let ultimoErro = null;

  function enviar(metodo, caminho, corpo) {
    const xhr = new XMLHttpRequest();
    xhr.open(metodo, caminho, false);
    xhr.setRequestHeader('Accept', 'application/json');
    if (corpo !== undefined) {
      xhr.setRequestHeader('Content-Type', 'application/json; charset=utf-8');
      xhr.send(JSON.stringify(corpo));
    } else {
      xhr.send();
    }
    let dados = null;
    try { dados = JSON.parse(xhr.responseText); } catch { dados = null; }
    if (xhr.status >= 200 && xhr.status < 300) return dados;
    const erro = (dados && dados.erro) || {};
    const e = new Error(erro.mensagem || 'Erro inesperado. Tente novamente.');
    e.status = xhr.status;
    e.codigo = erro.codigo;
    e.detalhes = erro.detalhes;
    throw e;
  }

  /** Executa uma gravação. Devolve o resultado, ou false (guardando a mensagem do servidor). */
  function gravar(acao) {
    ultimoErro = null;
    try {
      const resultado = acao();
      carregarTudo(); // atualiza a cópia em memória com o que o servidor guardou
      return resultado;
    } catch (e) {
      if (e.status === 401 && e.codigo === 'NAO_AUTENTICADO') {
        window.location.replace(PAGINA_DE_LOGIN);
        return false;
      }
      const varias = Array.isArray(e.detalhes) && e.detalhes.length > 1 && e.detalhes.every((d) => typeof d === 'string');
      ultimoErro = varias ? e.detalhes.join('\n') : e.message;
      return false;
    }
  }

  const SINGULAR = { disciplinas: 'disciplina', cursos: 'curso', justificativas: 'justificativa' };
  const idDe = (chave, nome) => {
    const item = estado.info[chave].find((i) => i.nome === nome);
    return item ? item.id : undefined;
  };
  function criarCadastro(chave, nome) {
    const novo = enviar('POST', `/api/${chave}`, { nome })[SINGULAR[chave]];
    estado.info[chave].push(novo);
    estado[chave].push(novo.nome);
    return novo.id;
  }
  // Nomes que ainda não existem (digitados no formulário do docente) são cadastrados antes.
  const garantirIds = (chave, lista) => lista.map((nome) => { const id = idDe(chave, nome); return id !== undefined ? id : criarCadastro(chave, nome); });
  const podeAulas = () => !!(estado.usuarioAtual.master || (estado.perfilAtual.permissoes || {}).cadastrar_aula);

  const adicionarCadastro = (chave) => (nome) => gravar(() => { criarCadastro(chave, nome); return true; });
  const removerCadastro = (chave) => (nome) => gravar(() => {
    const id = idDe(chave, nome);
    if (id === undefined) throw new Error('Item não encontrado. Atualize a página.');
    enviar('DELETE', `/api/${chave}/${id}`);
    return true;
  });
  const renomearCadastro = (chave) => (atual, novo) => gravar(() => {
    const id = idDe(chave, atual);
    if (id === undefined) throw new Error('Item não encontrado. Atualize a página.');
    enviar('PUT', `/api/${chave}/${id}`, { nome: novo });
    return true;
  });

  function adicionarDocente(d) {
    return gravar(() => {
      const corpo = { nome: d.nome, disciplinas: garantirIds('disciplinas', d.disciplinas || []), cursos: garantirIds('cursos', d.cursos || []) };
      if (podeAulas() && Number.isInteger(d.aulas)) corpo.aulas = d.aulas; // sem a permissão, o servidor guarda 0
      const { docente } = enviar('POST', '/api/docentes', corpo);
      if (d.ativo === false) enviar('PUT', `/api/docentes/${docente.id}`, { ativo: false });
      return docente.id;
    });
  }

  function atualizarDocente(id, d) {
    return gravar(() => {
      const atual = estado.docentes.find((x) => x.id === id);
      if (!atual) throw new Error('Docente não encontrado. Atualize a página.');
      const corpo = {
        disciplinas: garantirIds('disciplinas', d.disciplinas !== undefined ? d.disciplinas : atual.disciplinas),
        cursos: garantirIds('cursos', d.cursos !== undefined ? d.cursos : atual.cursos),
      };
      if (d.nome !== undefined && d.nome !== atual.nome) corpo.nome = d.nome;
      if (d.aulas !== undefined && d.aulas !== atual.aulas && podeAulas()) corpo.aulas = d.aulas;
      if (d.ativo !== undefined && d.ativo !== atual.ativo) corpo.ativo = d.ativo;
      enviar('PUT', `/api/docentes/${id}`, corpo);
      return true;
    });
  }

  const removerDocente = (id) => gravar(() => { enviar('DELETE', `/api/docentes/${id}`); return true; });

  function corpoFalta(f) {
    const justificada = !!f.justificada;
    return {
      docente_id: Number(f.docenteId),
      disciplina_id: idDe('disciplinas', f.disciplina),
      curso_id: idDe('cursos', f.curso),
      quantidade: Number(f.quantidadeFaltas),
      data: f.data,
      justificada,
      justificativa_id: justificada ? (idDe('justificativas', f.justificativa) ?? null) : null,
      observacoes: f.observacoes || null,
      horario_inicio: f.horarioInicio || null,
      horario_fim: f.horarioFim || null,
    };
  }
  const adicionarFalta = (f) => gravar(() => enviar('POST', '/api/faltas', corpoFalta(f)).falta.id);
  const atualizarFalta = (id, f) => gravar(() => {
    const atual = estado.faltas.find((x) => x.id === id) || {};
    enviar('PUT', `/api/faltas/${id}`, corpoFalta({ ...atual, ...f }));
    return true;
  });
  const removerFalta = (id) => gravar(() => { enviar('DELETE', `/api/faltas/${id}`); return true; });

  // ---------- usuários (o servidor gera a senha temporária) ----------
  let senhaTemporariaPendente = null;
  function guardarSenha(resposta) { senhaTemporariaPendente = resposta && resposta.senhaTemporaria ? resposta.senhaTemporaria : null; }

  const adicionarUsuario = (d) => gravar(() => {
    const r = enviar('POST', '/api/usuarios', { nome: d.nome, cpf: d.cpf, perfil_id: Number(d.perfil_id) });
    guardarSenha(r);
    if (d.ativo === false) enviar('PUT', `/api/usuarios/${r.usuario.id}`, { ativo: false });
    return r.usuario.id;
  });
  const atualizarUsuario = (id, d) => gravar(() => {
    const atual = estado.usuarios.find((u) => u.id === id) || {};
    const corpo = {};
    if (d.nome !== undefined && d.nome !== atual.nome) corpo.nome = d.nome;
    if (d.cpf !== undefined && d.cpf !== atual.cpf) corpo.cpf = d.cpf;
    if (d.perfil_id !== undefined && Number(d.perfil_id) !== atual.perfil_id) corpo.perfil_id = Number(d.perfil_id);
    if (d.ativo !== undefined && d.ativo !== atual.ativo) corpo.ativo = d.ativo;
    if (Object.keys(corpo).length > 0) enviar('PUT', `/api/usuarios/${id}`, corpo);
    return true;
  });
  const removerUsuario = (id) => gravar(() => { enviar('DELETE', `/api/usuarios/${id}`); return true; });
  const resetarSenhaUsuario = (id) => gravar(() => { guardarSenha(enviar('POST', `/api/usuarios/${id}/resetar-senha`, {})); return true; });

  // ---------- perfis, catálogo de permissões e logs ----------
  const adicionarPerfil = (d) => gravar(() => {
    const corpo = { nome: d.nome };
    if (d.descricao) corpo.descricao = d.descricao;
    return enviar('POST', '/api/perfis', corpo).perfil.id; // perfil novo nasce sem permissões
  });
  const atualizarPerfil = (id, d) => gravar(() => {
    const atual = estado.perfis.find((p) => p.id === id);
    if (!atual) throw new Error('Perfil não encontrado. Atualize a página.');
    const corpo = {};
    if (!atual.predefinido) {
      if (d.nome !== undefined && d.nome !== atual.nome) corpo.nome = d.nome;
      if (d.descricao !== undefined && (d.descricao || '') !== (atual.descricao || '')) corpo.descricao = d.descricao;
    }
    if (d.permissoes) {
      const mudancas = {};
      for (const [chave, valor] of Object.entries(d.permissoes)) {
        if (!!atual.permissoes[chave] !== !!valor) mudancas[chave] = !!valor;
      }
      if (Object.keys(mudancas).length > 0) corpo.permissoes = mudancas;
    }
    if (Object.keys(corpo).length > 0) enviar('PUT', `/api/perfis/${id}`, corpo);
    return true;
  });
  const removerPerfil = (id) => gravar(() => { enviar('DELETE', `/api/perfis/${id}`); return true; });

  let catalogoPermissoes = null;
  const getCatalogoPermissoes = () => {
    if (!catalogoPermissoes) catalogoPermissoes = pegar('/api/perfis/permissoes').grupos;
    return catalogoPermissoes;
  };
  const buscarLogs = (filtros) => {
    const consulta = new URLSearchParams();
    Object.entries(filtros).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') consulta.set(k, v); });
    return pegar(`/api/logs?${consulta.toString()}`);
  };
  const getOpcoesLogs = () => pegar('/api/logs/opcoes');

  // ---------- exportação de relatórios: o servidor confere a permissão e registra no log ----------
  const isoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const dataParaApi = (v) => (Object.prototype.toString.call(v) === '[object Date]' ? isoLocal(v) : (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : undefined));
  function registrarExportacao(relatorio, de, ate) {
    ultimoErro = null;
    try {
      enviar('POST', '/api/relatorios/exportacoes', { relatorio, de: dataParaApi(de), ate: dataParaApi(ate) });
      return true;
    } catch (e) {
      if (e.status === 401 && e.codigo === 'NAO_AUTENTICADO') { window.location.replace(PAGINA_DE_LOGIN); return false; }
      ultimoErro = e.message;
      return false;
    }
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

    // Gravações de cadastros, docentes e faltas (pacote 3).
    adicionarDisciplina: adicionarCadastro('disciplinas'),
    adicionarCurso: adicionarCadastro('cursos'),
    adicionarJustificativa: adicionarCadastro('justificativas'),
    removerDisciplina: removerCadastro('disciplinas'),
    removerCurso: removerCadastro('cursos'),
    renomearDisciplina: renomearCadastro('disciplinas'),
    renomearCurso: renomearCadastro('cursos'),
    renomearJustificativa: renomearCadastro('justificativas'),
    adicionarDocente,
    atualizarDocente,
    removerDocente,
    adicionarFalta,
    atualizarFalta,
    removerFalta,
    get ultimoErro() { return ultimoErro; },
    /** Mensagem do servidor para mostrar ao usuário (ou o texto padrão); consome o erro guardado. */
    mensagemDoErro(padrao) { const m = ultimoErro || padrao; ultimoErro = null; return m; },

    // Usuários (pacote 4A).
    adicionarUsuario,
    atualizarUsuario,
    removerUsuario,
    resetarSenhaUsuario,
    usuarioPodeSerExcluido: () => true, // quem decide é o servidor (a recusa traz o motivo)
    /** Senha temporária gerada pelo servidor (vale uma única leitura). */
    consumirSenhaTemporaria() { const s = senhaTemporariaPendente; senhaTemporariaPendente = null; return s; },

    // Perfis, catálogo de permissões e logs (pacote 4B).
    adicionarPerfil,
    atualizarPerfil,
    removerPerfil,
    getCatalogoPermissoes,
    buscarLogs,
    getOpcoesLogs,
    registrarExportacao,
  };
})();

window.SistemaStorage = SistemaStorage;
