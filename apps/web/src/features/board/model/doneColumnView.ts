// Change concluidas-recentes — visão da coluna de concluídas (base DONE): ordem pela
// data de conclusão (mais recentes no topo) e recorte por período. A preferência é
// por projeto e vive no navegador; não altera filtros, contagens de progresso nem a
// posição persistida dos cards.
import { calendarWindowStart, type DoneColumnPeriod, type DoneColumnView, type TaskStatus } from '@azy-board/domain'
import type { Column, ItemData } from './types'

// Tipos e valores aceitos vêm do domínio (compartilhados com a validação da API).
export {
  DEFAULT_DONE_COLUMN_VIEW,
  DONE_COLUMN_ORDERS,
  DONE_COLUMN_PERIODS,
  parseDoneColumnView,
  type DoneColumnOrder,
  type DoneColumnPeriod,
  type DoneColumnView,
} from '@azy-board/domain'

const PERIOD_DAYS: Record<Exclude<DoneColumnPeriod, 'all'>, number> = { '7d': 7, '14d': 14, '30d': 30 }

/** Coluna que recebe a visão de concluídas: a de status base DONE. */
export function isDoneColumn(column: Pick<Column, 'baseStatus'>): boolean {
  return column.baseStatus === 'DONE'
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

/**
 * Tira da lista os cards que a coluna de concluídas esconde pelo período, com a
 * mesma regra de `applyDoneColumnView` (o recorte depende só do card, não do
 * agrupamento). Usado pela contagem por valor do popover Filtros, que segue a tela
 * (decisão Q-7 do redesenho do board, 2026-12-10).
 */
export function withoutCardsOutsideDonePeriod(cards: ItemData[], columns: Array<Pick<Column, 'id' | 'baseStatus'>>, view: DoneColumnView, reference = new Date()): ItemData[] {
  if (view.period === 'all') return cards
  const doneColumnIds = new Set(columns.filter(isDoneColumn).map(column => column.id))
  if (doneColumnIds.size === 0) return cards
  const boundary = calendarWindowStart(PERIOD_DAYS[view.period], reference)
  const nowIso = reference.toISOString()
  return cards.filter(card => !card.columnId || !doneColumnIds.has(card.columnId) || completionMoment(card, nowIso) >= boundary)
}
