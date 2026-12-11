'use strict';

/**
 * Cliente da API (mesma origem). Mostra sempre a mensagem do servidor quando ele recusa algo.
 *   const dados = await Api.get('/api/docentes');
 *   try { await Api.post('/api/disciplinas', { nome }); } catch (e) { alert(e.mensagem); }
 */
const Api = (() => {
  class ErroApi extends Error {
    constructor(status, codigo, mensagem, detalhes) {
      super(mensagem);
      this.name = 'ErroApi';
      this.status = status;
      this.codigo = codigo;
      this.mensagem = mensagem;
      this.detalhes = detalhes;
    }
  }

  const PAGINA_DE_LOGIN = 'login.html';

  async function chamar(metodo, caminho, corpo) {
    const opcoes = { method: metodo, credentials: 'same-origin', headers: { Accept: 'application/json' } };
    if (corpo !== undefined) {
      opcoes.headers['Content-Type'] = 'application/json; charset=utf-8';
      opcoes.body = JSON.stringify(corpo);
    }

    let resposta;
    try {
      resposta = await fetch(caminho, opcoes);
    } catch {
      throw new ErroApi(0, 'SEM_CONEXAO', 'Não foi possível falar com o servidor. Verifique a rede e tente novamente.');
    }

    let dados = null;
    try {
      dados = await resposta.json();
    } catch {
      dados = null;
    }

    if (resposta.ok) return dados;

    const erro = dados && dados.erro ? dados.erro : {};
    const e = new ErroApi(
      resposta.status,
      erro.codigo || 'ERRO',
      erro.mensagem || 'Erro inesperado. Tente novamente.',
      erro.detalhes
    );
    if (erro.referencia) e.mensagem += ` (referência: ${erro.referencia})`;

    // Sessão caiu: volta para o login (menos na própria tela de login).
    const naTelaDeLogin = location.pathname.endsWith(PAGINA_DE_LOGIN);
    if (resposta.status === 401 && e.codigo === 'NAO_AUTENTICADO' && !naTelaDeLogin) {
      location.href = PAGINA_DE_LOGIN;
    }
    throw e;
  }

  return {
    ErroApi,
    get: (caminho) => chamar('GET', caminho),
    post: (caminho, corpo = {}) => chamar('POST', caminho, corpo),
    put: (caminho, corpo = {}) => chamar('PUT', caminho, corpo),
    delete: (caminho) => chamar('DELETE', caminho),
    /** Texto pronto para mostrar ao usuário (junta as várias mensagens de validação, se houver). */
    texto(e) {
      if (e && Array.isArray(e.detalhes) && e.detalhes.every((d) => typeof d === 'string') && e.detalhes.length > 1) {
        return e.detalhes.join('\n');
      }
      return (e && e.mensagem) || 'Erro inesperado.';
    },
  };
})();
