// Change concluidas-recentes — visão da coluna de concluídas (base DONE): ordem pela
// data de conclusão (mais recentes no topo) e recorte por período. A preferência é
// por projeto e vive no navegador; não altera filtros, contagens de progresso nem a
// posição persistida dos cards.
import { calendarWindowStart, type TaskStatus } from '@azy-board/domain'
import type { Column, ItemData } from './types'

export type DoneColumnOrder = 'recent' | 'manual'
export type DoneColumnPeriod = 'all' | '7d' | '14d' | '30d'

export interface DoneColumnView {
  order: DoneColumnOrder
  period: DoneColumnPeriod
}

export const DONE_COLUMN_ORDERS: readonly DoneColumnOrder[] = ['recent', 'manual']
export const DONE_COLUMN_PERIODS: readonly DoneColumnPeriod[] = ['all', '7d', '14d', '30d']
export const DEFAULT_DONE_COLUMN_VIEW: DoneColumnView = { order: 'recent', period: 'all' }

const PERIOD_DAYS: Record<Exclude<DoneColumnPeriod, 'all'>, number> = { '7d': 7, '14d': 14, '30d': 30 }

/** Coluna que recebe a visão de concluídas: a de status base DONE. */
export function isDoneColumn(column: Pick<Column, 'baseStatus'>): boolean {
  return column.baseStatus === 'DONE'
}

/** Normaliza o valor salvo: campos inválidos voltam ao padrão sem descartar os válidos. */
export function parseDoneColumnView(raw: unknown): DoneColumnView {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof DoneColumnView, unknown>>
  return {
    order: (DONE_COLUMN_ORDERS as readonly unknown[]).includes(value.order) ? value.order as DoneColumnOrder : DEFAULT_DONE_COLUMN_VIEW.order,
    period: (DONE_COLUMN_PERIODS as readonly unknown[]).includes(value.period) ? value.period as DoneColumnPeriod : DEFAULT_DONE_COLUMN_VIEW.period,
  }
}

/**
 * Momento usado para ordenar e recortar: a data de conclusão gravada pelo servidor.
 * Card em DONE ainda sem data (movimento otimista que o servidor não confirmou) conta
 * como concluído agora; card de outro status na coluna (ex.: CANCELLED em coluna
 * mapeada) usa a última alteração.
 */
export function completionMoment(item: Pick<ItemData, 'status' | 'completedAt' | 'updatedAt'>, nowIso: string): string {
  if (item.completedAt) return item.completedAt
  if (item.status === 'DONE') return nowIso
  return item.updatedAt ?? ''
}

/**
 * Espelha no cliente a regra do trigger `items_completed_at`: entrar em DONE grava
 * agora, arquivar preserva, voltar do arquivo para DONE devolve a data e qualquer
 * outro status limpa. Usado no estado otimista e nos patches de tempo real, que não
 * trazem a data; a leitura seguinte do servidor prevalece.
 */
export function completedAtAfterStatus(
  item: Pick<ItemData, 'status' | 'completedAt'>,
  nextStatus: TaskStatus | string,
  nowIso: string,
): string | null {
  const current = item.completedAt ?? null
  if (nextStatus === item.status) return current
  if (nextStatus === 'DONE') return item.status === 'ARCHIVED' && current ? current : nowIso
  if (nextStatus === 'ARCHIVED') return current
  return null
}

export interface DoneColumnSlice {
  /** Cards exibidos, já na ordem da visão. */
  visible: ItemData[]
  /** Total da coluna antes do recorte por período. */
  total: number
}

/**
 * Aplica ordem e período a cards já ordenados por posição. A ordenação é estável:
 * cards com o mesmo momento mantêm a ordem manual entre si.
 */
export function applyDoneColumnView(items: ItemData[], view: DoneColumnView, reference = new Date()): DoneColumnSlice {
  const nowIso = reference.toISOString()
  const moments = new Map(items.map(item => [item.id, completionMoment(item, nowIso)]))
  const boundary = view.period === 'all' ? null : calendarWindowStart(PERIOD_DAYS[view.period], reference)
  const inPeriod = boundary ? items.filter(item => (moments.get(item.id) ?? '') >= boundary) : items
  const visible = view.order === 'recent'
    ? [...inPeriod].sort((left, right) => (moments.get(right.id) ?? '').localeCompare(moments.get(left.id) ?? ''))
    : inPeriod
  return { visible, total: items.length }
}
