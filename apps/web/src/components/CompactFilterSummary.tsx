import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Filter } from 'lucide-react'
import { ActiveFilterChips, type ActiveFilterCatalogs } from './ActiveFilterChips'
import type { BoardFilterState } from './BoardFilters'
import { activeFilterFields, type FilterFieldKey } from './boardFilterFields'
import { popoverBelow } from './popoverPosition'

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
// popover Filtros no campo. Refutação do P6: a caixa é desenhada no <body> com
// posição fixa a partir do botão (como Exibir e Filtros) — absoluta dentro da
// barra, ela saía da tela em 768 e 1024 px e deixava chips e "+ Filtro" fora.
const PANEL_WIDTH = 640
export function CompactFilterSummary({ filters, catalogs, onRemove, onEdit, onAdd, onClearAll, editingField }: Props) {
  const { t } = useTranslation('board')
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [panelStyle, setPanelStyle] = useState<CSSProperties>({})
  const count = activeFilterFields(filters).length

  const placePanel = useCallback(() => {
    if (ref.current) setPanelStyle(popoverBelow(ref.current, PANEL_WIDTH))
  }, [])

  useLayoutEffect(() => {
    if (!open) return
    placePanel()
    window.addEventListener('resize', placePanel)
    window.addEventListener('scroll', placePanel, true)
    return () => {
      window.removeEventListener('resize', placePanel)
      window.removeEventListener('scroll', placePanel, true)
    }
  }, [open, placePanel])

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node
      if (ref.current && !ref.current.contains(target) && !panelRef.current?.contains(target)) setOpen(false)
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
      {open && createPortal(
        <div ref={panelRef} data-testid="compact-filter-summary-panel" style={panelStyle} className="overflow-y-auto overscroll-contain rounded-xl border border-border bg-popover shadow-2xl p-3">
          <ActiveFilterChips
            filters={filters}
            catalogs={catalogs}
            onRemove={onRemove}
            onEdit={closeAnd(onEdit)}
            onAdd={closeAnd(onAdd)}
            onClearAll={closeAnd(onClearAll)}
            editingField={editingField}
          />
        </div>,
        document.body,
      )}
    </div>
  )
}
