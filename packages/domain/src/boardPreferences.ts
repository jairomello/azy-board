// Change concluidas-recentes — preferências do Board por usuário e projeto, salvas no
// servidor (seguem o usuário em qualquer navegador). Fonte única dos valores aceitos
// entre a API (validação) e a web (controles e leitura).

export type DoneColumnOrder = 'recent' | 'manual'
export type DoneColumnPeriod = 'all' | '7d' | '14d' | '30d'

export interface DoneColumnView {
  order: DoneColumnOrder
  period: DoneColumnPeriod
}

export const DONE_COLUMN_ORDERS: readonly DoneColumnOrder[] = ['recent', 'manual']
export const DONE_COLUMN_PERIODS: readonly DoneColumnPeriod[] = ['all', '7d', '14d', '30d']
export const DEFAULT_DONE_COLUMN_VIEW: DoneColumnView = { order: 'recent', period: 'all' }

/** Preferências do Board de um usuário em um projeto (`null` = nunca escolheu). */
export interface BoardPreferences {
  doneColumnView: DoneColumnView | null
}

/** Normaliza um valor salvo: campos inválidos voltam ao padrão sem descartar os válidos. */
export function parseDoneColumnView(raw: unknown): DoneColumnView {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof DoneColumnView, unknown>>
  return {
    order: (DONE_COLUMN_ORDERS as readonly unknown[]).includes(value.order) ? value.order as DoneColumnOrder : DEFAULT_DONE_COLUMN_VIEW.order,
    period: (DONE_COLUMN_PERIODS as readonly unknown[]).includes(value.period) ? value.period as DoneColumnPeriod : DEFAULT_DONE_COLUMN_VIEW.period,
  }
}

/** Lê o documento JSON gravado no servidor; ausente ou corrompido vira `null`. */
export function parseBoardPreferences(raw: unknown): BoardPreferences {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return { doneColumnView: value.doneColumnView ? parseDoneColumnView(value.doneColumnView) : null }
}
