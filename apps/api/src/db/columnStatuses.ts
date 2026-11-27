import { isColumnStatus, type ColumnBaseStatus } from '@azy-board/domain'

/**
 * [DB-SWAP] `columns.statuses` é um array JSON em texto nos dois bancos (SQLite e PG).
 * Nulo = coluna clássica (LEGACY); `[]` = coluna mapeada sem status.
 */
export function parseColumnStatuses(raw: unknown): ColumnBaseStatus[] | null {
  if (raw === null || raw === undefined) return null
  if (Array.isArray(raw)) return raw.filter(isColumnStatus)
  if (typeof raw !== 'string') return null
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter(isColumnStatus) : null
  } catch {
    return null
  }
}

export function serializeColumnStatuses(statuses: readonly ColumnBaseStatus[] | null | undefined): string | null {
  return statuses ? JSON.stringify(statuses) : null
}
