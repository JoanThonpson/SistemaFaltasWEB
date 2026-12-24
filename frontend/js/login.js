// js/login.js - VERSÃO CORRIGIDA
console.log('Login carregado');

// VARIÁVEL DE CONTROLE GLOBAL
let _processandoLogin = false;

document.addEventListener('DOMContentLoaded', function() {
    console.log('Login inicializado');
    
    // Inicializar dropdown
    const select = document.getElementById('tipoAcessoSelect');
    if (select) {
        select.value = '';
        select.addEventListener('change', function() {
            mostrarFormulario(this.value);
        });
    }
    
    // Exportar funções globais
    window.togglePassword = togglePassword;
});

// Mostrar formulário baseado no tipo
function mostrarFormulario(tipo) {
    const container = document.getElementById('formContainer');
    if (!container) return;
    
    container.innerHTML = '';
    
    if (tipo === 'cpf') {
        container.innerHTML = criarFormularioCPF();
        configurarFormularioCPF();
    } else if (tipo === 'admin') {
        container.innerHTML = criarFormularioAdmin();
        configurarFormularioAdmin();
    }
}

// Criar HTML do formulário CPF
function criarFormularioCPF() {
    return `
        <div class="mb-4">
            <h5 class="fw-bold text-center">
                <i class="fas fa-user me-2 text-primary"></i>
                Acesso Usuário
            </h5>
            <p class="text-muted text-center small">Digite seu CPF e senha</p>
        </div>
        
        <form id="loginFormCpf">
            <div class="mb-3">
                <label class="form-label fw-bold">CPF:</label>
                <div class="input-group">
                    <span class="input-group-text"><i class="fas fa-user"></i></span>
                    <input type="text" id="cpf" class="form-control" placeholder="Digite seu CPF" required>
                </div>
            </div>
            
            <div class="mb-3">
                <label class="form-label fw-bold">Senha:</label>
                <div class="input-group">
                    <span class="input-group-text"><i class="fas fa-key"></i></span>
                    <input type="password" id="passwordCpf" class="form-control" placeholder="Digite sua senha" required>
                    <button type="button" class="btn btn-outline-secondary" onclick="togglePassword('passwordCpf')">
                        <i class="fas fa-eye"></i>
                    </button>
                </div>
            </div>
            
            <div class="mb-4">
                <div class="form-check">
                    <input class="form-check-input" type="checkbox" id="rememberMeCpf">
                    <label class="form-check-label" for="rememberMeCpf">Lembrar-me</label>
                </div>
            </div>
            
            <div class="d-grid gap-2">
                <button type="submit" class="btn btn-primary btn-lg">
                    <i class="fas fa-sign-in-alt me-2"></i> Entrar
                </button>
            </div>
        </form>
    `;
}

// Criar HTML do formulário Admin
function criarFormularioAdmin() {
    return `
        <div class="mb-4">
            <h5 class="fw-bold text-center">
                <i class="fas fa-user-shield me-2 text-warning"></i>
                Acesso Técnico
            </h5>
            <p class="text-muted text-center small">Acesso administrativo completo</p>
        </div>
        
        <form id="loginFormAdmin">
            <div class="mb-3">
                <label class="form-label fw-bold">Usuário Admin:</label>
                <div class="input-group">
                    <span class="input-group-text"><i class="fas fa-user-tie"></i></span>
                    <input type="text" class="form-control" value="admin" readonly>
                </div>
                <div class="form-text small">Usuário fixo para administradores</div>
            </div>
            
            <div class="mb-4">
                <label class="form-label fw-bold">Senha:</label>
                <div class="input-group">
                    <span class="input-group-text"><i class="fas fa-key"></i></span>
                    <input type="password" id="passwordAdmin" class="form-control" placeholder="Digite a senha admin" required>
                    <button type="button" class="btn btn-outline-secondary" onclick="togglePassword('passwordAdmin')">
                        <i class="fas fa-eye"></i>
                    </button>
                </div>
            </div>
            
            <div class="d-grid gap-2">
                <button type="submit" class="btn btn-warning btn-lg">
                    <i class="fas fa-sign-in-alt me-2"></i> Entrar como Admin
                </button>
            </div>
        </form>
    `;
}

// Configurar eventos do formulário CPF
function configurarFormularioCPF() {
    setTimeout(() => {
        const form = document.getElementById('loginFormCpf');
        const cpfInput = document.getElementById('cpf');
        
        if (form) {
            form.addEventListener('submit', function(e) {
                e.preventDefault();
                fazerLoginCPF(); // ✅ NOVA FUNÇÃO
            });
        }
        
        if (cpfInput) {
            cpfInput.focus();
            
            // Adicionar máscara de CPF
            cpfInput.addEventListener('input', function(e) {
                let value = e.target.value.replace(/\D/g, '');
                
                if (value.length > 3) {
                    value = value.replace(/^(\d{3})(\d)/, '$1.$2');
                }
                if (value.length > 6) {
                    value = value.replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3');
                }
                if (value.length > 9) {
                    value = value.replace(/^(\d{3})\.(\d{3})\.(\d{3})(\d)/, '$1.$2.$3-$4');
                }
                if (value.length > 11) {
                    value = value.substring(0, 14);
                }
                
                e.target.value = value;
            });
        }
    }, 10);
}

// Configurar eventos do formulário Admin
function configurarFormularioAdmin() {
    setTimeout(() => {
        const form = document.getElementById('loginFormAdmin');
        const senhaInput = document.getElementById('passwordAdmin');
        
        if (form) {
            form.addEventListener('submit', function(e) {
                e.preventDefault();
                fazerLoginAdmin();
            });
        }
        
        if (senhaInput) {
            senhaInput.focus();
        }
    }, 10);
}


// Função para fazer login Admin/Usuário

// ---------------------------------------------------------------------------
// Login pela API (Sprint 4). A sessão fica num cookie httpOnly: não há mais senha no navegador.
// ---------------------------------------------------------------------------
let _senhaTemporaria = null; // senha usada no login; necessária para a troca obrigatória

function aposLoginComSucesso(usuario, senhaDigitada) {
    if (usuario.deve_trocar_senha) {
        _senhaTemporaria = senhaDigitada;
        mostrarModalTrocaSenha(usuario);
        return;
    }
    window.location.href = 'sistema.html';
}

async function fazerLoginAdmin() {
    if (_processandoLogin) return;
    const senha = (document.getElementById('passwordAdmin') || {}).value || '';
    if (!senha) { alert('❌ Digite a senha!'); return; }

    _processandoLogin = true;
    try {
        const { usuario } = await Api.post('/api/auth/login', { login: 'admin', senha });
        aposLoginComSucesso(usuario, senha);
    } catch (e) {
        alert('❌ ' + Api.texto(e));
    } finally {
        _processandoLogin = false;
    }
}

async function fazerLoginCPF() {
    if (_processandoLogin) return;
    const cpf = ((document.getElementById('cpf') || {}).value || '').trim();
    const senha = (document.getElementById('passwordCpf') || {}).value || '';
    if (cpf.replace(/\D/g, '').length < 11) { alert('❌ Digite o CPF completo!'); return; }
    if (!senha) { alert('❌ Digite a senha!'); return; }

    _processandoLogin = true;
    try {
        const { usuario } = await Api.post('/api/auth/login', { cpf, senha });
        aposLoginComSucesso(usuario, senha);
    } catch (e) {
        alert('❌ ' + Api.texto(e));
    } finally {
        _processandoLogin = false;
    }
}

function togglePassword(inputId) {
    const input = document.getElementById(inputId);
    if (!input) {
        console.log('Input não encontrado:', inputId);
        return;
    }
    
    const button = input.nextElementSibling;
    const icon = button.querySelector('i');
    
    if (input.type === 'password') {
        input.type = 'text';
        icon.classList.replace('fa-eye', 'fa-eye-slash');
        console.log('Mostrando senha');
    } else {
        input.type = 'password';
        icon.classList.replace('fa-eye-slash', 'fa-eye');
        console.log('Ocultando senha');
    }
}

//FUNÇÃO PARA MOSTRAR O MODAL DE TROCA DE SENHA


function mostrarModalTrocaSenha(usuario) {
    window.usuarioTrocaSenha = usuario;
    document.getElementById('novaSenha').value = '';
    document.getElementById('confirmarNovaSenha').value = '';
    const elemento = document.getElementById('trocarSenhaModal');
    bootstrap.Modal.getOrCreateInstance(elemento, { backdrop: 'static', keyboard: false }).show();
}

async function salvarNovaSenha() {
    const nova = document.getElementById('novaSenha').value;
    const confirmacao = document.getElementById('confirmarNovaSenha').value;
    if (!nova) { alert('❌ Digite a nova senha!'); return; }
    if (nova !== confirmacao) { alert('❌ As senhas não conferem!'); return; }

    try {
        await Api.post('/api/auth/trocar-senha', { senhaAtual: _senhaTemporaria, novaSenha: nova });
        _senhaTemporaria = null;
        mostrarAviso('✅ Senha alterada com sucesso!');
        setTimeout(() => { window.location.href = 'sistema.html'; }, 1200); // a sessão continua válida
    } catch (e) {
        alert('❌ ' + Api.texto(e));
    }
}
