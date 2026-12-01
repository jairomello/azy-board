import type { TFunction } from 'i18next'
import type { ColumnBaseStatus, MappingIssue } from '@azy-board/domain'
import type { Column } from '../model/types'

export interface StatusMappingEntry { columnId: string; statuses: ColumnBaseStatus[] }
export type StatusMappingIssue = MappingIssue & { count?: number }
export interface StatusMappingPreview {
  errors: StatusMappingIssue[]
  warnings: StatusMappingIssue[]
  relocations: Array<{ status: string; fromColumnId: string | null; toColumnId: string; count: number }>
  relocatedCount: number
}

/** Prévia da conversão de um projeto clássico (GET /columns/status-mapping/conversion). */
export interface StatusMappingConversion {
  mapping: StatusMappingEntry[]
  duplicates: Array<{ status: ColumnBaseStatus; keptColumnId: string; emptiedColumnIds: string[] }>
  warnings: StatusMappingIssue[]
  alertedCount: number
}

/** Texto de um alerta/erro do mapeamento, com os nomes das colunas e dos status. */
export function mappingIssueText(issue: StatusMappingIssue, columns: Column[], t: TFunction): string {
  const name = (id?: string) => columns.find(column => column.id === id)?.name ?? ''
  const statusLabel = issue.status ? t(`common:status.${issue.status}`, { defaultValue: issue.status }) : ''
  const categories = (issue.categories ?? []).map(category => t(`settings:statusCategory${category}`)).join(', ')
  const values = { column: name(issue.columnId), related: name(issue.relatedColumnId), status: statusLabel, categories, category: categories, count: issue.count ?? 0 }
  const isWarning = ['MIXED_CATEGORY', 'CATEGORY_ORDER', 'UNMAPPED_STATUS', 'EMPTY_COLUMN'].includes(issue.code)
  return t(`settings:${isWarning ? 'statusMappingWarn' : 'statusMappingErr'}${issue.code}`, values)
}
