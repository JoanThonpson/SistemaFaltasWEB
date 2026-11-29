'use strict';

/**
 * Catálogo ÚNICO das 23 permissões do sistema.
 * Usado pelo servidor (middlewares/permissoes.js), pelo editor de perfis da tela
 * (GET /api/perfis/permissoes) e conferido nos testes contra o seed.
 */

const ROTULOS = {
  ver_faltas: 'visualizar faltas',
  registrar_falta: 'registrar faltas',
  editar_falta: 'editar faltas',
  excluir_falta: 'excluir faltas',
  ver_docentes: 'visualizar docentes',
  cadastrar_docente: 'cadastrar docentes',
  editar_docente: 'editar docentes',
  excluir_docente: 'excluir docentes',
  cadastrar_aula: 'cadastrar hora/aula (quantidade de aulas)',
  ver_justificativas: 'visualizar justificativas',
  editar_justificativas: 'cadastrar ou editar justificativas',
  ver_relatorios: 'visualizar relatórios',
  gerar_relatorio_pdf: 'gerar relatórios em PDF',
  acessar_configuracoes: 'acessar as configurações',
  gerenciar_disciplinas: 'gerenciar disciplinas',
  gerenciar_cursos: 'gerenciar cursos',
  gerenciar_justificativas: 'gerenciar justificativas',
  gerenciar_usuarios: 'gerenciar usuários',
  editar_usuario: 'editar usuários',
  resetar_senhas: 'redefinir senhas',
  visualizar_logs: 'visualizar os logs',
  gerenciar_perfis: 'gerenciar perfis',
  gerenciar_dados: 'acessar a tela Dados (sincronização e backup)',
};

const GRUPOS = [
  { id: 'faltas', titulo: 'Controle de faltas', chaves: ['ver_faltas', 'registrar_falta', 'editar_falta', 'excluir_falta'] },
  {
    id: 'docentes',
    titulo: 'Dados do docente',
    chaves: ['ver_docentes', 'cadastrar_docente', 'editar_docente', 'excluir_docente', 'cadastrar_aula'],
  },
  { id: 'justificativas', titulo: 'Justificativas', chaves: ['ver_justificativas', 'editar_justificativas'] },
  { id: 'relatorios', titulo: 'Relatórios e estatísticas', chaves: ['ver_relatorios', 'gerar_relatorio_pdf'] },
  {
    id: 'configuracoes',
    titulo: 'Configurações',
    chaves: [
      'acessar_configuracoes',
      'gerenciar_disciplinas',
      'gerenciar_cursos',
      'gerenciar_justificativas',
      'gerenciar_usuarios',
      'editar_usuario',
      'resetar_senhas',
      'visualizar_logs',
      'gerenciar_perfis',
      'gerenciar_dados',
    ],
  },
];

const CHAVES = Object.keys(ROTULOS);

// Conferência ao carregar: toda permissão está em exatamente um grupo.
const nosGrupos = GRUPOS.flatMap((g) => g.chaves);
const faltando = CHAVES.filter((c) => !nosGrupos.includes(c));
const sobrando = nosGrupos.filter((c) => !CHAVES.includes(c));
const repetidas = nosGrupos.filter((c, i) => nosGrupos.indexOf(c) !== i);
if (faltando.length > 0 || sobrando.length > 0 || repetidas.length > 0) {
  throw new Error(
    `Catálogo de permissões inconsistente. Fora dos grupos: [${faltando}]; desconhecidas: [${sobrando}]; repetidas: [${repetidas}]`
  );
}

/** Catálogo para o editor de perfis: grupos com o rótulo de tela (primeira letra maiúscula). */
function catalogo() {
  return GRUPOS.map((g) => ({
    id: g.id,
    titulo: g.titulo,
    permissoes: g.chaves.map((chave) => ({
      chave,
      rotulo: ROTULOS[chave].charAt(0).toUpperCase() + ROTULOS[chave].slice(1),
    })),
  }));
}

module.exports = { ROTULOS, GRUPOS, CHAVES, catalogo };