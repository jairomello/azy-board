import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus } from 'lucide-react'
import {
  SortableContext,
  useSortable,
  horizontalListSortingStrategy,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useDroppable } from '@dnd-kit/core'
import { AddCardForm } from '../../../components/AddCardForm'
import { KanbanCard } from '../../../components/KanbanCard'
import { CardDropPlaceholder } from './CardDropPlaceholder'
import { useBoardDragAnimationValue } from '../hooks/useBoardDragAnimation'
import { useCardFlip } from '../hooks/useCardFlip'
import { CARD_REORDER_TRANSITION } from '../model/dragAnimation'
import { columnStatuses, statusCategory, type ColumnBaseStatus, type ItemType } from '@azy-board/domain'
import { STATUS_CATEGORY_DOT } from '../../../lib/statusCategory'
import type { Column, ItemData, Sprint } from '../model/types'
import { createCardAdvance, isMappedBoard, statusColumnMismatch, statusWithoutColumn } from '../model/cardAdvance'
import type { SubtasksProgress } from '../model/subtaskProgress'
import { sortBoardItemsByPosition } from '../model/interaction'
import { applyDoneColumnView, isDoneColumn, type DoneColumnSlice } from '../model/doneColumnView'
import { useDoneColumnViewContext } from '../hooks/useDoneColumnView'
import { DoneColumnToolbar } from './DoneColumnToolbar'
import type { ProjectVersion } from '../../../components/ItemModal'

const NO_SUBTASKS: ReadonlyMap<string, SubtasksProgress> = new Map()

interface BoardColumnsProps {
  laneId: string
  columns: Column[]
  versions: ProjectVersion[]
  sprints: Sprint[]
  tasks: ItemData[]
  /** Progresso das subtasks por id do pai; ausente em telas que não exibem a barra. */
  subtasksByParent?: ReadonlyMap<string, SubtasksProgress>
  parentId?: string
  allowAdd?: boolean
  columnAddForms: Record<string, boolean>
  onShowAddForm: (formKey: string) => void
  onHideAddForm: (formKey: string) => void
  onCardCreate: (colId: string, title: string, type: ItemType, parentId?: string, formKey?: string, versionId?: string, sprintId?: string) => Promise<void>
  // Kanban unificado: sem lane de história para herdar como pai, o botão abre a
  // criação contextual da coluna em vez do formulário inline.
  onQuickAdd?: (columnId: string) => void
  onOpenDetail: (id: string) => void
  onTitleSave: (id: string, title: string) => void
  onDelete?: (id: string) => void
  onArchive?: (id: string) => void
  // Card T49 — itens do caminho crítico a destacar.
  criticalIds?: ReadonlySet<string> | null
}

export function BoardColumns({
  laneId,
  columns,
  versions,
  sprints,
  tasks,
  subtasksByParent = NO_SUBTASKS,
  parentId,
  allowAdd = true,
  columnAddForms,
  onShowAddForm,
  onHideAddForm,
  onCardCreate,
  onQuickAdd,
  onOpenDetail,
  onTitleSave,
  onDelete,
  onArchive,
  criticalIds = null,
}: BoardColumnsProps) {
  const { t } = useTranslation('board')

  const columnSortableIds = columns.map(column => `${laneId}:col:${column.id}`)
  // Faixas de avanço resolvidas uma vez por render; cada card usa a faixa da sua coluna.
  const cardAdvance = createCardAdvance(columns)
  // Card T89 — o destaque de destino e a vaga vêm do ponteiro e da prévia. Sem o
  // arraste instrumentado (outras telas ou testes), a coluna volta a usar o `isOver`
  // do dnd-kit: `undefined` aqui significa "não há arraste instrumentado".
  const dragAnimation = useBoardDragAnimationValue()
  const preview = dragAnimation?.preview ?? null
  const activeTargetId = dragAnimation ? preview?.targetId ?? null : undefined
  const activeId = dragAnimation?.activeId ?? null
  const dragging = Boolean(dragAnimation?.dragging)
  // Modo mapeado: durante o arrasto de card, coluna com vários status vira uma zona por
  // status (como no Jira) e coluna sem status avisa que não recebe cards.
  const mapped = isMappedBoard(columns)
  // Change concluidas-recentes — coluna base DONE ordenada pela conclusão e recortada
  // pelo período escolhido; as demais seguem a ordem manual.
  const { view: doneView, onChange: onDoneViewChange } = useDoneColumnViewContext()
  const reference = new Date()

  // O deslizamento dos cards é do quadro, não do sortable: o dnd-kit não desloca
  // itens entre listas, e a prévia precisa valer em qualquer destino.
  const containerRef = useRef<HTMLDivElement | null>(null)
  useCardFlip(containerRef, {
    enabled: dragging && !dragAnimation?.reducedMotion,
    duration: CARD_REORDER_TRANSITION.duration,
    easing: CARD_REORDER_TRANSITION.easing,
  })

  return (
    <SortableContext id={`cols-${laneId}`} items={columnSortableIds} strategy={horizontalListSortingStrategy}>
      <div ref={containerRef} className="flex gap-3 overflow-x-auto pb-1" style={{ minHeight: 120 }}>
        {columns.map(column => {
          const ordered = sortBoardItemsByPosition(tasks.filter(task => task.columnId === column.id))
          const doneSlice: DoneColumnSlice | null = isDoneColumn(column) ? applyDoneColumnView(ordered, doneView, reference) : null
          const columnTasks = doneSlice ? doneSlice.visible : ordered
          const hiddenByPeriod = doneSlice ? doneSlice.total - doneSlice.visible.length : 0
          const sortableId = `${laneId}:col:${column.id}`
          const formKey = `${laneId}:${column.id}`
          // O card arrastado sai da ordem visível: ele vira um nó sem espaço
          // (`.kanban-card--dragging`) e quem ocupa o lugar é a vaga.
          const outrasTasks = activeId ? columnTasks.filter(task => task.id !== activeId) : columnTasks
          const cardArrastado = activeId ? columnTasks.find(task => task.id === activeId) : undefined
          // Card B14 — o id da coluna se repete em todas as lanes; quem identifica a
          // instância é o alvo prefixado pela lane (`preview.targetId`). Comparar só a
          // coluna desenhava uma vaga em cada lane.
          const vagaEm = dragging && preview?.targetId === sortableId ? preview.index : -1
          const alturaDaVaga = preview?.height ?? 0
          const renderCard = (task: ItemData, arrastando = false) => (
            <KanbanCard key={task.id} card={task} advance={cardAdvance(task) ?? undefined} subtasksProgress={subtasksByParent.get(task.id) ?? null} statusMismatchColumn={statusColumnMismatch(task, columns)?.name ?? null} statusUnmapped={statusWithoutColumn(task, columns)} onOpenDetail={onOpenDetail} onTitleSave={onTitleSave} onDelete={onDelete} onArchive={onArchive} critical={criticalIds?.has(task.id)} dragging={arrastando} />
          )
          return (
            <SortableColumn
              key={column.id}
              id={sortableId}
              colName={column.name}
              colCount={columnTasks.length}
              colTotal={doneSlice?.total}
              baseStatus={column.baseStatus}
              toolbar={doneSlice && onDoneViewChange ? <DoneColumnToolbar view={doneView} onChange={onDoneViewChange} /> : null}
            >
              <DroppableColumn droppableId={`${laneId}:drop:${column.id}`} isTarget={activeTargetId === undefined ? undefined : activeTargetId === sortableId}>
                {mapped && dragging && activeId && (columnStatuses(column).length !== 1) && (
                  <StatusDropZones laneId={laneId} columnId={column.id} statuses={columnStatuses(column)} />
                )}
                {allowAdd && (
                  <div className="board-column-add px-3 pt-2.5">
                    {onQuickAdd ? (
                      <button onClick={() => onQuickAdd(column.id)} className="board-add-card w-full flex items-center gap-1.5 px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg transition">
                        <Plus className="w-3.5 h-3.5" />
                        {t('addCard')}
                      </button>
                    ) : columnAddForms[formKey] ? (
                      <AddCardForm
                        versions={versions}
                        sprints={sprints}
                        onAdd={(title, type, versionId, sprintId) => onCardCreate(column.id, title, type, parentId, formKey, versionId, sprintId)}
                        onCancel={() => onHideAddForm(formKey)}
                      />
                    ) : (
                      <button onClick={() => onShowAddForm(formKey)} className="board-add-card w-full flex items-center gap-1.5 px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg transition">
                        <Plus className="w-3.5 h-3.5" />
                        {t('addCard')}
                      </button>
                    )}
                  </div>
                )}
                <div className="board-column-cards flex-1 px-3 pt-2 pb-9 space-y-2">
                  <SortableContext id={`${laneId}-cards-${column.id}`} items={columnTasks.map(task => task.id)} strategy={verticalListSortingStrategy}>
                    {outrasTasks.map((task, index) => (
                      <Fragment key={task.id}>
                        {index === vagaEm && <CardDropPlaceholder height={alturaDaVaga} index={index} />}
                        {renderCard(task)}
                      </Fragment>
                    ))}
                    {vagaEm >= 0 && vagaEm >= outrasTasks.length && <CardDropPlaceholder height={alturaDaVaga} index={outrasTasks.length} />}
                    {/* Nó sem espaço do card arrastado: o dnd-kit mede o item ativo na
                        soltura, então ele continua montado enquanto o arraste dura. */}
                    {cardArrastado && renderCard(cardArrastado, true)}
                  </SortableContext>
                  {hiddenByPeriod > 0 && onDoneViewChange && (
                    <p className="board-done-hidden pt-1 text-center text-[11px] text-muted-foreground" data-done-hidden={hiddenByPeriod}>
                      {t(hiddenByPeriod === 1 ? 'doneHiddenOne' : 'doneHiddenMany', { count: hiddenByPeriod })}
                      {' · '}
                      <button type="button" onClick={() => onDoneViewChange({ ...doneView, period: 'all' })} className="font-medium text-primary hover:underline">
                        {t('doneShowAll')}
                      </button>
                    </p>
                  )}
                </div>
              </DroppableColumn>
            </SortableColumn>
          )
        })}
      </div>
    </SortableContext>
  )
}

function SortableColumn({ id, colName, colCount, colTotal, baseStatus, toolbar, children }: { id: string; colName: string; colCount: number; colTotal?: number; baseStatus: string; toolbar?: React.ReactNode; children: React.ReactNode }) {
  const { t } = useTranslation('board')
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id })
  const statusColor = baseStatus === 'DONE' ? 'bg-status-done' : baseStatus === 'BLOCKED' ? 'bg-status-blocked' : baseStatus === 'IN_PROGRESS' ? 'bg-status-progress' : baseStatus === 'IN_HOMOLOGATION' ? 'bg-amber-400' : baseStatus === 'PLANNED' ? 'bg-sky-400' : 'bg-slate-400'

  return (
    <div ref={setNodeRef} data-drop-id={id} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1, zIndex: isDragging ? 10 : undefined }} className="board-column flex-shrink-0 w-[292px] bg-surface-raised border border-border/80 rounded-lg flex flex-col overflow-hidden">
      <div className="board-column-header px-3 py-2.5 cursor-grab active:cursor-grabbing select-none border-b border-border/70 bg-surface" {...attributes} {...listeners}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <svg className="w-2.5 h-2.5 text-muted-foreground/40 flex-shrink-0" fill="currentColor" viewBox="0 0 8 16"><circle cx="2" cy="2" r="1.5" /><circle cx="6" cy="2" r="1.5" /><circle cx="2" cy="8" r="1.5" /><circle cx="6" cy="8" r="1.5" /><circle cx="2" cy="14" r="1.5" /><circle cx="6" cy="14" r="1.5" /></svg>
            <span className={`w-1.5 h-1.5 rounded-full ${statusColor}`} />
            <span className="text-[11px] font-semibold text-foreground uppercase tracking-[0.08em]">{colName}</span>
          </div>
          {colTotal !== undefined && colTotal !== colCount ? (
            <span className="board-column-count min-w-5 h-5 px-1.5 rounded-full bg-muted text-[10px] font-semibold text-muted-foreground inline-flex items-center justify-center tabular-nums" title={t('doneCountTitle', { visible: colCount, total: colTotal })} data-done-total={colTotal}>{colCount}/{colTotal}</span>
          ) : (
            <span className="board-column-count min-w-5 h-5 px-1 rounded-full bg-muted text-[10px] font-semibold text-muted-foreground inline-flex items-center justify-center">{colCount}</span>
          )}
        </div>
      </div>
      {toolbar}
      {children}
    </div>
  )
}

function DroppableColumn({ droppableId, isTarget, children }: { droppableId: string; isTarget?: boolean; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: droppableId })
  // Card T89 — o destaque de destino segue o ponteiro (dnd-kit entrega `isOver` do
  // `pointerWithin`), não o `over`, e por isso pode ser desligado de fora.
  const highlighted = isTarget ?? isOver
  return <div ref={setNodeRef} className={`board-column-dropzone relative flex-1 flex flex-col min-h-24 transition-colors ${highlighted ? 'board-column-dropzone--over' : ''}`}>{children}</div>
}

/**
 * Zonas de status de uma coluna durante o arrasto (modo mapeado). A camada não recebe
 * eventos (`pointer-events: none`) para não disputar a colisão do dnd-kit: o destaque
 * segue o ponteiro e a soltura lê a zona pelo retângulo (`findStatusZoneAt`).
 */
function StatusDropZones({ laneId, columnId, statuses }: { laneId: string; columnId: string; statuses: ColumnBaseStatus[] }) {
  const { t } = useTranslation(['board', 'common'])
  const frameRef = useRef<HTMLDivElement | null>(null)
  const ref = useRef<HTMLDivElement | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)
  // As zonas ocupam só a parte visível da coluna: numa coluna mais alta que a área do
  // board, a zona de baixo ficaria fora da tela e a soltura cairia fora da coluna.
  const [visible, setVisible] = useState<{ top: number; height: number } | null>(null)
  useLayoutEffect(() => {
    const frame = frameRef.current
    if (!frame) return
    const measure = () => setVisible(visiblePart(frame))
    measure()
    window.addEventListener('scroll', measure, true)
    window.addEventListener('resize', measure)
    return () => {
      window.removeEventListener('scroll', measure, true)
      window.removeEventListener('resize', measure)
    }
  }, [])
  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      let found: string | null = null
      for (const zone of Array.from(ref.current?.querySelectorAll<HTMLElement>('[data-status-zone-status]') ?? [])) {
        const rect = zone.getBoundingClientRect()
        if (event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom) found = zone.dataset.statusZoneStatus ?? null
      }
      setHovered(found)
    }
    window.addEventListener('pointermove', onMove)
    return () => window.removeEventListener('pointermove', onMove)
  }, [])

  const style = visible ? { top: visible.top, height: visible.height } : { top: 0, bottom: 0 }
  if (statuses.length === 0) {
    return (
      <div ref={frameRef} className="pointer-events-none absolute inset-0 z-10">
        <div data-column-without-status="true" style={style} className="absolute inset-x-1.5 flex items-center justify-center rounded-md border-2 border-dashed border-border bg-card/90 px-3 text-center text-xs text-muted-foreground">
          {t('board:columnWithoutStatus')}
        </div>
      </div>
    )
  }
  return (
    <div ref={frameRef} className="pointer-events-none absolute inset-0 z-10" aria-hidden>
    <div ref={ref} style={style} className="absolute inset-x-0 flex flex-col gap-1.5 p-1.5">
      {statuses.map(status => {
        const category = statusCategory(status)
        const active = hovered === status
        return (
          <div
            key={status}
            data-status-zone-lane={laneId}
            data-status-zone-column={columnId}
            data-status-zone-status={status}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md border-2 border-dashed text-xs font-semibold transition-colors ${active ? 'border-primary bg-primary/15 text-foreground' : 'border-border bg-card/90 text-muted-foreground'}`}
          >
            {category && <span className={`h-2 w-2 rounded-full ${STATUS_CATEGORY_DOT[category]}`} />}
            {t(`common:status.${status}`, { defaultValue: status })}
          </div>
        )
      })}
    </div>
    </div>
  )
}

/**
 * Parte visível de um elemento: o retângulo dele recortado pelos ancestrais que rolam
 * e pela janela, em coordenadas relativas ao topo do próprio elemento.
 */
function visiblePart(element: HTMLElement): { top: number; height: number } {
  const rect = element.getBoundingClientRect()
  let top = Math.max(rect.top, 0)
  let bottom = Math.min(rect.bottom, window.innerHeight)
  for (let node = element.parentElement; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY
    if (overflow !== 'auto' && overflow !== 'scroll' && overflow !== 'hidden') continue
    const box = node.getBoundingClientRect()
    top = Math.max(top, box.top)
    bottom = Math.min(bottom, box.bottom)
  }
  const height = Math.max(bottom - top, 48)
  return { top: Math.max(0, top - rect.top), height }
}
