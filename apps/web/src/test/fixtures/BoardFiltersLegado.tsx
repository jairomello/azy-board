// P6 — REFERÊNCIA CONGELADA do painel de filtros anterior ao redesenho em dois
// níveis. Cópia literal da seção "filters" do antigo `BoardFilters.tsx`
// (commit abeb051), usada SÓ pelo teste de paridade
// (`components/board-filter-paridade.test.tsx`): para cada campo e valor, o
// popover novo precisa produzir exatamente o mesmo `BoardFilterState` que este
// painel produzia. Não use em produção e não "conserte" este arquivo.
import type { ItemType } from '@azy-board/domain'
import type { Tag } from '../../components/TagSelector'
import { Tooltip } from '../../components/ui/Tooltip'
import { useTranslation } from 'react-i18next'
import { EMPTY_FILTER_VALUE } from '../../features/board/model/types'
import type { BoardFilterState } from '../../components/BoardFilters'

interface Module { id: string; name: string }
interface Sprint { id: string; name: string; status: 'PROPOSED' | 'OPEN' | 'CLOSED' }
interface Member { userId: string; name: string }
interface Squad { id: string; name: string }
interface Version { id: string; name: string }
interface CostCenter { id: string; code: string; description?: string | null; sortOrder: number }

interface Props {
  modules: Module[]
  sprints: Sprint[]
  members: Member[]
  tags: Tag[]
  versions?: Version[]
  costCenters?: CostCenter[]
  squads?: Squad[]
  filters: BoardFilterState
  onChange: (filters: BoardFilterState) => void
}

function selectedStatuses(status: string): string[] {
  return status.split(',').map(value => value.trim()).filter(Boolean)
}

export function BoardFiltersLegado({
  modules, sprints, members, tags, versions = [], costCenters = [], squads = [],
  filters, onChange,
}: Props) {
  const { t } = useTranslation('board')
  const activeStatuses = new Set(selectedStatuses(filters.status))
  const statusOptions = [
    { value: 'NOT_STARTED', label: t('statusNotStarted') },
    { value: 'PLANNED', label: t('statusPlanned') },
    { value: 'IN_PROGRESS', label: t('statusInProgress') },
    { value: 'IN_HOMOLOGATION', label: t('statusInHomologation') },
    { value: 'BLOCKED', label: t('statusBlocked') },
    { value: 'DONE', label: t('statusDone') },
    { value: 'CANCELLED', label: t('statusCancelled') },
  ]

  function update(partial: Partial<BoardFilterState>) {
    onChange({ ...filters, ...partial })
  }

  function toggleType(t: ItemType) {
    const already = filters.types.includes(t)
    update({ types: already ? filters.types.filter(x => x !== t) : [...filters.types, t] })
  }

  function toggleTag(id: string) {
    const already = filters.tagIds.includes(id)
    update({ tagIds: already ? filters.tagIds.filter(x => x !== id) : [...filters.tagIds, id] })
  }

  function toggleStatus(status: string) {
    const selected = selectedStatuses(filters.status)
    const next = selected.includes(status)
      ? selected.filter(value => value !== status)
      : [...selected, status]
    update({ status: next.join(',') })
  }

  return (
    <div className="space-y-4">
      {/* Zona 2 — Filtros */}
      {<div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      {squads.length > 0 && (
        <select
           aria-label={t('filterSquad')}
          value={filters.squadId}
          onChange={e => update({ squadId: e.target.value })}
          className="text-xs px-2 py-1 bg-background border border-border rounded-lg outline-none focus:border-primary text-muted-foreground"
        >
           <option value="">{t('filterSquad')}</option>
          {squads.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      )}

      {modules.length > 0 && (
        <select
           aria-label={t('filterModule')}
          value={filters.moduleId}
          onChange={e => update({ moduleId: e.target.value })}
          className="text-xs px-2 py-1 bg-background border border-border rounded-lg outline-none focus:border-primary text-muted-foreground"
        >
           <option value="">{t('filterModule')}</option>
          {modules.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      )}

      {(
        <select
           aria-label={t('filterSprint')}
          value={filters.sprintId}
          onChange={e => update({ sprintId: e.target.value })}
          className="text-xs px-2 py-1 bg-background border border-border rounded-lg outline-none focus:border-primary text-muted-foreground"
        >
            <option value="">{t('filterSprint')}</option>
            <option value={EMPTY_FILTER_VALUE}>{t('noSprint')}</option>
            {sprints.length === 0 && <option disabled>{t('noSprints')}</option>}
          {sprints.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
       )}

      {members.length > 0 && (
        <select
           aria-label={t('filterAssignee')}
          value={filters.assigneeId}
          onChange={e => update({ assigneeId: e.target.value })}
          className="text-xs px-2 py-1 bg-background border border-border rounded-lg outline-none focus:border-primary text-muted-foreground"
        >
           <option value="">{t('filterAssignee')}</option>
           <option value={EMPTY_FILTER_VALUE}>{t('unassigned')}</option>
          {members.map(m => <option key={m.userId} value={m.userId}>{m.name}</option>)}
        </select>
      )}
      <select aria-label={t('filterVersion')} value={filters.versionId} onChange={e => update({ versionId: e.target.value })} className="text-xs px-2 py-1 bg-background border border-border rounded-lg outline-none focus:border-primary text-muted-foreground">
         <option value="">{t('filterVersion')}</option>
         <option value={EMPTY_FILTER_VALUE}>{t('noVersion')}</option>
         {versions.length === 0 && <option disabled>{t('noVersions')}</option>}
        {versions.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
      </select>
      <select aria-label={t('filterPriority')} value={filters.priority} onChange={e => update({ priority: e.target.value })} className="text-xs px-2 py-1 bg-background border border-border rounded-lg outline-none focus:border-primary text-muted-foreground">
         <option value="">{t('filterPriority')}</option><option value="LOW">{t('priorityLow')}</option><option value="MEDIUM">{t('priorityMedium')}</option><option value="HIGH">{t('priorityHigh')}</option><option value="CRITICAL">{t('priorityCritical')}</option>
      </select>
      {members.length > 0 && <select aria-label={t('filterAuthor')} value={filters.authorId} onChange={e => update({ authorId: e.target.value })} className="text-xs px-2 py-1 bg-background border border-border rounded-lg outline-none focus:border-primary text-muted-foreground">
         <option value="">{t('filterAuthor')}</option><option value={EMPTY_FILTER_VALUE}>{t('noAuthor')}</option>{members.map(m => <option key={m.userId} value={m.userId}>{m.name}</option>)}
      </select>}
      <select aria-label={t('filterCostCenter')} value={filters.costCenterId} onChange={e => update({ costCenterId: e.target.value })} className="text-xs px-2 py-1 bg-background border border-border rounded-lg outline-none focus:border-primary text-muted-foreground">
         <option value="">{t('filterCostCenter')}</option>
         <option value={EMPTY_FILTER_VALUE}>{t('noCostCenter')}</option>
         {costCenters.length === 0 && <option disabled>{t('filterCostCenter')}</option>}
        {costCenters.map(center => (
          <option key={center.id} value={center.id}>{center.code}{center.description ? ` - ${center.description}` : ''}</option>
        ))}
      </select>
      <select aria-label={t('filterUpdated')} value={filters.updatedWithin} onChange={e => update({ updatedWithin: e.target.value })} className="text-xs px-2 py-1 bg-background border border-border rounded-lg outline-none focus:border-primary text-muted-foreground">
         <option value="">{t('filterUpdated')}</option>
         <option value="1d">{t('recentLastDay')}</option>
         <option value="2d">{t('recent2d')}</option>
         <option value="3d">{t('recent3d')}</option>
         <option value="5d">{t('recent5d')}</option>
         <option value="1w">{t('recentWeek')}</option>
         <option value="current-sprint">{t('recentCurrentSprint')}</option>
         <option value="1m">{t('recentMonth')}</option>
      </select>
      </div>}

      {/* Status (multi — OR entre os marcados). As opções ficam em um contêiner
          próprio para que as linhas quebradas alinhem sob a primeira opção, e
          não sob o rótulo do grupo. */}
      {<div className="flex items-start gap-1.5" role="group" aria-label={t('filterStatus')}>
         <span className="w-20 flex-shrink-0 pt-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{t('filterStatus')}</span>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {statusOptions.map(option => (
            <label
              key={option.value}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-xs transition ${
                activeStatuses.has(option.value)
                  ? 'border-primary/40 bg-primary/10 text-foreground'
                  : 'border-border text-muted-foreground hover:border-border/80'
              }`}
            >
              <input
                type="checkbox"
                checked={activeStatuses.has(option.value)}
                onChange={() => toggleStatus(option.value)}
                className="h-3.5 w-3.5 rounded accent-primary"
              />
              {option.label}
            </label>
          ))}
        </div>
      </div>}

      {/* Tipo (multi) */}
      {<div className="flex items-start gap-1.5">
         <span className="w-20 flex-shrink-0 pt-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{t('filterType')}</span>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {(['TASK', 'BUG'] as ItemType[]).map(type => (
            <Tooltip key={type} label={type === 'TASK' ? t('typeTask') : t('typeBug')}>
              <button
                onClick={() => toggleType(type)}
                aria-pressed={filters.types.includes(type)}
                className={`text-xs px-2 py-1 rounded-full border transition ${
                  filters.types.includes(type)
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'border-border text-muted-foreground hover:border-primary/50'
                }`}
              >
                {type === 'TASK' ? t('typeTask') : t('typeBug')}
              </button>
            </Tooltip>
          ))}
        </div>
      </div>}

      {/* Tags (multi) */}
      {tags.length > 0 && (
        <div className="flex items-start gap-1.5">
           <span className="w-20 flex-shrink-0 pt-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{t('filterTags')}</span>
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            {tags.map(tag => (
              <button
                key={tag.id}
                onClick={() => toggleTag(tag.id)}
                aria-pressed={filters.tagIds.includes(tag.id)}
                className={`text-xs px-2 py-0.5 rounded-full border transition text-white ${
                  filters.tagIds.includes(tag.id) ? 'opacity-100 ring-2 ring-offset-1 ring-foreground/30' : 'opacity-60 hover:opacity-100'
                }`}
                style={{ backgroundColor: tag.color, borderColor: tag.color }}
              >
                {tag.name}
              </button>
            ))}
          </div>
        </div>
      )}

    </div>
  )
}
