'use strict';

/**
 * Copia o Bootstrap e o FontAwesome para frontend/vendor, para o sistema funcionar SEM internet.
 * Rode uma vez (de dentro da pasta backend):   node scripts/copiar-bibliotecas.js
 * Depois faça commit da pasta frontend/vendor.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execSync } = require('node:child_process');

const VERSOES = { bootstrap: '5.3.0', fontawesome: '6.4.0' };
const destino = path.resolve(__dirname, '..', '..', 'frontend', 'vendor');

// VENDOR_NODE_MODULES: usado nos testes, para não baixar nada.
let nodeModules = process.env.VENDOR_NODE_MODULES;
let temporaria = null;
if (!nodeModules) {
  temporaria = fs.mkdtempSync(path.join(os.tmpdir(), 'vendor-'));
  console.log('Baixando as bibliotecas do npm (precisa de internet só agora)...');
  execSync(
    `npm install --no-audit --no-fund --silent bootstrap@${VERSOES.bootstrap} @fortawesome/fontawesome-free@${VERSOES.fontawesome}`,
    { cwd: temporaria, stdio: 'inherit' }
  );
  nodeModules = path.join(temporaria, 'node_modules');
}

// Tira a linha "sourceMappingURL": sem ela o navegador não procura arquivos .map que não existem.
const semMapa = (texto) => texto.replace(/\/\*# sourceMappingURL=.*?\*\//g, '').replace(/\/\/# sourceMappingURL=.*$/gm, '');

function copiarArquivo(origem, destinoRelativo) {
  const completo = path.join(destino, destinoRelativo);
  fs.mkdirSync(path.dirname(completo), { recursive: true });
  const ehTexto = /\.(css|js)$/.test(origem);
  if (ehTexto) fs.writeFileSync(completo, semMapa(fs.readFileSync(origem, 'utf8')));
  else fs.copyFileSync(origem, completo);
  console.log('  ok', path.relative(path.resolve(__dirname, '..', '..'), completo));
}

copiarArquivo(path.join(nodeModules, 'bootstrap', 'dist', 'css', 'bootstrap.min.css'), 'bootstrap/css/bootstrap.min.css');
copiarArquivo(path.join(nodeModules, 'bootstrap', 'dist', 'js', 'bootstrap.bundle.min.js'), 'bootstrap/js/bootstrap.bundle.min.js');

const fa = path.join(nodeModules, '@fortawesome', 'fontawesome-free');
copiarArquivo(path.join(fa, 'css', 'all.min.css'), 'fontawesome/css/all.min.css');
for (const arquivo of fs.readdirSync(path.join(fa, 'webfonts'))) {
  if (/\.(woff2|ttf)$/.test(arquivo)) copiarArquivo(path.join(fa, 'webfonts', arquivo), `fontawesome/webfonts/${arquivo}`);
}

if (temporaria) fs.rmSync(temporaria, { recursive: true, force: true });
console.log('\nPronto. Agora faça commit da pasta frontend/vendor.');
