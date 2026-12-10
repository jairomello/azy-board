import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import {
  Archive,
  BookOpen,
  Bug,
  CheckSquare,
  ChevronDown,
  Download,
  ExternalLink,
  Filter,
  Layers,
  Network,
  Package,
  SlidersHorizontal,
  Plus,
  Target,
  X,
} from 'lucide-react'
import type { BoardMode, ItemType } from '@azy-board/domain'
import type { BoardView } from '../features/board/model/types'
import type { Tag } from './TagSelector'
import { BoardFilters, clearBoardFilters, countActiveBoardFilters, type BoardFilterState } from './BoardFilters'
import { BoardDisplayMenu } from './BoardDisplayMenu'

interface Option { id: string; name: string }
interface Member { userId: string; name: string }
interface Sprint extends Option { status: 'PROPOSED' | 'OPEN' | 'CLOSED' }
interface CostCenter { id: string; code: string; description?: string | null; sortOrder: number }

interface Props {
  view: BoardView
  onViewChange: (view: BoardView) => void
  density: 'comfortable' | 'compact'
  onDensityChange: (density: 'comfortable' | 'compact') => void
  modules: Option[]
  boardMode: BoardMode
  hideModules?: boolean
  hideEpics?: boolean
  sprints: Sprint[]
  members: Member[]
  squads: Option[]
  tags: Tag[]
  versions: Option[]
  costCenters: CostCenter[]
  filters: BoardFilterState
  onFiltersChange: (filters: BoardFilterState) => void
  onExpandAll: () => void
  onCollapseAll: () => void
  onOpenArchived: () => void
  onOpenExport?: () => void
  onCreate: (type: ItemType | 'MODULE') => void
  // Card T33 — no modo compacto: resumo de filtros e indicador fino de progresso.
  compactFilters?: ReactNode
  progress?: { completed: number; total: number }
  // Card T48/T49 — ações de cronograma no menu de opções.
  onRecalculate?: () => void
  recalculating?: boolean
  onToggleCriticalPath?: () => void
  criticalPathActive?: boolean
  criticalPathAvailable?: boolean
}

export function BoardCommandBar({
  view,
  onViewChange,
  density,
  onDensityChange,
  modules,
  boardMode,
  hideModules = false,
  hideEpics = false,
  sprints,
  members,
  squads,
  tags,
  versions,
  costCenters,
  filters,
  onFiltersChange,
  onExpandAll,
  onCollapseAll,
  onOpenArchived,
  onOpenExport,
  onCreate,
  compactFilters,
  progress,
  onRecalculate,
  recalculating = false,
  onToggleCriticalPath,
  criticalPathActive = false,
  criticalPathAvailable = false,
}: Props) {
  const { t } = useTranslation('board')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const filtersRef = useRef<HTMLDivElement>(null)
  const optionsRef = useRef<HTMLDivElement>(null)
  const displayMenuRef = useRef<HTMLDivElement>(null)
  const [displayMenuStyle, setDisplayMenuStyle] = useState<CSSProperties>({})
  const createRef = useRef<HTMLDivElement>(null)

  const activeCount = countActiveBoardFilters(filters)

  useEffect(() => {
    function closeMenus(event: MouseEvent) {
      const target = event.target as Node
      if (filtersRef.current && !filtersRef.current.contains(target)) setFiltersOpen(false)
      if (optionsRef.current && !optionsRef.current.contains(target) && !displayMenuRef.current?.contains(target)) setOptionsOpen(false)
      if (createRef.current && !createRef.current.contains(target)) setCreateOpen(false)
    }
    document.addEventListener('mousedown', closeMenus)
    return () => document.removeEventListener('mousedown', closeMenus)
  }, [])

  // P5 — o menu Exibir é desenhado num portal no <body>, com posição fixa
  // calculada a partir do botão. Dentro da barra ele ficava preso no contexto de
  // empilhamento dela (z-20 + backdrop-blur), atrás das faixas "+" da Árvore e
  // do botão do Azy Agent, e o `fixed` virava relativo à barra.
  const placeDisplayMenu = useCallback(() => {
    const anchor = optionsRef.current
    if (!anchor) return
    const rect = anchor.getBoundingClientRect()
    const gutter = 16
    const viewportWidth = window.innerWidth
    const viewportHeight = window.innerHeight
    const top = Math.round(rect.bottom + 8)
    const maxHeight = Math.max(160, viewportHeight - top - gutter)
    if (viewportWidth < 640) {
      setDisplayMenuStyle({ position: 'fixed', top, left: gutter, right: gutter, maxHeight, zIndex: 60 })
      return
    }
    const width = 380
    const left = Math.round(Math.min(Math.max(rect.left, gutter), viewportWidth - width - gutter))
    setDisplayMenuStyle({ position: 'fixed', top, left, width, maxHeight, zIndex: 60 })
  }, [])

  useLayoutEffect(() => {
    if (!optionsOpen) return
    placeDisplayMenu()
    window.addEventListener('resize', placeDisplayMenu)
    window.addEventListener('scroll', placeDisplayMenu, true)
    return () => {
      window.removeEventListener('resize', placeDisplayMenu)
      window.removeEventListener('scroll', placeDisplayMenu, true)
    }
  }, [optionsOpen, placeDisplayMenu])

  function quickUpdate(partial: Partial<BoardFilterState>) {
    onFiltersChange({ ...filters, ...partial })
  }

  const controlClass = 'board-control h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-muted transition-colors'

  return (
    <div className={`board-command-bar ${density === 'compact' ? 'min-h-10 py-1' : 'h-[54px]'} px-2.5 flex items-center gap-2 overflow-visible`}>
        <div className="flex items-center rounded-lg bg-muted p-1 flex-shrink-0" aria-label={t('display')}>
        <button
          onClick={() => onViewChange('kanban')}
          aria-pressed={view === 'kanban'}
          className={`h-7 px-2.5 rounded-md text-xs font-semibold transition ${
            view === 'kanban' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          {t('viewBoard')}
        </button>
        <button
          onClick={() => onViewChange('unified')}
          aria-pressed={view === 'unified'}
          className={`h-7 px-2.5 rounded-md text-xs font-semibold transition ${
            view === 'unified' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          {t('viewUnified')}
        </button>
        <button
          onClick={() => onViewChange('tree')}
          aria-pressed={view === 'tree'}
          className={`h-7 px-2.5 rounded-md text-xs font-semibold transition ${
            view === 'tree' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          {t('viewTree')}
        </button>
      </div>

      <div ref={filtersRef} className="relative flex-shrink-0">
        <button
           onClick={() => { setFiltersOpen(open => !open); setOptionsOpen(false) }}
          aria-expanded={filtersOpen}
          className={`${controlClass} flex items-center gap-2 ${activeCount ? 'border-primary/40 text-primary' : ''}`}
        >
          <Filter className="w-3.5 h-3.5" />
             <span className="hidden sm:inline">{t('filtersMenu')}</span>
          {activeCount > 0 && (
            <span className="min-w-5 h-5 px-1 rounded-full bg-primary text-primary-foreground inline-flex items-center justify-center text-[10px]">
              {activeCount}
            </span>
          )}
        </button>
        {filtersOpen && (
          <div className="absolute left-0 top-full mt-2 z-40 w-[min(720px,calc(100vw-2rem))] rounded-xl border border-border bg-popover shadow-2xl p-4">
             <div className="flex items-center justify-between mb-3">
              <div>
                <p className="text-sm font-semibold text-foreground">{t('filtersMenu')}</p>
                 <p className="text-xs text-muted-foreground">{t('refineDescription')}</p>
              </div>
              {activeCount > 0 && (
                <button
                  onClick={() => onFiltersChange(clearBoardFilters(filters))}
                  className="text-xs font-medium text-primary hover:underline"
                >
                   {t('clear')} {activeCount}
                </button>
              )}
            </div>
            <BoardFilters
              modules={hideModules ? [] : modules}
              sprints={sprints}
              members={members}
              squads={squads}
               tags={tags}
               versions={versions}
               costCenters={costCenters}
              filters={filters}
              onChange={onFiltersChange}
              showSubtasks={filters.showSubtasks}
              onToggleSubtasks={() => quickUpdate({ showSubtasks: !filters.showSubtasks })}
              storiesAsCards={filters.storyDisplay === 'cards'}
              onToggleStoryDisplay={() => quickUpdate({
                storyDisplay: filters.storyDisplay === 'cards' ? 'lanes' : 'cards',
              })}
               showExpandCollapse={view === 'kanban' && boardMode === 'HIERARCHICAL'}
               showModuleViewMode={view === 'kanban' && boardMode === 'HIERARCHICAL'}
              onExpandAll={onExpandAll}
               onCollapseAll={onCollapseAll}
               section="filters"
             />
           </div>
         )}
       </div>

       {activeCount > 0 && (
         <button
           type="button"
           onClick={() => onFiltersChange(clearBoardFilters(filters))}
           title={t('clearAllFilters')}
           aria-label={t('clearAllFilters')}
           className={`${controlClass} flex items-center gap-1.5 !border-primary/40 !text-primary hover:!bg-primary/10`}
         >
           <X className="w-3.5 h-3.5" />
           <span className="hidden sm:inline">{t('clear')}</span>
           <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] text-primary-foreground">
             {activeCount}
           </span>
         </button>
       )}

       {compactFilters}

       <div ref={optionsRef} className="relative flex-shrink-0">
           <button
             onClick={() => { setOptionsOpen(open => !open); setFiltersOpen(false) }}
             aria-expanded={optionsOpen}
             // Abaixo de `sm` o rótulo some (display: none) e o botão ficaria sem
             // nome acessível; o aria-label e o tooltip mantêm "Exibir" no celular.
             aria-label={t('displayMenu')}
             title={t('displayMenu')}
             className={`${controlClass} flex items-center gap-2 ${optionsOpen ? 'border-primary/40 text-primary' : ''}`}
           >
             <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden />
             <span className="hidden sm:inline">{t('displayMenu')}</span>
           </button>
           {optionsOpen && (
             // P5 — "Opções" virou "Exibir": preferências de exibição com rótulos,
             // só o que vale para a visão atual, densidade dentro e Restaurar padrão.
             createPortal(
             <div
               ref={displayMenuRef}
               style={displayMenuStyle}
               className="overflow-y-auto overscroll-contain rounded-xl border border-border bg-popover shadow-2xl"
             >
               <BoardDisplayMenu
                 view={view}
                 boardMode={boardMode}
                 hideModules={hideModules}
                 filters={filters}
                 onFiltersChange={onFiltersChange}
                 density={density}
                 onDensityChange={onDensityChange}
                 onExpandAll={onExpandAll}
                 onCollapseAll={onCollapseAll}
                 onOpenExport={onOpenExport ? () => { setOptionsOpen(false); onOpenExport() } : undefined}
                 onRecalculate={onRecalculate}
                 recalculating={recalculating}
                 onToggleCriticalPath={onToggleCriticalPath}
                 criticalPathActive={criticalPathActive}
                 criticalPathAvailable={criticalPathAvailable}
               />
             </div>,
             document.body,
             )
           )}
         </div>

      {squads.length > 0 && (
        <label className="hidden xl:flex items-center gap-1.5 flex-shrink-0">
          <Network className="w-3.5 h-3.5 text-muted-foreground" />
          <select
             aria-label={t('filterSquad')}
            value={filters.squadId}
            onChange={event => quickUpdate({ squadId: event.target.value })}
            className={`${controlClass} max-w-36`}
          >
             <option value="">{t('allSquads')}</option>
            {squads.map(squad => <option key={squad.id} value={squad.id}>{squad.name}</option>)}
          </select>
        </label>
      )}

      <div className="ml-auto flex items-center gap-2 flex-shrink-0">
        {density === 'compact' && progress && progress.total > 0 && (
          <span className="hidden md:inline-flex items-center gap-2 text-[11px] text-muted-foreground" title={t('generalProgress')}>
            <Target className="w-3.5 h-3.5 text-status-done" />
            <span className="tabular-nums font-semibold text-foreground">{Math.round((progress.completed / progress.total) * 100)}%</span>
            <span className="tabular-nums">{progress.completed}/{progress.total}</span>
          </span>
        )}
        {onOpenExport && (
          <button
            onClick={onOpenExport}
            title={t('exportData')}
            aria-label={t('exportData')}
            className={`${controlClass} w-9 !px-0 inline-flex items-center justify-center`}
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          onClick={onOpenArchived}
           title={t('archivedItems')}
           aria-label={t('archivedItems')}
          className={`${controlClass} w-9 !px-0 inline-flex items-center justify-center`}
        >
          <Archive className="w-3.5 h-3.5" />
        </button>

        {view !== 'tree' && (
          <div ref={createRef} className="relative">
            <button
              onClick={() => setCreateOpen(open => !open)}
              aria-expanded={createOpen}
              className="board-create-control h-9 px-3.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold flex items-center gap-2 hover:bg-primary/90 shadow-sm transition"
            >
              <Plus className="w-4 h-4" />
               {t('create')}
              <ChevronDown className="w-3.5 h-3.5 opacity-80" />
            </button>
            {createOpen && (
              <div className="absolute right-0 top-full mt-2 z-40 w-52 rounded-xl border border-border bg-popover shadow-2xl p-1.5">
                {([
                   ['MODULE', t('moduleLabel'), Package, 'text-slate-600 bg-slate-500/10'],
                   ['EPIC', t('typeEpic'), Layers, 'text-amber-600 bg-amber-500/10'],
                   ['STORY', t('typeStory'), BookOpen, 'text-violet-600 bg-violet-500/10'],
                   ['TASK', t('typeTask'), CheckSquare, 'text-blue-600 bg-blue-500/10'],
                   ['BUG', t('typeBug'), Bug, 'text-red-600 bg-red-500/10'],
                   ['EXTERNAL', t('typeExternal'), ExternalLink, 'text-slate-600 bg-slate-500/10'],
                ] as const).filter(([type]) => (boardMode === 'HIERARCHICAL' || type === 'TASK' || type === 'BUG' || type === 'EXTERNAL')
                  && (type !== 'MODULE' || !hideModules) && (type !== 'EPIC' || !hideEpics)).map(([type, label, Icon, colors]) => (
                  <button
                    key={type}
                    onClick={() => {
                      setCreateOpen(false)
                      onCreate(type)
                    }}
                    className="w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-sm text-foreground hover:bg-muted transition"
                  >
                    <span className={`w-7 h-7 rounded-md flex items-center justify-center ${colors}`}>
                      <Icon className="w-4 h-4" />
                    </span>
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
