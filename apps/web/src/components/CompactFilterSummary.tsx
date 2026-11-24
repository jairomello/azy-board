import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Filter } from 'lucide-react'
import { ActiveFilterChips, type ActiveFilterCatalogs } from './ActiveFilterChips'
import type { BoardFilterState } from './BoardFilters'
import { activeFilterFields, type FilterFieldKey } from './boardFilterFields'

interface Props {
  filters: BoardFilterState
  catalogs: ActiveFilterCatalogs
  onRemove: (key: FilterFieldKey) => void
  onEdit?: (key: FilterFieldKey) => void
  onAdd?: () => void
  onClearAll?: () => void
  editingField?: FilterFieldKey | null
}

// Card T33 — resumo compacto dos filtros ativos: um controle na barra que abre a
// lista completa no modo de densidade compacta. P6: lista os mesmos chips por
// campo da linha do modo confortável; editar um chip fecha o resumo e abre o
// popover Filtros no campo.
export function CompactFilterSummary({ filters, catalogs, onRemove, onEdit, onAdd, onClearAll, editingField }: Props) {
  const { t } = useTranslation('board')
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const count = activeFilterFields(filters).length

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [open])

  if (count === 0) return null

  const closeAnd = <A extends unknown[]>(action?: (...args: A) => void) => action && ((...args: A) => { setOpen(false); action(...args) })

  return (
    <div ref={ref} className="relative flex-shrink-0">
      <button
        type="button"
        aria-expanded={open}
        aria-label={t('filtersSummary', { count })}
        title={t('filtersSummary', { count })}
        onClick={() => setOpen(value => !value)}
        className="h-9 rounded-lg border border-primary/40 bg-background px-2.5 text-xs font-medium text-primary hover:bg-muted transition-colors flex items-center gap-2"
      >
        <Filter className="w-3.5 h-3.5" />
        <span className="min-w-5 h-5 px-1 rounded-full bg-primary text-primary-foreground inline-flex items-center justify-center text-[10px]">
          {count}
        </span>
      </button>
      {open && (
        <div className="absolute left-0 top-full mt-2 z-40 w-[min(640px,calc(100vw-2rem))] rounded-xl border border-border bg-popover shadow-2xl p-3">
          <ActiveFilterChips
            filters={filters}
            catalogs={catalogs}
            onRemove={onRemove}
            onEdit={closeAnd(onEdit)}
            onAdd={closeAnd(onAdd)}
            onClearAll={closeAnd(onClearAll)}
            editingField={editingField}
          />
        </div>
      )}
    </div>
  )
}
