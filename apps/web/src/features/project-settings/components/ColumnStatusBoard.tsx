import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { AlertTriangle, Check, GripVertical, Pencil, Plus, Star, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCorners, useDroppable, useSensor, useSensors,
  type Announcements, type DragEndEvent, type DragOverEvent, type DragStartEvent, type Over,
} from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { columnStatuses, diagnoseMapping, orderMappableColumns, statusCategory, type ColumnBaseStatus, type StatusCategory } from '@azy-board/domain'
import { STATUS_CATEGORY_CHIP, STATUS_CATEGORY_DOT } from '../../../lib/statusCategory'
import type { Column } from '../model/types'
import {
  UNMAPPED_CONTAINER, containerOf, draftFrom, draftSignature, makeDefault, moveStatus, reconcileDraft, sameDraft, unmappedStatuses,
  type MappingDraft,
} from '../model/statusMappingDraft'
import { mappingIssueText, type StatusMappingEntry, type StatusMappingPreview } from './statusMappingText'
import { ColumnWeightControl } from './ColumnWeightControl'

interface Props {
  columns: Column[]
  isAdmin: boolean
  derivedWeights: Map<string, number>
  onPreview: (mapping: StatusMappingEntry[]) => Promise<StatusMappingPreview>
  onSave: (mapping: StatusMappingEntry[]) => Promise<{ relocatedCount: number }>
  onCreateColumn: (name: string) => Promise<void>
  onRenameColumn: (id: string, name: string) => Promise<void>
  onRequestDeleteColumn: (column: Column) => void
  onUpdateColumnWeight: (id: string, weight: number | null) => Promise<void>
}

interface DragData { container: string; status?: ColumnBaseStatus }

const CATEGORIES: StatusCategory[] = ['TODO', 'IN_PROGRESS', 'DONE']
const statusItemId = (status: ColumnBaseStatus) => 'status:' + status
const containerId = (id: string) => 'container:' + id

function StatusCardView({ status, t, isDefault, dragging, overlay, handle, actions }: {
  status: ColumnBaseStatus; t: TFunction; isDefault?: boolean; dragging?: boolean; overlay?: boolean
  handle?: React.ReactNode; actions?: React.ReactNode
}) {
  const category = statusCategory(status)
  return (
    <div
      data-status-card={status}
      className={`flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium ring-1 ${category ? STATUS_CATEGORY_CHIP[category] : 'bg-card ring-border'} ${dragging ? 'opacity-40' : ''} ${overlay ? 'shadow-lg ring-2' : 'shadow-sm'}`}
    >
      {handle}
      {category && <span className={`h-2 w-2 shrink-0 rounded-full ${STATUS_CATEGORY_DOT[category]}`} aria-hidden />}
      <span className="min-w-0 flex-1 truncate">{t(`common:status.${status}`, { defaultValue: status })}</span>
      {isDefault && <span title={t('settings:statusMappingDefault')} className="inline-flex"><Star className="h-3 w-3 fill-amber-400 text-amber-500" aria-hidden /><span className="sr-only">{t('settings:statusMappingDefault')}</span></span>}
      {actions}
    </div>
  )
}

function SortableStatus({ status, container, index, editable, t, onMakeDefault }: {
  status: ColumnBaseStatus; container: string; index: number; editable: boolean; t: TFunction
  onMakeDefault?: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: statusItemId(status), data: { container, status } satisfies DragData, disabled: !editable,
  })
  const label = t(`common:status.${status}`, { defaultValue: status })
  return (
    // O card inteiro arrasta com o ponteiro (como no Jira); pelo teclado, o foco fica na alça.
    <li ref={setNodeRef} {...listeners} style={{ transform: CSS.Transform.toString(transform), transition }} className={editable ? 'cursor-grab touch-none active:cursor-grabbing' : ''}>
      <StatusCardView
        status={status}
        t={t}
        dragging={isDragging}
        isDefault={container !== UNMAPPED_CONTAINER && index === 0}
        handle={editable && (
          <button type="button" {...attributes} aria-label={t('settings:statusMappingDragHandle', { status: label })} className="-ml-0.5 rounded p-0.5 hover:bg-background/70">
            <GripVertical className="h-3.5 w-3.5" aria-hidden />
          </button>
        )}
        actions={editable && onMakeDefault && (
          <button type="button" onClick={onMakeDefault} onPointerDown={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()} aria-label={t('settings:statusMappingMakeDefault', { status: label })} title={t('settings:statusMappingMakeDefault', { status: label })} className="rounded p-0.5 hover:bg-background/70">
            <Star className="h-3 w-3" aria-hidden />
          </button>
        )}
      />
    </li>
  )
}

function StatusContainer({ id, statuses, editable, highlighted, t, onMakeDefault, emptyText }: {
  id: string; statuses: ColumnBaseStatus[]; editable: boolean; highlighted: boolean; t: TFunction
  onMakeDefault?: (status: ColumnBaseStatus) => void; emptyText: string
}) {
  const { setNodeRef } = useDroppable({ id: containerId(id), data: { container: id } satisfies DragData, disabled: !editable })
  return (
    <SortableContext id={id} items={statuses.map(statusItemId)} strategy={verticalListSortingStrategy}>
      <ul ref={setNodeRef} data-status-container={id} className={`flex min-h-24 flex-1 flex-col gap-1.5 rounded-md p-1.5 transition-colors ${highlighted ? 'bg-primary/10 ring-2 ring-primary/40' : ''}`}>
        {statuses.map((status, index) => (
          <SortableStatus key={status} status={status} container={id} index={index} editable={editable} t={t}
            onMakeDefault={onMakeDefault && index > 0 ? () => onMakeDefault(status) : undefined} />
        ))}
        {statuses.length === 0 && (
          <li className="flex flex-1 items-center justify-center rounded-md border border-dashed border-border px-2 py-4 text-center text-[11px] italic text-muted-foreground">{emptyText}</li>
        )}
      </ul>
    </SortableContext>
  )
}

/**
 * Editor "Colunas e status" do modo mapeado, no estilo do Jira: o painel "Status não
 * mapeados" fica à esquerda, as colunas do board na ordem do board e os status são
 * arrastados entre elas (o primeiro status de cada coluna é o padrão). As operações de
 * coluna (criar, renomear, excluir, peso) gravam na hora; o mapeamento é um rascunho
 * com prévia e confirmação, conciliado quando as colunas mudam, para não perder o que
 * ainda não foi salvo.
 */
export function ColumnStatusBoard({ columns, isAdmin, derivedWeights, onPreview, onSave, onCreateColumn, onRenameColumn, onRequestDeleteColumn, onUpdateColumnWeight }: Props) {
  const { t } = useTranslation(['settings', 'common'])
  const ordered = useMemo(() => orderMappableColumns(columns), [columns])
  const server = useMemo(() => draftFrom(ordered.map(column => ({ id: column.id, statuses: columnStatuses(column) }))), [ordered])
  const serverKey = draftSignature(server)
  const [draft, setDraft] = useState<MappingDraft>(server)
  const baseRef = useRef(server)
  const draftRef = useRef(draft)
  draftRef.current = draft
  const snapshotRef = useRef<MappingDraft | null>(null)
  const [active, setActive] = useState<ColumnBaseStatus | null>(null)
  const [overContainer, setOverContainer] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<StatusMappingPreview | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null)
  const [newName, setNewName] = useState('')

  // Colunas mudaram no servidor: sem alterações pendentes, o rascunho acompanha; com
  // alterações pendentes, concilia (coluna excluída libera os status, coluna nova entra).
  useEffect(() => {
    setDraft(current => sameDraft(current, baseRef.current) ? server : reconcileDraft(current, server))
    baseRef.current = server
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverKey])

  const editable = isAdmin
  const dirty = !sameDraft(draft, server)
  const draftColumns = ordered.map(column => ({ ...column, statuses: draft[column.id] ?? [], baseStatus: draft[column.id]?.[0] ?? column.baseStatus }))
  const warnings = diagnoseMapping(draftColumns)
  const unmapped = unmappedStatuses(draft)
  const mapping = (): StatusMappingEntry[] => ordered.map(column => ({ columnId: column.id, statuses: draft[column.id] ?? [] }))
  const columnName = (id: string | null) => ordered.find(column => column.id === id)?.name ?? t('settings:statusMappingNoColumn')
  const containerName = (id: string) => id === UNMAPPED_CONTAINER ? t('settings:statusMappingUnmapped') : columnName(id)
  const statusLabel = (status: ColumnBaseStatus) => t(`common:status.${status}`, { defaultValue: status })

  const change = (next: MappingDraft) => { setNotice(''); setError(''); setDraft(next) }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  // Destino do arrasto: o contêiner e, quando o alvo é um status, a posição dele.
  function targetOf(over: Over | null): { container: string; index?: number } | null {
    const data = over?.data.current as DragData | undefined
    if (!data?.container) return null
    if (!data.status || data.container === UNMAPPED_CONTAINER) return { container: data.container }
    return { container: data.container, index: (draftRef.current[data.container] ?? []).indexOf(data.status) }
  }

  function onDragStart(event: DragStartEvent) {
    const data = event.active.data.current as DragData | undefined
    if (!data?.status) return
    snapshotRef.current = draftRef.current
    setActive(data.status)
    setOverContainer(data.container)
  }

  function onDragOver(event: DragOverEvent) {
    const status = (event.active.data.current as DragData | undefined)?.status
    const target = targetOf(event.over)
    if (!status || !target) return
    setOverContainer(target.container)
    if (containerOf(draftRef.current, status) === target.container) return
    const next = moveStatus(draftRef.current, status, target.container, target.index)
    draftRef.current = next
    change(next)
  }

  function onDragEnd(event: DragEndEvent) {
    const status = (event.active.data.current as DragData | undefined)?.status
    const target = targetOf(event.over)
    setActive(null); setOverContainer(null); snapshotRef.current = null
    if (!status || !target) return
    const from = containerOf(draftRef.current, status)
    if (from !== target.container) { change(moveStatus(draftRef.current, status, target.container, target.index)); return }
    if (from === UNMAPPED_CONTAINER || target.index === undefined || target.index < 0) return
    const list = draftRef.current[from] ?? []
    const oldIndex = list.indexOf(status)
    if (oldIndex !== target.index) change({ ...draftRef.current, [from]: arrayMove(list, oldIndex, target.index) })
  }

  function onDragCancel() {
    if (snapshotRef.current) setDraft(snapshotRef.current)
    snapshotRef.current = null
    setActive(null); setOverContainer(null)
  }

  const statusOf = (id: string | number) => String(id).replace(/^status:/, '') as ColumnBaseStatus
  const targetName = (over: Over | null) => { const target = targetOf(over); return target ? containerName(target.container) : '' }
  const announcements: Announcements = {
    onDragStart: ({ active: item }) => t('settings:statusMappingDragStart', { status: statusLabel(statusOf(item.id)) }),
    onDragOver: ({ active: item, over }) => over ? t('settings:statusMappingDragOver', { status: statusLabel(statusOf(item.id)), target: targetName(over) }) : undefined,
    onDragEnd: ({ active: item, over }) => over ? t('settings:statusMappingDragEnd', { status: statusLabel(statusOf(item.id)), target: targetName(over) }) : undefined,
    onDragCancel: ({ active: item }) => t('settings:statusMappingDragCancel', { status: statusLabel(statusOf(item.id)) }),
  }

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

  async function createColumn(event: FormEvent) {
    event.preventDefault()
    const name = newName.trim()
    if (!name) return
    await onCreateColumn(name)
    setNewName('')
  }

  return (
    <div data-column-status-board>
      <p className="mb-3 text-sm text-muted-foreground">{t('settings:statusMappingDescription')}</p>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>{t('settings:statusMappingLegend')}:</span>
        {CATEGORIES.map(category => (
          <span key={category} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ring-1 ${STATUS_CATEGORY_CHIP[category]}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${STATUS_CATEGORY_DOT[category]}`} aria-hidden />{t(`settings:statusCategory${category}`)}
          </span>
        ))}
      </div>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={onDragCancel}
        accessibility={{ announcements, screenReaderInstructions: { draggable: t('settings:statusMappingDragInstructions') } }}
      >
        {/* Não mapeados à esquerda (como no Jira) e as colunas em grade à direita, na ordem
            do board: tudo fica visível sem rolagem horizontal, que deslocaria o alvo no arrasto. */}
        <div className="flex items-stretch gap-3" role="list" aria-label={t('settings:columnsAndStatuses')}>
          <section role="listitem" aria-label={t('settings:statusMappingUnmapped')} data-mapping-unmapped className="flex w-44 shrink-0 flex-col rounded-lg border border-dashed border-border bg-muted/40">
            <header className="px-3 pb-1 pt-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('settings:statusMappingUnmapped')}</h3>
              <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{t('settings:statusMappingUnmappedHint')}</p>
            </header>
            <StatusContainer id={UNMAPPED_CONTAINER} statuses={unmapped} editable={editable} highlighted={active !== null && overContainer === UNMAPPED_CONTAINER} t={t} emptyText={t('settings:statusMappingAllMapped')} />
          </section>
          <div className="grid min-w-0 flex-1 content-start gap-3 [grid-template-columns:repeat(auto-fill,minmax(10.5rem,1fr))]">
          {ordered.map((column, columnIndex) => {
            const statuses = draft[column.id] ?? []
            const category = statuses[0] ? statusCategory(statuses[0]) : null
            const isEditing = editing?.id === column.id
            return (
              <section key={column.id} role="listitem" aria-label={column.name} data-mapping-column={column.id} className="flex flex-col overflow-hidden rounded-lg border border-border bg-card">
                <div className={`h-1 ${category ? STATUS_CATEGORY_DOT[category] : 'bg-border'}`} aria-hidden />
                <header className="space-y-1.5 px-3 pb-1 pt-2">
                  {isEditing ? (
                    <form className="flex items-center gap-1" onSubmit={event => { event.preventDefault(); void onRenameColumn(column.id, editing.name); setEditing(null) }}>
                      <input autoFocus aria-label={t('settings:statusMappingRenameColumn', { name: column.name })} value={editing.name} onChange={event => setEditing({ id: column.id, name: event.target.value })} className="min-w-0 flex-1 rounded border border-border bg-background px-1.5 py-0.5 text-sm" />
                      <button type="submit" aria-label={t('common:confirm')}><Check className="h-4 w-4" /></button>
                      <button type="button" aria-label={t('common:cancel')} onClick={() => setEditing(null)}><X className="h-4 w-4" /></button>
                    </form>
                  ) : (
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] font-semibold tabular-nums text-muted-foreground" aria-hidden>{columnIndex + 1}</span>
                      <h3 className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground" title={column.name}>{column.name}</h3>
                      {isAdmin && <>
                        <button type="button" aria-label={t('settings:statusMappingRenameColumn', { name: column.name })} title={t('settings:statusMappingRenameColumn', { name: column.name })} onClick={() => setEditing({ id: column.id, name: column.name })} className="rounded p-0.5 text-muted-foreground hover:text-foreground"><Pencil className="h-3.5 w-3.5" /></button>
                        <button type="button" aria-label={t('settings:statusMappingDeleteColumn', { name: column.name })} title={t('settings:statusMappingDeleteColumn', { name: column.name })} onClick={() => onRequestDeleteColumn(column)} className="rounded p-0.5"><Trash2 className="h-3.5 w-3.5 text-destructive" /></button>
                      </>}
                    </div>
                  )}
                  <ColumnWeightControl column={column} derivedWeight={derivedWeights.get(column.id) ?? 0} isAdmin={isAdmin} onUpdate={onUpdateColumnWeight} />
                </header>
                <StatusContainer
                  id={column.id}
                  statuses={statuses}
                  editable={editable}
                  highlighted={active !== null && overContainer === column.id}
                  t={t}
                  onMakeDefault={status => change(makeDefault(draftRef.current, column.id, status))}
                  emptyText={t('settings:statusMappingDropHere')}
                />
              </section>
            )
          })}
          {isAdmin && (
            <form role="listitem" onSubmit={event => void createColumn(event)} className="flex flex-col gap-2 rounded-lg border border-dashed border-border p-3">
              <input required aria-label={t('settings:columnName')} placeholder={t('settings:columnName')} value={newName} onChange={event => setNewName(event.target.value)} className="rounded-md border border-input bg-background px-2 py-1.5 text-sm" />
              <button className="inline-flex items-center justify-center gap-1 rounded-md bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground"><Plus className="h-4 w-4" aria-hidden />{t('settings:newColumn')}</button>
              <p className="text-[11px] leading-snug text-muted-foreground">{t('settings:statusMappingNewColumnHint')}</p>
            </form>
          )}
          </div>
        </div>
        <DragOverlay>{active ? <StatusCardView status={active} t={t} overlay handle={<GripVertical className="h-3.5 w-3.5" aria-hidden />} /> : null}</DragOverlay>
      </DndContext>

      <div className="mt-3" aria-live="polite">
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
        <div className="mt-4 flex items-center justify-end gap-2">
          {dirty && <span className="mr-auto text-xs text-amber-700 dark:text-amber-300">{t('settings:statusMappingPending')}</span>}
          {dirty && <button type="button" onClick={() => { setDraft(server); setError('') }} className="rounded-lg bg-muted px-3 py-1.5 text-sm">{t('settings:statusMappingDiscard')}</button>}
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
    </div>
  )
}
