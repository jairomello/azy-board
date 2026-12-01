// Mapeamento de status para colunas no estilo Jira.
//
// Cada um dos 7 status do produto pertence a uma categoria fixa (A fazer, Em andamento,
// Concluído). No modo `MAPPED` cada coluna agrupa N status e cada status fica em uma
// única coluna; o status padrão da coluna (o primeiro da lista) espelha `baseStatus`.
// No modo `LEGACY` (projetos anteriores ao mapeamento) a coluna tem só o `baseStatus` e
// a regra antiga "primeira coluna compatível" continua valendo.
//
// Fonte única da regra — API, web e ferramentas MCP usam exatamente estas funções.
import type { ColumnBaseStatus } from './index'

export type StatusCategory = 'TODO' | 'IN_PROGRESS' | 'DONE'
export type StatusMappingMode = 'LEGACY' | 'MAPPED'

export const STATUS_MAPPING_MODES: readonly StatusMappingMode[] = ['LEGACY', 'MAPPED']

/** Catálogo de status que uma coluna pode aceitar, na ordem natural do fluxo. */
export const COLUMN_STATUS_CATALOG: readonly ColumnBaseStatus[] = [
  'NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IN_HOMOLOGATION', 'BLOCKED', 'DONE', 'CANCELLED',
]

/** Categoria fixa de cada status, como as categorias To Do / In Progress / Done do Jira. */
export const STATUS_CATEGORY: Readonly<Record<ColumnBaseStatus, StatusCategory>> = {
  NOT_STARTED: 'TODO',
  PLANNED: 'TODO',
  IN_PROGRESS: 'IN_PROGRESS',
  IN_HOMOLOGATION: 'IN_PROGRESS',
  BLOCKED: 'IN_PROGRESS',
  DONE: 'DONE',
  CANCELLED: 'DONE',
}

/** Ordem esperada das categorias da esquerda para a direita do board. */
export const STATUS_CATEGORY_ORDER: Readonly<Record<StatusCategory, number>> = { TODO: 0, IN_PROGRESS: 1, DONE: 2 }

export function isStatusMappingMode(value: unknown): value is StatusMappingMode {
  return typeof value === 'string' && (STATUS_MAPPING_MODES as readonly string[]).includes(value)
}

export function isColumnStatus(value: unknown): value is ColumnBaseStatus {
  return typeof value === 'string' && (COLUMN_STATUS_CATALOG as readonly string[]).includes(value)
}

/** Categoria do status; `null` para valores fora do catálogo (ex.: ARCHIVED). */
export function statusCategory(status: string | null | undefined): StatusCategory | null {
  return isColumnStatus(status) ? STATUS_CATEGORY[status] : null
}

export interface MappableColumn {
  id: string
  name?: string
  baseStatus: ColumnBaseStatus
  position?: number
  /** Status aceitos pela coluna. `null`/ausente = coluna clássica, que aceita só o `baseStatus`. */
  statuses?: readonly ColumnBaseStatus[] | null
}

/** Colunas na ordem do board (posição e id como desempate). */
export function orderMappableColumns<T extends MappableColumn>(columns: readonly T[]): T[] {
  return [...columns].sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.id.localeCompare(b.id))
}

/** Status aceitos pela coluna. Coluna clássica aceita só o próprio `baseStatus`. */
export function columnStatuses(column: MappableColumn): ColumnBaseStatus[] {
  return Array.isArray(column.statuses) ? [...column.statuses] : [column.baseStatus]
}

export function columnAcceptsStatus(column: MappableColumn, status: string | null | undefined): boolean {
  return !!status && (columnStatuses(column) as string[]).includes(status)
}

/** Status padrão da coluna (o primeiro da lista); `null` quando a coluna não tem status. */
export function defaultColumnStatus(column: MappableColumn): ColumnBaseStatus | null {
  return columnStatuses(column)[0] ?? null
}

/** Coluna que recebe o status: no modo mapeado é única; no clássico, a primeira compatível. */
export function columnForStatus<T extends MappableColumn>(columns: readonly T[], status: string | null | undefined): T | undefined {
  if (!status) return undefined
  return orderMappableColumns(columns).find(column => columnAcceptsStatus(column, status))
}

export type DropStatusResult =
  | { ok: true; status: ColumnBaseStatus }
  | { ok: false; reason: 'EMPTY_COLUMN' | 'STATUS_NOT_IN_COLUMN' }

/**
 * Status que o card recebe ao entrar na coluna (arrasto, `/move`, coluna na edição).
 * - status pedido (zona de status do arrasto): precisa pertencer à coluna;
 * - sem pedido: mantém o status atual se a coluna o aceitar, senão aplica o padrão;
 * - coluna sem status não recebe cards.
 */
export function resolveDropStatus(
  column: MappableColumn,
  currentStatus: string | null | undefined,
  requestedStatus?: string | null,
): DropStatusResult {
  const statuses = columnStatuses(column)
  if (!statuses.length) return { ok: false, reason: 'EMPTY_COLUMN' }
  if (requestedStatus) {
    return (statuses as string[]).includes(requestedStatus)
      ? { ok: true, status: requestedStatus as ColumnBaseStatus }
      : { ok: false, reason: 'STATUS_NOT_IN_COLUMN' }
  }
  if (currentStatus && (statuses as string[]).includes(currentStatus)) return { ok: true, status: currentStatus as ColumnBaseStatus }
  return { ok: true, status: statuses[0]! }
}

export type MappedReconciliation =
  | { ok: true; status?: ColumnBaseStatus; columnId?: string }
  | { ok: false; reason: 'EMPTY_COLUMN' | 'STATUS_NOT_IN_COLUMN' }

/**
 * Reconciliação status ↔ coluna do modo mapeado (modal, árvore, REST, MCP, lote).
 * - coluna informada: vale a regra do arrasto (`resolveDropStatus`), com o status pedido;
 * - só status: o card vai para a coluna mapeada para o status; se a coluna atual já o
 *   aceita, fica; status sem coluna mantém o card onde está (o board mostra o alerta).
 */
export function reconcileMappedStatusAndColumn(input: {
  currentColumnId: string | null
  currentStatus: string | null
  requestedStatus?: string
  requestedColumnId?: string | null
  columns: readonly MappableColumn[]
}): MappedReconciliation {
  const { currentColumnId, currentStatus, requestedStatus, requestedColumnId, columns } = input
  const requestedColumn = typeof requestedColumnId === 'string'
    ? columns.find(column => column.id === requestedColumnId)
    : undefined
  if (requestedColumn) {
    const drop = resolveDropStatus(requestedColumn, currentStatus, requestedStatus)
    return drop.ok ? { ok: true, status: drop.status } : drop
  }
  if (!requestedStatus) return { ok: true }
  const currentColumn = columns.find(column => column.id === currentColumnId)
  if (currentColumn && columnAcceptsStatus(currentColumn, requestedStatus)) return { ok: true }
  const target = columnForStatus(columns, requestedStatus)
  return target ? { ok: true, columnId: target.id } : { ok: true }
}

export type MappingIssueCode =
  // Alertas (não bloqueiam o salvamento)
  | 'MIXED_CATEGORY'
  | 'CATEGORY_ORDER'
  | 'UNMAPPED_STATUS'
  | 'EMPTY_COLUMN'
  // Erros (bloqueiam o salvamento)
  | 'DUPLICATED_STATUS'
  | 'INVALID_STATUS'
  | 'UNKNOWN_COLUMN'
  | 'MISSING_COLUMN'

export interface MappingIssue {
  code: MappingIssueCode
  columnId?: string
  /** Coluna relacionada: a outra coluna do status duplicado ou a coluna à esquerda fora de ordem. */
  relatedColumnId?: string
  status?: string
  categories?: StatusCategory[]
}

export const MAPPING_WARNING_CODES: readonly MappingIssueCode[] = ['MIXED_CATEGORY', 'CATEGORY_ORDER', 'UNMAPPED_STATUS', 'EMPTY_COLUMN']

/** Categoria da coluna: a do seu status padrão. */
export function columnCategory(column: MappableColumn): StatusCategory | null {
  const status = defaultColumnStatus(column)
  return status ? STATUS_CATEGORY[status] : null
}

/**
 * Diagnóstico do mapeamento (alertas que não bloqueiam):
 * - `MIXED_CATEGORY`: coluna com status de categorias diferentes (ex.: Backlog com Em homologação);
 * - `CATEGORY_ORDER`: coluna de categoria "menor" à direita de uma "maior" (o Jira presume
 *   A fazer à esquerda, Em andamento no meio e Concluído à direita);
 * - `UNMAPPED_STATUS`: status do catálogo sem coluna;
 * - `EMPTY_COLUMN`: coluna sem status (não recebe cards).
 */
export function diagnoseMapping(columns: readonly MappableColumn[]): MappingIssue[] {
  const ordered = orderMappableColumns(columns)
  const issues: MappingIssue[] = []
  const mapped = new Set<string>()
  let highest: { order: number; columnId: string } | null = null
  for (const column of ordered) {
    const statuses = columnStatuses(column)
    statuses.forEach(status => mapped.add(status))
    if (!statuses.length) {
      issues.push({ code: 'EMPTY_COLUMN', columnId: column.id })
      continue
    }
    const categories = [...new Set(statuses.map(status => STATUS_CATEGORY[status]).filter(Boolean))]
      .sort((a, b) => STATUS_CATEGORY_ORDER[a] - STATUS_CATEGORY_ORDER[b])
    if (categories.length > 1) issues.push({ code: 'MIXED_CATEGORY', columnId: column.id, categories })
    const category = columnCategory(column)
    if (!category) continue
    const order = STATUS_CATEGORY_ORDER[category]
    if (highest && order < highest.order) {
      issues.push({ code: 'CATEGORY_ORDER', columnId: column.id, relatedColumnId: highest.columnId, categories: [category] })
    }
    if (!highest || order > highest.order) highest = { order, columnId: column.id }
  }
  for (const status of COLUMN_STATUS_CATALOG) {
    if (!mapped.has(status)) issues.push({ code: 'UNMAPPED_STATUS', status })
  }
  return issues
}

export interface StatusMappingEntry {
  columnId: string
  statuses: readonly string[]
}

/**
 * Erros que impedem salvar o mapeamento: status fora do catálogo, status em mais de uma
 * coluna, coluna desconhecida ou coluna do projeto ausente do mapeamento.
 */
export function validateMapping(columns: readonly Pick<MappableColumn, 'id'>[], mapping: readonly StatusMappingEntry[]): MappingIssue[] {
  const issues: MappingIssue[] = []
  const known = new Set(columns.map(column => column.id))
  const seenColumns = new Set<string>()
  const owner = new Map<string, string>()
  for (const entry of mapping) {
    if (!known.has(entry.columnId) || seenColumns.has(entry.columnId)) {
      issues.push({ code: 'UNKNOWN_COLUMN', columnId: entry.columnId })
      continue
    }
    seenColumns.add(entry.columnId)
    const local = new Set<string>()
    for (const status of entry.statuses) {
      if (!isColumnStatus(status)) {
        issues.push({ code: 'INVALID_STATUS', columnId: entry.columnId, status })
        continue
      }
      const previous = owner.get(status)
      if ((previous && previous !== entry.columnId) || local.has(status)) {
        issues.push({ code: 'DUPLICATED_STATUS', columnId: entry.columnId, relatedColumnId: previous ?? entry.columnId, status })
        continue
      }
      local.add(status)
      owner.set(status, entry.columnId)
    }
  }
  for (const column of columns) {
    if (!seenColumns.has(column.id)) issues.push({ code: 'MISSING_COLUMN', columnId: column.id })
  }
  return issues
}

/** Aplica o mapeamento às colunas: `statuses` novos e `baseStatus` = status padrão. */
export function applyMapping<T extends MappableColumn>(columns: readonly T[], mapping: readonly StatusMappingEntry[]): T[] {
  const byColumn = new Map(mapping.map(entry => [entry.columnId, entry.statuses.filter(isColumnStatus)]))
  return columns.map(column => {
    const statuses = byColumn.get(column.id)
    if (!statuses) return column
    return { ...column, statuses: [...statuses], baseStatus: statuses[0] ?? column.baseStatus }
  })
}

export interface RelocatableItem {
  id: string
  status: string
  columnId: string | null
}

export interface ItemRelocation {
  itemId: string
  status: string
  fromColumnId: string | null
  toColumnId: string
}

/**
 * Cards que mudam de coluna depois do mapeamento: o status passou a estar mapeado em outra
 * coluna. Card com status sem coluna fica onde está.
 */
export function planRelocations(columns: readonly MappableColumn[], items: readonly RelocatableItem[]): ItemRelocation[] {
  const relocations: ItemRelocation[] = []
  for (const item of items) {
    const current = columns.find(column => column.id === item.columnId)
    if (current && columnAcceptsStatus(current, item.status)) continue
    const target = columnForStatus(columns, item.status)
    if (!target || target.id === item.columnId) continue
    relocations.push({ itemId: item.id, status: item.status, fromColumnId: item.columnId, toColumnId: target.id })
  }
  return relocations
}

export type StatusColumnAlert =
  | { kind: 'OTHER_COLUMN'; column: MappableColumn }
  | { kind: 'UNMAPPED' }

/**
 * Alerta de card fora da coluna no modo mapeado: o status do card não pertence à coluna
 * em que ele está — ou porque está mapeado em outra coluna, ou porque não tem coluna.
 */
export function mappedStatusColumnAlert(
  card: { status?: string | null; columnId?: string | null },
  columns: readonly MappableColumn[],
): StatusColumnAlert | null {
  if (!card.status || !isColumnStatus(card.status)) return null
  const current = columns.find(column => column.id === card.columnId)
  if (current && columnAcceptsStatus(current, card.status)) return null
  const target = columnForStatus(columns, card.status)
  if (target) return { kind: 'OTHER_COLUMN', column: target }
  return { kind: 'UNMAPPED' }
}

export interface LegacyConversionDuplicate {
  status: ColumnBaseStatus
  /** Coluna que fica com o status (a primeira, na ordem do board). */
  keptColumnId: string
  /** Colunas seguintes com o mesmo status, que ficam sem status depois da conversão. */
  emptiedColumnIds: string[]
}

export interface LegacyConversion {
  mapping: StatusMappingEntry[]
  duplicates: LegacyConversionDuplicate[]
}

/**
 * Proposta de conversão de um projeto clássico (`LEGACY`) para o modo mapeado: cada coluna,
 * na ordem do board, recebe o próprio status base. Status repetido fica na primeira coluna
 * que o tem; as seguintes ficam sem status. Nenhum card muda de lugar com a conversão.
 */
export function proposeLegacyConversion(columns: readonly MappableColumn[]): LegacyConversion {
  const owner = new Map<ColumnBaseStatus, LegacyConversionDuplicate>()
  const mapping: StatusMappingEntry[] = []
  for (const column of orderMappableColumns(columns)) {
    const status = column.baseStatus
    const kept = owner.get(status)
    if (kept) {
      kept.emptiedColumnIds.push(column.id)
      mapping.push({ columnId: column.id, statuses: [] })
      continue
    }
    owner.set(status, { status, keptColumnId: column.id, emptiedColumnIds: [] })
    mapping.push({ columnId: column.id, statuses: [status] })
  }
  return { mapping, duplicates: [...owner.values()].filter(entry => entry.emptiedColumnIds.length > 0) }
}

/** Mesmo mapeamento (mesmas colunas, mesmos status na mesma ordem), sem depender da ordem das colunas. */
export function sameStatusMapping(a: readonly StatusMappingEntry[], b: readonly StatusMappingEntry[]): boolean {
  if (a.length !== b.length) return false
  const byColumn = new Map(a.map(entry => [entry.columnId, entry.statuses.join(',')]))
  return b.every(entry => byColumn.get(entry.columnId) === entry.statuses.join(','))
}

/** Colunas padrão de um projeto novo (modo `MAPPED`): cada status em uma única coluna. */
export const DEFAULT_MAPPED_COLUMNS: ReadonlyArray<{ name: string; statuses: readonly ColumnBaseStatus[] }> = [
  { name: 'Backlog', statuses: ['NOT_STARTED'] },
  { name: 'A Fazer', statuses: ['PLANNED'] },
  { name: 'Fazendo', statuses: ['IN_PROGRESS', 'BLOCKED'] },
  { name: 'Em homologação', statuses: ['IN_HOMOLOGATION'] },
  { name: 'Concluídas', statuses: ['DONE', 'CANCELLED'] },
]
