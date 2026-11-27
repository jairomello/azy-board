import type { StatusCategory } from '@azy-board/domain'

/**
 * Cores das categorias de status (como no Jira): A fazer em cinza, Em andamento em
 * azul e Concluído em verde. Usadas nos chips do mapeamento e nas zonas do arrasto.
 */
export const STATUS_CATEGORY_CHIP: Record<StatusCategory, string> = {
  TODO: 'bg-slate-100 text-slate-700 ring-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-600',
  IN_PROGRESS: 'bg-blue-100 text-blue-800 ring-blue-300 dark:bg-blue-900/40 dark:text-blue-200 dark:ring-blue-700',
  DONE: 'bg-emerald-100 text-emerald-800 ring-emerald-300 dark:bg-emerald-900/40 dark:text-emerald-200 dark:ring-emerald-700',
}

export const STATUS_CATEGORY_DOT: Record<StatusCategory, string> = {
  TODO: 'bg-slate-400',
  IN_PROGRESS: 'bg-blue-500',
  DONE: 'bg-emerald-500',
}
