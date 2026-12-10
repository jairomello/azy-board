import { useTranslation } from 'react-i18next'
import { Plus, X } from 'lucide-react'
import type { BoardFilterState } from './BoardFilters'
import { isEmptyFilterValue } from '../features/board/model/types'
import { displayPersonName } from '../lib/personName'
import {
  activeFilterFields,
  describeFilterField,
  filterValueLabel,
  selectedFilterValues,
  type FilterCatalogs,
  type FilterFieldKey,
  type FilterFieldLabels,
} from './boardFilterFields'
import { useBoardFilterLabels } from './useBoardFilterLabels'

/**
 * P6 — um chip por CAMPO ("Status: Em andamento, Bloqueada"). Clicar no chip
 * abre o popover Filtros no nível 2 daquele campo; o × remove o campo inteiro
 * (quem chama oferece o Desfazer). Só filtros de conteúdo viram chip (P5/Q-5):
 * preferências de exibição ficam no menu Exibir.
 */

export interface ActiveFilter {
  key: FilterFieldKey
  values: string[]
  filterLabel: string
  valueLabel: string
  /** Texto completo para tooltip/rótulo acessível quando `valueLabel` é abreviado. */
  valueTitle?: string
}

export type ActiveFilterCatalogs = FilterCatalogs

export interface ActiveFilterLabels extends FilterFieldLabels {
  /** "N selecionados", quando a lista de valores não cabe no chip. */
  manySelected: (count: number) => string
}

/** Acima disto (em caracteres), um chip de vários valores mostra "N selecionados". */
const CHIP_VALUE_MAX_LENGTH = 34

export function normalizeActiveBoardFilters(filters: BoardFilterState, catalogs: ActiveFilterCatalogs, labels: ActiveFilterLabels): ActiveFilter[] {
  return activeFilterFields(filters).map(key => {
    const field = describeFilterField(key, catalogs, labels)
    const values = selectedFilterValues(filters, key)
    const fullText = values.map(value => filterValueLabel(field, value)).join(', ')
    // Pessoa do catálogo (um valor): nome em duas partes no chip, completo no título.
    const value = values[0]!
    if (field.person && values.length === 1 && !isEmptyFilterValue(value) && field.options.some(option => option.value === value)) {
      const short = displayPersonName(fullText)
      return { key, values, filterLabel: field.label, valueLabel: short, ...(short !== fullText ? { valueTitle: fullText } : {}) }
    }
    if (values.length > 1 && fullText.length > CHIP_VALUE_MAX_LENGTH) {
      return { key, values, filterLabel: field.label, valueLabel: labels.manySelected(values.length), valueTitle: fullText }
    }
    return { key, values, filterLabel: field.label, valueLabel: fullText }
  })
}

interface Props {
  filters: BoardFilterState
  catalogs: ActiveFilterCatalogs
  /** × do chip: remove o campo inteiro. */
  onRemove: (key: FilterFieldKey) => void
  /** Clique no chip: abre o popover no nível 2 do campo. */
  onEdit?: (key: FilterFieldKey) => void
  /** "+ Filtro": abre o popover no nível 1. */
  onAdd?: () => void
  onClearAll?: () => void
  /** Campo aberto no popover agora (estado do chip correspondente). */
  editingField?: FilterFieldKey | null
}

export function ActiveFilterChips({ filters, catalogs, onRemove, onEdit, onAdd, onClearAll, editingField = null }: Props) {
  const { t } = useTranslation('board')
  const fieldLabels = useBoardFilterLabels()
  const labels: ActiveFilterLabels = { ...fieldLabels, manySelected: count => t('filterNSelected', { count }) }
  const activeFilters = normalizeActiveBoardFilters(filters, catalogs, labels)
  if (activeFilters.length === 0) return null
  return (
    <div className="board-filter-chips flex min-w-0 flex-wrap items-center gap-1.5 rounded-xl border border-border/70 bg-surface/70 px-3 py-2">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5" role="list" aria-label={t('activeFilters')}>
        {activeFilters.map(filter => {
          const fullValue = filter.valueTitle ?? filter.valueLabel
          const removeLabel = `${t('removeFilter')}: ${filter.filterLabel} ${fullValue}`
          return (
            <span key={filter.key} role="listitem" className="inline-flex max-w-full items-center gap-0.5 rounded-full border border-primary/25 bg-primary/10 p-0.5 text-[11px] text-foreground">
              <button
                type="button"
                data-board-filter-trigger
                aria-haspopup="dialog"
                aria-expanded={editingField === filter.key}
                aria-label={`${t('filterEdit')}: ${filter.filterLabel} ${fullValue}`}
                title={`${filter.filterLabel}: ${fullValue}`}
                onClick={() => onEdit?.(filter.key)}
                className="max-w-[min(16rem,60vw)] truncate rounded-full px-1.5 text-left hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className="font-semibold">{filter.filterLabel}:</span> {filter.valueLabel}
              </button>
              <button type="button" aria-label={removeLabel} title={removeLabel} onClick={() => onRemove(filter.key)} className="inline-flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-primary/15 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1">
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </span>
          )
        })}
      </div>
      {onAdd && (
        <button
          type="button"
          data-board-filter-trigger
          aria-haspopup="dialog"
          aria-label={t('filterAdd')}
          onClick={onAdd}
          className="inline-flex h-6 items-center gap-1 rounded-full border border-dashed border-border px-2 text-[11px] font-medium text-muted-foreground hover:border-primary/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Plus className="h-3 w-3" aria-hidden="true" />
          {t('filterAddShort')}
        </button>
      )}
      {onClearAll && (
        <button
          type="button"
          onClick={onClearAll}
          className="ml-1 rounded text-[11px] font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {t('filterClearAll')}
        </button>
      )}
    </div>
  )
}
