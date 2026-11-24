import type { ItemType } from '@azy-board/domain'
import type { BoardFilterState } from './BoardFilters'
import { EMPTY_FILTER_VALUE } from '../features/board/model/types'

/**
 * P6 — modelo dos campos do popover Filtros em dois níveis. Os campos, a ordem
 * e a semântica são exatamente os do painel anterior (selects + caixas):
 * - um valor (`squadId` … `updatedWithin`): escolher outro substitui, escolher
 *   o mesmo volta ao neutro (`''`); o sentinela `EMPTY_FILTER_VALUE` é um valor
 *   como outro qualquer;
 * - vários valores: `status` (lista separada por vírgula, formato da API),
 *   `types` e `tagIds` (listas), que acumulam na ordem do clique e desmarcam só
 *   o valor clicado.
 * Funções puras: o popover, os chips e o "Desfazer" usam as mesmas regras.
 */

export type FilterFieldKey =
  | 'squadId' | 'moduleId' | 'sprintId' | 'assigneeId' | 'versionId' | 'priority'
  | 'authorId' | 'costCenterId' | 'updatedWithin' | 'status' | 'types' | 'tagIds'

/** Ordem dos campos: a mesma do painel antigo. */
export const FILTER_FIELD_ORDER: readonly FilterFieldKey[] = [
  'squadId', 'moduleId', 'sprintId', 'assigneeId', 'versionId', 'priority',
  'authorId', 'costCenterId', 'updatedWithin', 'status', 'types', 'tagIds',
]

const MULTI_VALUE_FIELDS: ReadonlySet<FilterFieldKey> = new Set<FilterFieldKey>(['status', 'types', 'tagIds'])

export const STATUS_VALUES = ['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IN_HOMOLOGATION', 'BLOCKED', 'DONE', 'CANCELLED'] as const
export const PRIORITY_VALUES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const
export const UPDATED_WITHIN_VALUES = ['1d', '2d', '3d', '5d', '1w', 'current-sprint', '1m'] as const
export const TYPE_VALUES: readonly ItemType[] = ['TASK', 'BUG']

export function isMultiValueField(key: FilterFieldKey): boolean {
  return MULTI_VALUE_FIELDS.has(key)
}

function splitStatus(status: string): string[] {
  return status.split(',').map(value => value.trim()).filter(Boolean)
}

/** Valores selecionados de um campo, sempre como lista (vazia = neutro). */
export function selectedFilterValues(filters: BoardFilterState, key: FilterFieldKey): string[] {
  if (key === 'status') return splitStatus(filters.status)
  if (key === 'types') return [...filters.types]
  if (key === 'tagIds') return [...filters.tagIds]
  const value = filters[key]
  return value ? [value] : []
}

/** Marca/desmarca um valor seguindo a semântica do campo. */
export function toggleFilterValue(filters: BoardFilterState, key: FilterFieldKey, value: string): BoardFilterState {
  if (key === 'status') {
    const selected = splitStatus(filters.status)
    const next = selected.includes(value) ? selected.filter(item => item !== value) : [...selected, value]
    return { ...filters, status: next.join(',') }
  }
  if (key === 'types') {
    const type = value as ItemType
    return { ...filters, types: filters.types.includes(type) ? filters.types.filter(item => item !== type) : [...filters.types, type] }
  }
  if (key === 'tagIds') {
    return { ...filters, tagIds: filters.tagIds.includes(value) ? filters.tagIds.filter(item => item !== value) : [...filters.tagIds, value] }
  }
  return { ...filters, [key]: filters[key] === value ? '' : value }
}

/** Volta um campo inteiro ao neutro (× do chip e "Limpar" do nível 2). */
export function clearFilterField(filters: BoardFilterState, key: FilterFieldKey): BoardFilterState {
  if (key === 'types' || key === 'tagIds') return { ...filters, [key]: [] }
  return { ...filters, [key]: '' }
}

/** Devolve um campo ao valor que tinha em `from`, por cima do estado atual (Desfazer). */
export function restoreFilterField(filters: BoardFilterState, key: FilterFieldKey, from: BoardFilterState): BoardFilterState {
  if (key === 'types' || key === 'tagIds') return { ...filters, [key]: [...from[key]] }
  return { ...filters, [key]: from[key] }
}

/** Devolve todos os filtros de conteúdo de `from`, sem tocar nas preferências de exibição atuais. */
export function restorePopulationFilters(filters: BoardFilterState, from: BoardFilterState): BoardFilterState {
  return FILTER_FIELD_ORDER.reduce((next, key) => restoreFilterField(next, key, from), filters)
}

/**
 * Estado usado para contar quantos cards um valor traria: o valor no lugar do
 * campo (nos campos de vários valores, só esse valor), demais campos como estão.
 */
export function filtersWithOnlyValue(filters: BoardFilterState, key: FilterFieldKey, value: string): BoardFilterState {
  if (key === 'types') return { ...filters, types: [value as ItemType] }
  if (key === 'tagIds') return { ...filters, tagIds: [value] }
  return { ...filters, [key]: value }
}

/** Campos com algum valor, na ordem do popover. */
export function activeFilterFields(filters: BoardFilterState): FilterFieldKey[] {
  return FILTER_FIELD_ORDER.filter(key => selectedFilterValues(filters, key).length > 0)
}

// ── Catálogos e rótulos ─────────────────────────────────────────────────────

interface NamedOption { id: string; name: string }

export interface FilterCatalogs {
  modules: NamedOption[]
  sprints: NamedOption[]
  versions: NamedOption[]
  squads: NamedOption[]
  members: Array<{ userId: string; name: string }>
  tags: Array<{ id: string; name: string; color?: string }>
  costCenters: Array<{ id: string; code: string; description?: string | null }>
}

type NullableField = 'sprintId' | 'versionId' | 'assigneeId' | 'authorId' | 'costCenterId'

export interface FilterFieldLabels {
  fields: Record<FilterFieldKey, string>
  /** Rótulo do sentinela de vazio dos campos anuláveis ("Sem sprint" …). */
  empty: Record<NullableField, string>
  /** Aviso neutro quando o catálogo está vazio ("Nenhuma sprint" …). */
  noCatalog: { sprintId: string; versionId: string; costCenterId: string }
  priorityValues: Record<string, string>
  statusValues: Record<string, string>
  typeValues: Record<string, string>
  updatedValues: Record<string, string>
}

export interface FilterOption {
  value: string
  label: string
  /** Cor da tag (só no campo Tags). */
  color?: string
}

export interface FilterFieldDef {
  key: FilterFieldKey
  label: string
  multi: boolean
  options: FilterOption[]
  /** Campo de pessoa: o chip encurta o nome e guarda o completo no título. */
  person?: boolean
  noCatalogHint?: string
}

export const shortFilterId = (id: string) => id.length > 12 ? `${id.slice(0, 8)}...` : id

const costCenterLabel = (center: FilterCatalogs['costCenters'][number]) =>
  `${center.code}${center.description ? ` - ${center.description}` : ''}`

/** Definição de um campo, independentemente de ele estar disponível no projeto. */
export function describeFilterField(key: FilterFieldKey, catalogs: FilterCatalogs, labels: FilterFieldLabels): FilterFieldDef {
  const base = { key, label: labels.fields[key], multi: isMultiValueField(key) }
  const named = (items: NamedOption[]) => items.map(item => ({ value: item.id, label: item.name }))
  const people = catalogs.members.map(member => ({ value: member.userId, label: member.name }))
  const withEmpty = (field: NullableField, options: FilterOption[]) => [{ value: EMPTY_FILTER_VALUE, label: labels.empty[field] }, ...options]
  switch (key) {
    case 'squadId': return { ...base, options: named(catalogs.squads) }
    case 'moduleId': return { ...base, options: named(catalogs.modules) }
    case 'sprintId': return {
      ...base,
      options: withEmpty('sprintId', named(catalogs.sprints)),
      ...(catalogs.sprints.length === 0 ? { noCatalogHint: labels.noCatalog.sprintId } : {}),
    }
    case 'assigneeId': return { ...base, person: true, options: withEmpty('assigneeId', people) }
    case 'versionId': return {
      ...base,
      options: withEmpty('versionId', named(catalogs.versions)),
      ...(catalogs.versions.length === 0 ? { noCatalogHint: labels.noCatalog.versionId } : {}),
    }
    case 'priority': return { ...base, options: PRIORITY_VALUES.map(value => ({ value, label: labels.priorityValues[value] ?? value })) }
    case 'authorId': return { ...base, person: true, options: withEmpty('authorId', people) }
    // Sem centros cadastrados: aviso neutro, como a opção desabilitada do select antigo.
    case 'costCenterId': return {
      ...base,
      options: withEmpty('costCenterId', catalogs.costCenters.map(center => ({ value: center.id, label: costCenterLabel(center) }))),
      ...(catalogs.costCenters.length === 0 ? { noCatalogHint: labels.noCatalog.costCenterId } : {}),
    }
    case 'updatedWithin': return { ...base, options: UPDATED_WITHIN_VALUES.map(value => ({ value, label: labels.updatedValues[value] ?? value })) }
    case 'status': return { ...base, options: STATUS_VALUES.map(value => ({ value, label: labels.statusValues[value] ?? value })) }
    case 'types': return { ...base, options: TYPE_VALUES.map(value => ({ value, label: labels.typeValues[value] ?? value })) }
    case 'tagIds': return { ...base, options: catalogs.tags.map(tag => ({ value: tag.id, label: tag.name, ...(tag.color ? { color: tag.color } : {}) })) }
  }
}

/**
 * Campos oferecidos no popover, com as regras do painel antigo: squad, módulo e
 * tags só com catálogo; responsável e autor só com membros; os demais sempre.
 */
export function buildFilterFields(catalogs: FilterCatalogs, labels: FilterFieldLabels): FilterFieldDef[] {
  const available: Record<FilterFieldKey, boolean> = {
    squadId: catalogs.squads.length > 0,
    moduleId: catalogs.modules.length > 0,
    sprintId: true,
    assigneeId: catalogs.members.length > 0,
    versionId: true,
    priority: true,
    authorId: catalogs.members.length > 0,
    costCenterId: true,
    updatedWithin: true,
    status: true,
    types: true,
    tagIds: catalogs.tags.length > 0,
  }
  return FILTER_FIELD_ORDER.filter(key => available[key]).map(key => describeFilterField(key, catalogs, labels))
}

/** Rótulo legível de um valor; fora do catálogo, o próprio id encurtado. */
export function filterValueLabel(field: FilterFieldDef, value: string): string {
  return field.options.find(option => option.value === value)?.label ?? shortFilterId(value)
}
