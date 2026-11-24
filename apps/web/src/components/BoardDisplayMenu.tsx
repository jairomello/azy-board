import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarRange, ChevronsDown, ChevronsUp, Download, Loader2 } from 'lucide-react'
import type { BoardMode } from '@azy-board/domain'
import type { BoardView } from '../features/board/model/types'
import type { BoardFilterState } from './BoardFilters'

/**
 * P5 — conteúdo do menu "Exibir" (antigo "Opções"). Reúne as preferências de
 * exibição do board com rótulos, mostra só o que vale para a visão atual e
 * oferece "Restaurar padrão". As preferências continuam no mesmo estado de
 * antes (`BoardFilterState` + densidade global); só muda a interface.
 */

type Density = 'comfortable' | 'compact'

/** Preferências de exibição e seus valores padrão (não são filtros). */
export const DISPLAY_DEFAULTS = {
  moduleViewMode: 'hierarchy',
  storyDisplay: 'lanes',
  showSubtasks: false,
  hideEmptyEpics: false,
  hideEmptyStories: false,
} as const satisfies Partial<BoardFilterState>

export const DENSITY_DEFAULT: Density = 'comfortable'

export function isDisplayAtDefaults(filters: BoardFilterState, density: Density): boolean {
  return density === DENSITY_DEFAULT
    && (Object.keys(DISPLAY_DEFAULTS) as Array<keyof typeof DISPLAY_DEFAULTS>).every(key => filters[key] === DISPLAY_DEFAULTS[key])
}

interface Props {
  view: BoardView
  boardMode: BoardMode
  /** Projeto com módulos ocultos: abas de módulo não têm efeito. */
  hideModules?: boolean
  filters: BoardFilterState
  onFiltersChange: (filters: BoardFilterState) => void
  density: Density
  onDensityChange: (density: Density) => void
  onExpandAll: () => void
  onCollapseAll: () => void
  onOpenExport?: () => void
  onRecalculate?: () => void
  recalculating?: boolean
  onToggleCriticalPath?: () => void
  criticalPathActive?: boolean
  criticalPathAvailable?: boolean
}

function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string
  value: T
  options: Array<[T, string]>
  onChange: (value: T) => void
}) {
  return (
    <div className="inline-flex flex-shrink-0 rounded-lg bg-muted p-0.5" role="group" aria-label={label}>
      {options.map(([option, text]) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={`h-7 rounded-md px-2.5 text-[11px] font-semibold transition ${
            value === option ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm text-foreground">{title}</p>
        {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </div>
  )
}

function Switch({ label, hint, checked, disabled = false, title, onToggle }: {
  label: string
  hint?: string
  checked: boolean
  disabled?: boolean
  title?: string
  onToggle: () => void
}) {
  const id = useId()
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={`${id}-rotulo`}
      aria-describedby={hint ? `${id}-dica` : undefined}
      disabled={disabled}
      title={title}
      onClick={onToggle}
      className="flex w-full items-center gap-3 rounded-lg py-1 text-left disabled:opacity-50"
    >
      <span className="min-w-0 flex-1">
        <span id={`${id}-rotulo`} className="block text-sm text-foreground">{label}</span>
        {hint && <span id={`${id}-dica`} className="block text-[11px] text-muted-foreground">{hint}</span>}
      </span>
      <span aria-hidden="true" className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${checked ? 'bg-primary' : 'bg-muted-foreground/30'}`}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-4' : 'translate-x-0.5'}`} />
      </span>
    </button>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5 border-b border-border px-4 py-3 last:border-b-0">
      <h3 className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
      {children}
    </section>
  )
}

export function BoardDisplayMenu({
  view,
  boardMode,
  hideModules = false,
  filters,
  onFiltersChange,
  density,
  onDensityChange,
  onExpandAll,
  onCollapseAll,
  onOpenExport,
  onRecalculate,
  recalculating = false,
  onToggleCriticalPath,
  criticalPathActive = false,
  criticalPathAvailable = false,
}: Props) {
  const { t } = useTranslation('board')
  const hierarchical = boardMode === 'HIERARCHICAL'
  const storiesAsCards = filters.storyDisplay === 'cards'
  const update = (partial: Partial<BoardFilterState>) => onFiltersChange({ ...filters, ...partial })

  // Mesmas regras de visibilidade do antigo menu Opções (BoardFilters, section="options").
  const showModuleMode = hierarchical && view === 'kanban' && !hideModules
  const showStoryDisplay = hierarchical && view !== 'tree'
  const showSubtasks = view !== 'tree'
  const showExpandCollapse = hierarchical && view === 'kanban'
  const showEmptyEpics = hierarchical && view !== 'unified'
  const showEmptyStories = hierarchical && view !== 'unified' && (view === 'tree' || !storiesAsCards)
  const showCriticalPath = Boolean(onToggleCriticalPath) && view !== 'tree'
  const atDefaults = isDisplayAtDefaults(filters, density)

  function restoreDefaults() {
    onFiltersChange({ ...filters, ...DISPLAY_DEFAULTS })
    if (density !== DENSITY_DEFAULT) onDensityChange(DENSITY_DEFAULT)
  }

  return (
    <div className="flex flex-col" data-testid="board-display-menu">
      <Section title={t('displayLayout')}>
        {showModuleMode && (
          <Row title={t('displayModules')} hint={t('displayModulesHint')}>
            <Segmented
              label={t('moduleModeLabel')}
              value={filters.moduleViewMode}
              options={[['hierarchy', t('moduleViewHierarchy')], ['tabs', t('displayModulesTabs')]]}
              onChange={moduleViewMode => update({ moduleViewMode })}
            />
          </Row>
        )}
        {showStoryDisplay && (
          <Row title={t('displayStories')} hint={t('displayStoriesHint')}>
            <Segmented
              label={t('displayStories')}
              value={filters.storyDisplay}
              options={[['lanes', t('displayStoriesLanes')], ['cards', t('displayStoriesCards')]]}
              onChange={storyDisplay => update({ storyDisplay })}
            />
          </Row>
        )}
        <Row title={t('density')} hint={t('displayDensityHint')}>
          <Segmented
            label={t('density')}
            value={density}
            options={[['comfortable', t('comfortable')], ['compact', t('compact')]]}
            onChange={onDensityChange}
          />
        </Row>
      </Section>

      {(showSubtasks || showEmptyEpics || showEmptyStories || showExpandCollapse) && (
        <Section title={t('displayShow')}>
          {showSubtasks && (
            <Switch label={t('showSubtasks')} checked={filters.showSubtasks} onToggle={() => update({ showSubtasks: !filters.showSubtasks })} />
          )}
          {showEmptyEpics && (
            <Switch
              label={view === 'tree' ? t('hideEmptyBranches') : t('hideEmptyEpics')}
              hint={t('displayEmptyHint')}
              checked={filters.hideEmptyEpics}
              onToggle={() => update({ hideEmptyEpics: !filters.hideEmptyEpics })}
            />
          )}
          {showEmptyStories && (
            <Switch label={t('hideEmptyStories')} checked={filters.hideEmptyStories} onToggle={() => update({ hideEmptyStories: !filters.hideEmptyStories })} />
          )}
          {showExpandCollapse && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={onExpandAll} className="inline-flex items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted">
                <ChevronsDown className="h-3.5 w-3.5" aria-hidden />
                {t('expandAll')}
              </button>
              <button type="button" onClick={onCollapseAll} className="inline-flex items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted">
                <ChevronsUp className="h-3.5 w-3.5" aria-hidden />
                {t('collapseAll')}
              </button>
            </div>
          )}
        </Section>
      )}

      {(onRecalculate || onOpenExport || showCriticalPath) && (
        <Section title={t('displayScheduleData')}>
          {(onRecalculate || onOpenExport) && (
            <div className="flex flex-wrap gap-2">
              {onRecalculate && (
                <button
                  type="button"
                  disabled={recalculating}
                  onClick={onRecalculate}
                  title={t('scheduleHint')}
                  aria-label={t('scheduleRecalculate')}
                  className="inline-flex items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
                >
                  {recalculating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CalendarRange className="h-3.5 w-3.5" />}
                  <span>{t('scheduleRecalculate')}</span>
                </button>
              )}
              {onOpenExport && (
                <button type="button" onClick={onOpenExport} className="inline-flex items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted">
                  <Download className="h-3.5 w-3.5" aria-hidden />
                  <span>{t('exportData')}</span>
                </button>
              )}
            </div>
          )}
          {showCriticalPath && onToggleCriticalPath && (
            <Switch
              label={t('scheduleCriticalPath')}
              hint={t('scheduleCriticalPathHint')}
              title={t('scheduleCriticalPathHint')}
              checked={criticalPathActive}
              disabled={!criticalPathAvailable && !criticalPathActive}
              onToggle={onToggleCriticalPath}
            />
          )}
        </Section>
      )}

      <div className="flex items-center justify-between gap-3 border-t border-border bg-muted/40 px-4 py-2.5 text-[11px] text-muted-foreground">
        <span>{t('displaySavedHint')}</span>
        {!atDefaults && (
          <button type="button" onClick={restoreDefaults} className="font-semibold text-primary hover:underline">
            {t('displayRestoreDefaults')}
          </button>
        )}
      </div>
    </div>
  )
}
