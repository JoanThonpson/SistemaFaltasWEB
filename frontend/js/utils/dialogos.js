'use strict';

/**
 * Avisos e confirmações com o visual do sistema (no lugar das caixas feias do navegador).
 *  - alert("✅ ...") vira um aviso (toast) verde; "❌" vermelho; "⚠️" amarelo; o resto, azul.
 *  - confirmarAcao("texto") devolve uma Promise<boolean>:  if (await confirmarAcao("Excluir?")) { ... }
 * Se o Bootstrap não carregar, volta a usar as caixas nativas.
 */
(function () {
  const alertaNativo = window.alert.bind(window);
  const ICONES = { success: 'fa-check-circle', danger: 'fa-times-circle', warning: 'fa-exclamation-triangle', info: 'fa-info-circle' };
  const DURACAO = { success: 4000, info: 5000, warning: 7000, danger: 10000 };
  const TIPOS = { '✅': 'success', '❌': 'danger', '⚠️': 'warning', '⚠': 'warning' };

  /** Separa o emoji inicial (que define a cor) do texto da mensagem. */
  function classificar(mensagem) {
    const texto = String(mensagem === null || mensagem === undefined ? '' : mensagem);
    const achado = texto.match(/^\s*(✅|❌|⚠️|⚠|ℹ️|ℹ)\s*/u);
    if (!achado) return { tipo: 'info', texto };
    return { tipo: TIPOS[achado[1]] || 'info', texto: texto.slice(achado[0].length) };
  }

  const bootstrapPronto = () => typeof bootstrap !== 'undefined' && bootstrap.Toast && bootstrap.Modal;

  function recipiente() {
    let el = document.getElementById('avisosSistema');
    if (!el) {
      el = document.createElement('div');
      el.id = 'avisosSistema';
      el.className = 'toast-container position-fixed top-0 end-0 p-3';
      el.style.zIndex = '2000';
      document.body.appendChild(el);
    }
    return el;
  }

  function mostrarAviso(mensagem, opcoes = {}) {
    if (!bootstrapPronto() || !document.body) { alertaNativo(String(mensagem)); return; }
    const { tipo, texto } = classificar(mensagem);
    const tipoFinal = opcoes.tipo || tipo;

    const el = document.createElement('div');
    el.className = `toast align-items-center text-bg-${tipoFinal} border-0`;
    el.setAttribute('role', tipoFinal === 'danger' ? 'alert' : 'status');
    el.setAttribute('aria-live', tipoFinal === 'danger' ? 'assertive' : 'polite');

    const linha = document.createElement('div');
    linha.className = 'd-flex';
    const corpo = document.createElement('div');
    corpo.className = 'toast-body';
    corpo.style.whiteSpace = 'pre-line';
    const icone = document.createElement('i');
    icone.className = `fas ${ICONES[tipoFinal]} me-2`;
    corpo.appendChild(icone);
    corpo.appendChild(document.createTextNode(texto));
    const fechar = document.createElement('button');
    fechar.type = 'button';
    fechar.className = 'btn-close btn-close-white me-2 m-auto';
    fechar.setAttribute('data-bs-dismiss', 'toast');
    fechar.setAttribute('aria-label', 'Fechar');
    linha.appendChild(corpo);
    linha.appendChild(fechar);
    el.appendChild(linha);

    recipiente().appendChild(el);
    el.addEventListener('hidden.bs.toast', () => el.remove());
    new bootstrap.Toast(el, { delay: opcoes.duracao || DURACAO[tipoFinal] }).show();
  }

  /** Janela de confirmação. Devolve true (confirmou) ou false (cancelou ou fechou). */
  function confirmarAcao(mensagem, opcoes = {}) {
    if (!bootstrapPronto() || !document.body) return Promise.resolve(window.confirm(String(mensagem)));
    const texto = String(mensagem);
    const perigo = opcoes.perigo !== undefined ? opcoes.perigo : /exclu|remov|apag/i.test(texto);

    return new Promise((resolver) => {
      const el = document.createElement('div');
      el.className = 'modal fade';
      el.tabIndex = -1;
      el.style.zIndex = '2100';
      el.innerHTML = `
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content">
            <div class="modal-header">
              <h5 class="modal-title"><i class="fas fa-question-circle me-2"></i><span data-titulo></span></h5>
              <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Fechar"></button>
            </div>
            <div class="modal-body" data-mensagem></div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary" data-bs-dismiss="modal" data-cancelar></button>
              <button type="button" class="btn" data-confirmar></button>
            </div>
          </div>
        </div>`;
      el.querySelector('[data-titulo]').textContent = opcoes.titulo || 'Confirmação';
      const corpo = el.querySelector('[data-mensagem]');
      corpo.style.whiteSpace = 'pre-line';
      corpo.textContent = texto;
      el.querySelector('[data-cancelar]').textContent = opcoes.cancelar || 'Cancelar';
      const botao = el.querySelector('[data-confirmar]');
      botao.className = `btn ${perigo ? 'btn-danger' : 'btn-primary'}`;
      botao.textContent = opcoes.confirmar || (perigo ? 'Sim, excluir' : 'Confirmar');

      let resposta = false;
      botao.addEventListener('click', () => { resposta = true; modal.hide(); });
      el.addEventListener('shown.bs.modal', () => {
        const fundos = document.querySelectorAll('.modal-backdrop');
        if (fundos.length) fundos[fundos.length - 1].style.zIndex = '2090';
        botao.focus();
      });
      el.addEventListener('hidden.bs.modal', () => { el.remove(); resolver(resposta); });

      document.body.appendChild(el);
      const modal = new bootstrap.Modal(el, { backdrop: 'static', keyboard: true });
      modal.show();
    });
  }

  /** Janela com um campo de texto. Devolve o texto digitado (sem espaços nas pontas) ou null se cancelar. */
  function solicitarTexto(opcoes = {}) {
    if (!bootstrapPronto() || !document.body) {
      const r = window.prompt(`${opcoes.titulo || ''}\n\n${opcoes.detalhe || ''}`, opcoes.valorInicial || '');
      return Promise.resolve(r === null ? null : r.trim());
    }
    return new Promise((resolver) => {
      const el = document.createElement('div');
      el.className = 'modal fade';
      el.tabIndex = -1;
      el.style.zIndex = '2100';
      el.innerHTML = `
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content">
            <div class="modal-header">
              <h5 class="modal-title"><i class="fas fa-pen me-2"></i><span data-titulo></span></h5>
              <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Fechar"></button>
            </div>
            <div class="modal-body">
              <p class="text-muted mb-3" data-detalhe></p>
              <label class="form-label" data-rotulo></label>
              <input type="text" class="form-control" maxlength="150" data-campo>
              <div class="invalid-feedback">Informe um valor.</div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancelar</button>
              <button type="button" class="btn btn-primary" data-salvar>Salvar</button>
            </div>
          </div>
        </div>`;
      el.querySelector('[data-titulo]').textContent = opcoes.titulo || 'Informe o valor';
      const detalhe = el.querySelector('[data-detalhe]');
      detalhe.style.whiteSpace = 'pre-line';
      detalhe.textContent = opcoes.detalhe || '';
      detalhe.style.display = opcoes.detalhe ? '' : 'none';
      el.querySelector('[data-rotulo]').textContent = opcoes.rotulo || '';
      const campo = el.querySelector('[data-campo]');
      campo.value = opcoes.valorInicial || '';

      let resposta = null;
      const salvar = () => {
        const valor = campo.value.trim();
        if (!valor) { campo.classList.add('is-invalid'); campo.focus(); return; }
        resposta = valor;
        modal.hide();
      };
      el.querySelector('[data-salvar]').addEventListener('click', salvar);
      campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); salvar(); } });
      campo.addEventListener('input', () => campo.classList.remove('is-invalid'));
      el.addEventListener('shown.bs.modal', () => {
        const fundos = document.querySelectorAll('.modal-backdrop');
        if (fundos.length) fundos[fundos.length - 1].style.zIndex = '2090';
        campo.focus();
        campo.select();
      });
      el.addEventListener('hidden.bs.modal', () => { el.remove(); resolver(resposta); });

      document.body.appendChild(el);
      const modal = new bootstrap.Modal(el, { backdrop: 'static', keyboard: true });
      modal.show();
    });
  }

  window.mostrarAviso = mostrarAviso;
  window.confirmarAcao = confirmarAcao;
  window.solicitarTexto = solicitarTexto;
  window.alert = (mensagem) => mostrarAviso(mensagem);
  window.__dialogos = { classificar };
})();
