import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Info, Star, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import {
  COLUMN_STATUS_CATALOG, columnStatuses, diagnoseMapping, orderMappableColumns, statusCategory,
  type ColumnBaseStatus, type MappingIssue, type StatusCategory, type StatusMappingMode,
} from '@azy-board/domain'
import { AccordionSection } from '../../../components/AccordionSection'
import { STATUS_CATEGORY_CHIP, STATUS_CATEGORY_DOT } from '../../../lib/statusCategory'
import type { Column } from '../model/types'

export interface StatusMappingEntry { columnId: string; statuses: ColumnBaseStatus[] }
export type StatusMappingIssue = MappingIssue & { count?: number }
export interface StatusMappingPreview {
  errors: StatusMappingIssue[]
  warnings: StatusMappingIssue[]
  relocations: Array<{ status: string; fromColumnId: string | null; toColumnId: string; count: number }>
  relocatedCount: number
}

interface Props {
  columns: Column[]
  mode: StatusMappingMode
  isAdmin: boolean
  isOpen: boolean
  onToggle: (id: string) => void
  onPreview: (mapping: StatusMappingEntry[]) => Promise<StatusMappingPreview>
  onSave: (mapping: StatusMappingEntry[]) => Promise<{ relocatedCount: number }>
}

const CATEGORIES: StatusCategory[] = ['TODO', 'IN_PROGRESS', 'DONE']

/** Texto de um alerta/erro do mapeamento, com os nomes das colunas e dos status. */
export function mappingIssueText(issue: StatusMappingIssue, columns: Column[], t: TFunction): string {
  const name = (id?: string) => columns.find(column => column.id === id)?.name ?? ''
  const statusLabel = issue.status ? t(`common:status.${issue.status}`, { defaultValue: issue.status }) : ''
  const categories = (issue.categories ?? []).map(category => t(`settings:statusCategory${category}`)).join(', ')
  const values = { column: name(issue.columnId), related: name(issue.relatedColumnId), status: statusLabel, categories, category: categories, count: issue.count ?? 0 }
  const isWarning = ['MIXED_CATEGORY', 'CATEGORY_ORDER', 'UNMAPPED_STATUS', 'EMPTY_COLUMN'].includes(issue.code)
  return t(`settings:${isWarning ? 'statusMappingWarn' : 'statusMappingErr'}${issue.code}`, values)
}

function StatusChip({ status, t, isDefault, actions }: { status: ColumnBaseStatus; t: TFunction; isDefault?: boolean; actions?: React.ReactNode }) {
  const category = statusCategory(status)
  return (
    <span data-status-chip={status} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${category ? STATUS_CATEGORY_CHIP[category] : ''}`}>
      {category && <span className={`h-1.5 w-1.5 rounded-full ${STATUS_CATEGORY_DOT[category]}`} aria-hidden />}
      {t(`common:status.${status}`, { defaultValue: status })}
      {isDefault && <span className="ml-0.5 rounded bg-background/70 px-1 text-[10px] font-semibold uppercase">{t('settings:statusMappingDefault')}</span>}
      {actions}
    </span>
  )
}

/**
 * Seção "Status e colunas" (change mapeamento-status-colunas): no modo mapeado, o admin
 * escolhe quais status ficam em cada coluna; os alertas são calculados ao vivo com a
 * mesma função do servidor (`diagnoseMapping`) e nunca bloqueiam — salvar com alertas
 * pede confirmação. No modo clássico, a seção só informa, sem editar nada.
 */
export function StatusMappingSection({ columns, mode, isAdmin, isOpen, onToggle, onPreview, onSave }: Props) {
  const { t } = useTranslation(['settings', 'common'])
  const ordered = useMemo(() => orderMappableColumns(columns), [columns])
  const initial = useMemo(() => Object.fromEntries(ordered.map(column => [column.id, columnStatuses(column)])) as Record<string, ColumnBaseStatus[]>, [ordered])
  const [draft, setDraft] = useState(initial)
  const [confirm, setConfirm] = useState<StatusMappingPreview | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  useEffect(() => { setDraft(initial) }, [initial])

  const editable = mode === 'MAPPED' && isAdmin
  const draftColumns = ordered.map(column => ({ ...column, statuses: draft[column.id] ?? [], baseStatus: draft[column.id]?.[0] ?? column.baseStatus }))
  const dirty = ordered.some(column => (draft[column.id] ?? []).join() !== (initial[column.id] ?? []).join())
  const warnings = diagnoseMapping(mode === 'MAPPED' ? draftColumns : ordered)
  const owner = new Map<ColumnBaseStatus, string>()
  for (const column of ordered) for (const status of draft[column.id] ?? []) owner.set(status, column.id)
  const unmapped = COLUMN_STATUS_CATALOG.filter(status => !owner.has(status))
  const mapping = (): StatusMappingEntry[] => ordered.map(column => ({ columnId: column.id, statuses: draft[column.id] ?? [] }))

  const update = (change: (current: Record<string, ColumnBaseStatus[]>) => Record<string, ColumnBaseStatus[]>) => { setNotice(''); setError(''); setDraft(change) }
  // Um status fica em uma única coluna: adicionar numa coluna tira de onde estava.
  const addStatus = (columnId: string, status: ColumnBaseStatus) => update(current => {
    const next = Object.fromEntries(Object.entries(current).map(([id, statuses]) => [id, statuses.filter(item => item !== status)]))
    next[columnId] = [...(next[columnId] ?? []), status]
    return next
  })
  const removeStatus = (columnId: string, status: ColumnBaseStatus) => update(current => ({ ...current, [columnId]: (current[columnId] ?? []).filter(item => item !== status) }))
  const makeDefault = (columnId: string, status: ColumnBaseStatus) => update(current => ({ ...current, [columnId]: [status, ...(current[columnId] ?? []).filter(item => item !== status)] }))

  async function save() {
    setSaving(true); setError('')
    try {
      const result = await onSave(mapping())
      setConfirm(null)
      setNotice(t('settings:statusMappingSaved', { count: result.relocatedCount }))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('settings:statusMappingSaveError'))
    } finally { setSaving(false) }
  }

  async function requestSave() {
    setSaving(true); setError(''); setNotice('')
    try {
      const preview = await onPreview(mapping())
      if (preview.errors.length) {
        setError(t('settings:statusMappingInvalid', { details: preview.errors.map(issue => mappingIssueText(issue, ordered, t)).join('; ') }))
        return
      }
      setConfirm(preview)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('settings:statusMappingSaveError'))
    } finally { setSaving(false) }
  }

  const columnName = (id: string | null) => ordered.find(column => column.id === id)?.name ?? t('settings:statusMappingNoColumn')

  return (
    <AccordionSection id="status-mapping" title={t('settings:statusMapping')} isOpen={isOpen} onToggle={onToggle}>
      <p className="mb-3 text-sm text-muted-foreground">{t('settings:statusMappingDescription')}</p>
      {mode === 'LEGACY' && (
        <div role="note" className="mb-3 flex gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm text-foreground">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
          <span>{t('settings:statusMappingLegacy')}</span>
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>{t('settings:statusMappingLegend')}:</span>
        {CATEGORIES.map(category => (
          <span key={category} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ring-1 ${STATUS_CATEGORY_CHIP[category]}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${STATUS_CATEGORY_DOT[category]}`} aria-hidden />{t(`settings:statusCategory${category}`)}
          </span>
        ))}
      </div>
      <ol className="space-y-2" aria-label={t('settings:statusMapping')}>
        {ordered.map(column => {
          const statuses = draft[column.id] ?? []
          const addable = COLUMN_STATUS_CATALOG.filter(status => !statuses.includes(status))
          return (
            <li key={column.id} data-mapping-column={column.id} className="rounded-lg border border-border bg-card px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-1 min-w-28 text-sm font-medium text-foreground">{column.name}</span>
                {statuses.length === 0 && <span className="text-xs italic text-muted-foreground">{t('settings:statusMappingEmptyColumn')}</span>}
                {statuses.map((status, index) => (
                  <StatusChip key={status} status={status} t={t} isDefault={mode === 'MAPPED' && index === 0 && statuses.length > 1} actions={editable && <>
                    {index > 0 && <button type="button" aria-label={t('settings:statusMappingMakeDefault', { status: t(`common:status.${status}`) })} title={t('settings:statusMappingMakeDefault', { status: t(`common:status.${status}`) })} onClick={() => makeDefault(column.id, status)} className="rounded p-0.5 hover:bg-background/70"><Star className="h-3 w-3" /></button>}
                    <button type="button" aria-label={t('settings:statusMappingRemove', { status: t(`common:status.${status}`) })} title={t('settings:statusMappingRemove', { status: t(`common:status.${status}`) })} onClick={() => removeStatus(column.id, status)} className="rounded p-0.5 hover:bg-background/70"><X className="h-3 w-3" /></button>
                  </>} />
                ))}
                {editable && addable.length > 0 && (
                  <select aria-label={`${t('settings:statusMappingAdd')} ${column.name}`} value="" onChange={event => { if (event.target.value) addStatus(column.id, event.target.value as ColumnBaseStatus) }} className="ml-auto rounded-md border border-input bg-background px-2 py-1 text-xs">
                    <option value="">{t('settings:statusMappingAdd')}</option>
                    {addable.map(status => {
                      const label = t(`common:status.${status}`, { defaultValue: status })
                      const from = owner.get(status)
                      return <option key={status} value={status}>{from ? t('settings:statusMappingInColumn', { status: label, column: columnName(from) }) : label}</option>
                    })}
                  </select>
                )}
              </div>
            </li>
          )
        })}
      </ol>
      {mode === 'MAPPED' && (
        <div className="mt-3 rounded-lg border border-dashed border-border px-4 py-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('settings:statusMappingUnmapped')}</p>
          {unmapped.length === 0
            ? <p className="text-xs text-muted-foreground">{t('settings:statusMappingAllMapped')}</p>
            : <div className="flex flex-wrap gap-2">{unmapped.map(status => <StatusChip key={status} status={status} t={t} />)}</div>}
        </div>
      )}
      <div className="mt-3" aria-live="polite">
        {mode === 'LEGACY' && warnings.length > 0 && <p className="mb-1 text-xs font-semibold text-muted-foreground">{t('settings:statusMappingLegacyDiagnosis')}</p>}
        {warnings.length === 0
          ? <p className="text-xs text-emerald-700 dark:text-emerald-300">{t('settings:statusMappingNoWarnings')}</p>
          : (
            <ul aria-label={t('settings:statusMappingWarnings')} className="space-y-1">
              {warnings.map((issue, index) => (
                <li key={`${issue.code}-${issue.columnId ?? issue.status}-${index}`} data-mapping-warning={issue.code} className="flex gap-1.5 text-xs text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />{mappingIssueText(issue, ordered, t)}
                </li>
              ))}
            </ul>
          )}
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}
      {notice && <p role="status" className="mt-2 text-xs text-emerald-700 dark:text-emerald-300">{notice}</p>}
      {editable && (
        <div className="mt-4 flex justify-end gap-2">
          {dirty && <button type="button" onClick={() => { setDraft(initial); setError('') }} className="rounded-lg bg-muted px-3 py-1.5 text-sm">{t('settings:statusMappingDiscard')}</button>}
          <button type="button" disabled={!dirty || saving} onClick={() => void requestSave()} className="rounded-lg bg-primary px-4 py-1.5 text-sm font-semibold text-primary-foreground disabled:opacity-50">{t('settings:statusMappingSave')}</button>
        </div>
      )}
      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setConfirm(null)} />
          <div role="dialog" aria-modal="true" aria-label={t('settings:statusMappingConfirmTitle')} className="relative w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-2xl">
            <h3 className="mb-2 font-semibold text-foreground">{t('settings:statusMappingConfirmTitle')}</h3>
            {confirm.warnings.length > 0 && <>
              <p className="mb-2 text-sm text-muted-foreground">{t('settings:statusMappingConfirmWarnings')}</p>
              <ul className="mb-3 space-y-1">{confirm.warnings.map((issue, index) => <li key={index} className="flex gap-1.5 text-xs text-amber-800 dark:text-amber-200"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />{mappingIssueText(issue, ordered, t)}</li>)}</ul>
            </>}
            {confirm.relocatedCount > 0 && <>
              <p className="mb-1 text-sm text-foreground">{t('settings:statusMappingRelocations', { count: confirm.relocatedCount })}</p>
              <ul className="mb-3 space-y-0.5">{confirm.relocations.map((relocation, index) => <li key={index} className="text-xs text-muted-foreground">{t('settings:statusMappingRelocationLine', { status: t(`common:status.${relocation.status}`, { defaultValue: relocation.status }), from: columnName(relocation.fromColumnId), to: columnName(relocation.toColumnId), count: relocation.count })}</li>)}</ul>
            </>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirm(null)} className="rounded-lg bg-muted px-3 py-1.5 text-sm">{t('common:cancel')}</button>
              <button type="button" disabled={saving} onClick={() => void save()} className="rounded-lg bg-primary px-4 py-1.5 text-sm font-semibold text-primary-foreground disabled:opacity-50">{confirm.warnings.length > 0 ? t('settings:statusMappingConfirmSave') : t('settings:statusMappingConfirmPlain')}</button>
            </div>
          </div>
        </div>
      )}
    </AccordionSection>
  )
}
