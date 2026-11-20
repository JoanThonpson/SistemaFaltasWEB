'use strict';

const crypto = require('node:crypto');

/**
 * Senha temporária de 16 caracteres, sem caracteres ambíguos (0/O, 1/l/I).
 * Sempre tem minúscula, maiúscula, número e caractere especial.
 */
function gerarSenhaTemporaria() {
  const grupos = ['abcdefghijkmnopqrstuvwxyz', 'ABCDEFGHJKLMNPQRSTUVWXYZ', '23456789', '!@#$%*?'];
  const todos = grupos.join('');
  const chars = grupos.map((g) => g[crypto.randomInt(g.length)]);
  while (chars.length < 16) chars.push(todos[crypto.randomInt(todos.length)]);
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

module.exports = { gerarSenhaTemporaria };