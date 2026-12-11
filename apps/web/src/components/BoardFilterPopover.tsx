import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import {
  CalendarRange,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Clock,
  Coins,
  Flag,
  Milestone,
  Network,
  Package,
  PenLine,
  Search,
  Shapes,
  Tag,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { clearBoardFilters, countActiveBoardFilters, type BoardFilterState } from './BoardFilters'
import {
  FILTER_FIELD_ORDER,
  clearFilterField,
  filterValueLabel,
  filtersWithOnlyValue,
  selectedFilterValues,
  toggleFilterValue,
  type FilterFieldDef,
  type FilterFieldKey,
  type FilterOption,
} from './boardFilterFields'

/**
 * P6 — popover Filtros em dois níveis (protótipo aprovado em 2026-11-24).
 *
 * Nível 1: busca "Filtrar por campo ou valor…" e as seções Em uso (campos com
 * valor e o resumo), Rápidos (Atribuídos a mim, Atualizados no último dia,
 * Bloqueados) e Campos. Com texto, lista os campos e os valores que casam; a
 * linha "Campo › Valor" alterna o valor sem trocar de nível.
 * Nível 2 (submenu ao lado do nível 1, que segue aberto): valores do campo com caixa (vários valores) ou rádio (um valor) e a
 * contagem por faceta: quantos cards têm aquele valor, considerando os OUTROS
 * campos (num campo de vários valores, não é a união com o que já está marcado).
 * Sem `countCardsForFilters` (visão Árvore) não há contagem.
 *
 * Teclado: ↑/↓ movem a linha ativa, Enter aciona, Backspace com a busca vazia
 * volta ao nível 1 e Esc fecha (quem abre devolve o foco ao botão Filtros).
 * O teclado é tratado no próprio popover, então o foco nunca pode cair no
 * <body> enquanto ele está aberto (refutação do P6, D1): se o botão focado some
 * ("Limpar" do campo, "Limpar tudo" do rodapé), o foco volta à busca ou à lista;
 * clique numa área sem foco dentro dele foca o próprio popover (tabIndex -1).
 *
 * Campo com valor fora da lista oferecida (refutação do P6, D3) — por exemplo,
 * Módulo com os módulos ocultos no projeto e `moduleId` gravado pelo Azy Agent:
 * o chip dele existe, então ele aparece em "Em uso" e o nível 2 dele abre
 * (descrito por `describeField`) para o usuário ver e remover o valor. Sem valor
 * ele continua fora do popover, como no painel antigo.
 */

type QuickKind = 'mine' | 'updated' | 'blocked'

type Row =
  | { kind: 'field'; field: FilterFieldDef; summary?: string }
  | { kind: 'value'; field: FilterFieldDef; option: FilterOption; path: boolean }
  | { kind: 'quick'; quick: QuickKind; label: string; field: FilterFieldDef; value: string }

interface Group { id: string; label?: string; rows: Row[] }

const FIELD_ICONS: Record<FilterFieldKey, LucideIcon> = {
  squadId: Network,
  moduleId: Package,
  sprintId: CalendarRange,
  assigneeId: UserRound,
  versionId: Milestone,
  priority: Flag,
  authorId: PenLine,
  costCenterId: Coins,
  updatedWithin: Clock,
  status: CircleDot,
  types: Shapes,
  tagIds: Tag,
}

/** Mais opções que isto: o nível 2 ganha busca interna. */
/** Atraso (ms) para o hover num campo do nível 1 abrir o submenu. */
export const HOVER_OPEN_DELAY = 150
const VALUE_SEARCH_THRESHOLD = 6
/** Máximo de linhas "Campo › Valor" na busca do nível 1. */
const MAX_VALUE_MATCHES = 12

const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase()

interface Props {
  fields: FilterFieldDef[]
  /** Descreve um campo que não está em `fields` (só usado quando ele tem valor). */
  describeField?: (key: FilterFieldKey) => FilterFieldDef
  filters: BoardFilterState
  onFiltersChange: (filters: BoardFilterState) => void
  /** Campo aberto no nível 2; `null` = nível 1. */
  field: FilterFieldKey | null
  /** Só no nível 1: campo cujo nível 2 está aberto ao lado (linha destacada). */
  openField?: FilterFieldKey | null
  testId?: string
  onFieldChange: (field: FilterFieldKey | null) => void
  /** Esc: fechar o popover. */
  onClose: () => void
  currentUserId?: string | null
  countCardsForFilters?: (filters: BoardFilterState) => number
  /** Contagens já feitas nesta abertura do popover, compartilhadas entre os níveis. */
  countCache?: Map<string, number>
  containerRef: RefObject<HTMLDivElement>
  style: CSSProperties
}

/**
 * Contagem por valor, memoizada por abertura de nível: o cache vale enquanto o
 * nível (campo) e a função de contagem (população do board) não mudam, e a
 * chave é o estado derivado — alternar valores do próprio campo não reconta.
 */
function useCardCounter(level: FilterFieldKey | null, filters: BoardFilterState, count?: (filters: BoardFilterState) => number, shared?: Map<string, number>) {
  const cache = useRef<{ level: FilterFieldKey | null; count?: (filters: BoardFilterState) => number; values: Map<string, number> } | null>(null)
  if (!cache.current || cache.current.level !== level || cache.current.count !== count) {
    cache.current = { level, count, values: new Map() }
  }
  // Com o cache da abertura (vem do BoardCommandBar), ir e voltar entre campos
  // pelo hover não reconta: a chave é o estado derivado, então é segura para
  // qualquer nível enquanto a população (função de contagem) não muda.
  const values = shared ?? cache.current.values
  return (key: FilterFieldKey, value: string): number | undefined => {
    if (!count) return undefined
    const derived = filtersWithOnlyValue(filters, key, value)
    const cacheKey = JSON.stringify(derived)
    let result = values.get(cacheKey)
    if (result === undefined) {
      result = count(derived)
      values.set(cacheKey, result)
    }
    return result
  }
}

export function BoardFilterPopover({
  fields, describeField, filters, onFiltersChange, field: fieldKey, openField = null, testId = 'board-filter-popover', onFieldChange, onClose,
  currentUserId = null, countCardsForFilters, countCache, containerRef, style,
}: Props) {
  const { t } = useTranslation('board')
  const baseId = useId()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const searchRef = useRef<HTMLInputElement>(null)
  // Nível 1: passar o mouse num campo abre o submenu dele após HOVER_OPEN_DELAY,
  // para não trocar de campo ao cruzar a lista a caminho do submenu.
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const cancelHover = () => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current)
    hoverTimer.current = null
  }
  useEffect(() => cancelHover, [])
  const listRef = useRef<HTMLDivElement>(null)
  const offered = (key: FilterFieldKey) => fields.find(item => item.key === key)
  // Campo fora da lista: o nível 2 abre só se ele tinha valor ao abrir este nível
  // (o popover é remontado a cada nível) e continua aberto depois do "Limpar".
  const [opensHiddenField] = useState(() => fieldKey !== null && !offered(fieldKey) && selectedFilterValues(filters, fieldKey).length > 0)
  const field = fieldKey ? offered(fieldKey) ?? (opensHiddenField && describeField ? describeField(fieldKey) : null) : null
  const countFor = useCardCounter(field?.key ?? null, filters, countCardsForFilters, countCache)
  const hasSearch = !field || field.options.length > VALUE_SEARCH_THRESHOLD
  const activeCount = countActiveBoardFilters(filters)

  // Ao abrir e a cada troca de nível: foco na busca, ou na lista quando o
  // nível 2 não tem busca.
  useEffect(() => {
    ;(searchRef.current ?? listRef.current)?.focus()
  }, [fieldKey])

  // D1 — depois de qualquer render (ex.: "Limpar" que some ao limpar), o foco
  // não pode ficar no <body>: Esc, ↑/↓ e Enter só funcionam dentro do popover.
  // Com o submenu aberto, o foco é dele: o nível 1 não o disputa.
  useLayoutEffect(() => {
    if (openField) return
    if (document.activeElement === null || document.activeElement === document.body) {
      ;(searchRef.current ?? listRef.current)?.focus()
    }
  })

  function goTo(next: FilterFieldKey | null) {
    // O nível 1 fica montado ao lado do submenu: mantém a busca e a linha ativa.
    // Clicar no campo já aberto (ex.: depois do hover) mantém o submenu.
    if (!field) {
      cancelHover()
      if (next !== openField) onFieldChange(next)
      return
    }
    setQuery('')
    setActive(0)
    onFieldChange(next)
  }

  function isOn(target: FilterFieldDef, value: string) {
    return selectedFilterValues(filters, target.key).includes(value)
  }

  function summary(target: FilterFieldDef) {
    const values = selectedFilterValues(filters, target.key)
    if (values.length === 0) return undefined
    return values.length > 1 ? t('filterNValues', { count: values.length }) : filterValueLabel(target, values[0]!)
  }

  const groups: Group[] = []
  const q = normalize(query.trim())
  if (field) {
    const rows: Row[] = field.options
      .filter(option => !q || normalize(option.label).includes(q))
      .map(option => ({ kind: 'value', field, option, path: false }))
    groups.push({ id: 'values', rows })
  } else if (q) {
    const fieldRows: Row[] = fields.filter(item => normalize(item.label).includes(q)).map(item => ({ kind: 'field', field: item, summary: summary(item) }))
    const valueRows: Row[] = fields
      .flatMap(item => item.options.filter(option => normalize(option.label).includes(q)).map(option => ({ kind: 'value' as const, field: item, option, path: true })))
      .slice(0, MAX_VALUE_MATCHES)
    if (fieldRows.length) groups.push({ id: 'fields', label: t('filterGroupFields'), rows: fieldRows })
    if (valueRows.length) groups.push({ id: 'values', label: t('filterGroupValues'), rows: valueRows })
  } else {
    // Em uso: todo campo com valor, inclusive um fora da lista oferecida (D3),
    // para bater com os chips e com o contador do botão.
    const inUse = FILTER_FIELD_ORDER
      .filter(key => selectedFilterValues(filters, key).length > 0)
      .map(key => offered(key) ?? describeField?.(key))
      .filter((item): item is FilterFieldDef => item !== undefined)
    if (inUse.length) groups.push({ id: 'in-use', label: t('filterGroupInUse'), rows: inUse.map(item => ({ kind: 'field', field: item, summary: summary(item) })) })
    const byKey = (key: FilterFieldKey) => fields.find(item => item.key === key)
    const assignee = byKey('assigneeId')
    const updated = byKey('updatedWithin')
    const status = byKey('status')
    const quick: Row[] = []
    if (assignee && currentUserId && assignee.options.some(option => option.value === currentUserId)) {
      quick.push({ kind: 'quick', quick: 'mine', label: t('filterQuickMine'), field: assignee, value: currentUserId })
    }
    if (updated) quick.push({ kind: 'quick', quick: 'updated', label: t('filterQuickUpdated'), field: updated, value: '1d' })
    if (status) quick.push({ kind: 'quick', quick: 'blocked', label: t('filterQuickBlocked'), field: status, value: 'BLOCKED' })
    if (quick.length) groups.push({ id: 'quick', label: t('filterGroupQuick'), rows: quick })
    const rest = fields.filter(item => !inUse.some(used => used.key === item.key))
    if (rest.length) groups.push({ id: 'fields', label: t('filterGroupFields'), rows: rest.map(item => ({ kind: 'field', field: item })) })
  }

  const rows = groups.flatMap(group => group.rows)
  const activeIndex = rows.length ? Math.min(active, rows.length - 1) : -1
  const rowId = (index: number) => `${baseId}-linha-${index}`

  function activate(row: Row) {
    if (row.kind === 'field') goTo(row.field.key)
    else if (row.kind === 'value') onFiltersChange(toggleFilterValue(filters, row.field.key, row.option.value))
    else onFiltersChange(toggleFilterValue(filters, row.field.key, row.value))
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement
    const fromNavigation = target === searchRef.current || target === listRef.current
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onClose()
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!rows.length) return
      const step = event.key === 'ArrowDown' ? 1 : -1
      const next = (activeIndex + step + rows.length) % rows.length
      setActive(next)
      document.getElementById(rowId(next))?.scrollIntoView?.({ block: 'nearest' })
      return
    }
    if (event.key === 'Enter' && fromNavigation) {
      event.preventDefault()
      const row = rows[activeIndex]
      if (row) activate(row)
      return
    }
    // → abre o campo da linha ativa; ← fecha o submenu (com a busca vazia).
    if (event.key === 'ArrowRight' && !field && fromNavigation && (target === listRef.current || query === '')) {
      const row = rows[activeIndex]
      if (row?.kind === 'field') {
        event.preventDefault()
        goTo(row.field.key)
      }
      return
    }
    if ((event.key === 'Backspace' || event.key === 'ArrowLeft') && field && fromNavigation && query === '') {
      event.preventDefault()
      goTo(null)
    }
  }

  function renderRow(row: Row, index: number): ReactNode {
    const isActive = index === activeIndex
    const base = `flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13px] text-foreground transition-colors hover:bg-muted ${isActive ? 'bg-muted' : ''}`
    const common = {
      id: rowId(index),
      type: 'button' as const,
      role: 'option',
      tabIndex: -1,
      'data-active': isActive ? 'true' : undefined,
      // O foco fica na busca (ou na lista): Enter, ↑/↓ e Backspace seguem valendo após o clique.
      onMouseDown: (event: { preventDefault: () => void }) => event.preventDefault(),
      onClick: () => { setActive(index); activate(row) },
    }
    if (row.kind === 'field') {
      const Icon = FIELD_ICONS[row.field.key]
      const open = row.field.key === openField
      return (
        <button key={`campo-${row.field.key}`} {...common} aria-selected={false} aria-expanded={open} data-field={row.field.key}
          data-open={open ? 'true' : undefined}
          onMouseEnter={field ? undefined : () => {
            cancelHover()
            if (open) return
            const key = row.field.key
            hoverTimer.current = setTimeout(() => { hoverTimer.current = null; setActive(index); onFieldChange(key) }, HOVER_OPEN_DELAY)
          }}
          onMouseLeave={field ? undefined : cancelHover}
          aria-label={row.summary ? `${row.field.label}: ${row.summary}` : row.field.label} className={`${base} ${open ? 'bg-muted ring-1 ring-inset ring-border' : ''}`}>
          <Icon className="h-3.5 w-3.5 flex-shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="min-w-0 truncate">{row.field.label}</span>
          {row.summary && <span className="ml-auto max-w-[8.5rem] truncate text-[11px] font-semibold text-primary">{row.summary}</span>}
          <ChevronRight className={`${row.summary ? '' : 'ml-auto '}h-3.5 w-3.5 flex-shrink-0 text-muted-foreground`} aria-hidden="true" />
        </button>
      )
    }
    const target = row.field
    const value = row.kind === 'value' ? row.option.value : row.value
    const label = row.kind === 'value' ? row.option.label : row.label
    const on = isOn(target, value)
    const count = countFor(target.key, value)
    // Os rápidos sempre usam caixa; nos valores, caixa = vários e rádio = um.
    const multi = row.kind === 'quick' || target.multi
    const fullLabel = row.kind === 'value' && row.path ? `${target.label} › ${label}` : label
    const zero = count === 0
    return (
      <button
        key={row.kind === 'quick' ? `rapido-${row.quick}` : `valor-${target.key}-${value}`}
        {...common}
        aria-selected={on}
        aria-label={count === undefined ? fullLabel : `${fullLabel}, ${t('filterCardCount', { count })}`}
        data-value={row.kind === 'value' ? value : undefined}
        data-quick={row.kind === 'quick' ? row.quick : undefined}
        data-zero={zero ? 'true' : undefined}
        className={`${base} ${zero ? 'opacity-50' : ''}`}
      >
        {multi ? (
          <span data-indicator="checkbox" aria-hidden="true" className={`grid h-4 w-4 flex-shrink-0 place-items-center rounded border-[1.5px] ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-input'}`}>
            {on && <Check className="h-3 w-3" />}
          </span>
        ) : (
          <span data-indicator="radio" aria-hidden="true" className={`h-4 w-4 flex-shrink-0 rounded-full ${on ? 'border-[5px] border-primary bg-card' : 'border-[1.5px] border-input'}`} />
        )}
        {row.kind === 'value' && row.option.color && (
          <span aria-hidden="true" className="h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{ backgroundColor: row.option.color }} />
        )}
        <span className="min-w-0 truncate">
          {row.kind === 'value' && row.path && <span className="text-muted-foreground">{target.label} › </span>}
          {label}
        </span>
        {/* Contagem por faceta: cards com este valor, considerando os OUTROS campos. */}
        {count !== undefined && <span title={t('filterCardCount', { count })} className="ml-auto pl-2 text-[11px] tabular-nums text-muted-foreground">{count}</span>}
      </button>
    )
  }

  let index = 0
  const listContent = groups.map(group => (
    group.label ? (
      <div key={group.id} role="group" aria-label={group.label} className="pb-1">
        <div aria-hidden="true" className="px-2 pb-1 pt-2 text-[10.5px] font-bold uppercase tracking-[0.08em] text-muted-foreground">{group.label}</div>
        {group.rows.map(row => renderRow(row, index++))}
      </div>
    ) : (
      <div key={group.id} role="presentation">{group.rows.map(row => renderRow(row, index++))}</div>
    )
  ))

  const listId = `${baseId}-lista`
  const searchPlaceholder = field
    ? t('filterValueSearchPlaceholder', { field: field.label.toLocaleLowerCase() })
    : t('filterSearchPlaceholder')
  const emptyMessage = rows.length === 0 && q
    ? (field ? t('filterNoValueMatch', { query: query.trim() }) : t('filterNoMatch', { query: query.trim() }))
    : null

  return (
    <div
      ref={containerRef}
      data-testid={testId}
      data-filter-level={field ? '2' : '1'}
      role="dialog"
      aria-label={field ? t('filterFieldDialog', { field: field.label }) : t('filtersMenu')}
      // D1: clique numa área sem foco dentro do popover foca o próprio popover
      // (e não o <body>), mantendo o teclado.
      tabIndex={-1}
      style={style}
      onKeyDown={onKeyDown}
      className="flex flex-col overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-2xl focus-visible:outline-none"
    >
      {field && (
        <div className="flex items-center gap-2 border-b border-border px-2.5 py-2">
          <button
            type="button"
            onClick={() => goTo(null)}
            aria-label={t('filterBack')}
            title={t('filterBack')}
            className="grid h-7 w-7 flex-shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          {(() => { const Icon = FIELD_ICONS[field.key]; return <Icon className="h-3.5 w-3.5 flex-shrink-0 text-muted-foreground" aria-hidden="true" /> })()}
          <span className="truncate text-[13px] font-semibold text-foreground">{field.label}</span>
          <span className="flex-shrink-0 text-[11px] text-muted-foreground">{field.multi ? t('filterMultiHint') : t('filterSingleHint')}</span>
          {selectedFilterValues(filters, field.key).length > 0 && (
            <button
              type="button"
              onClick={() => onFiltersChange(clearFilterField(filters, field.key))}
              className="ml-auto flex-shrink-0 rounded text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {t('clear')}
            </button>
          )}
        </div>
      )}
      {hasSearch && (
        <label className="flex items-center gap-2 border-b border-border px-3 py-2.5 text-muted-foreground">
          <Search className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
          <input
            ref={searchRef}
            type="search"
            autoComplete="off"
            value={query}
            onChange={event => { setQuery(event.target.value); setActive(0) }}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            aria-controls={listId}
            aria-activedescendant={activeIndex >= 0 ? rowId(activeIndex) : undefined}
            className="min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-0 focus-visible:ring-offset-0 [&::-webkit-search-cancel-button]:hidden"
          />
        </label>
      )}
      <div
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label={field ? field.label : t('filtersMenu')}
        aria-multiselectable={field?.multi ? true : undefined}
        aria-activedescendant={!hasSearch && activeIndex >= 0 ? rowId(activeIndex) : undefined}
        tabIndex={hasSearch ? -1 : 0}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5 focus-visible:outline-none"
      >
        {listContent}
        {field?.noCatalogHint && !q && (
          <p className="px-2 py-1.5 text-[12px] text-muted-foreground">{field.noCatalogHint}</p>
        )}
        {emptyMessage && <p className="px-2 py-4 text-center text-[12.5px] text-muted-foreground">{emptyMessage}</p>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border px-3 py-2 text-[11.5px] text-muted-foreground">
        {field ? (
          <>
            <span>{field.multi ? t('filterFooterMulti') : t('filterFooterSingle')}</span>
            <span>{t('filterKeysLevel2')}</span>
          </>
        ) : (
          <>
            <span>{t('filterKeysLevel1')}</span>
            {activeCount > 0 && (
              <button
                type="button"
                onClick={() => onFiltersChange(clearBoardFilters(filters))}
                className="rounded font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {t('filterClearAll')}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
