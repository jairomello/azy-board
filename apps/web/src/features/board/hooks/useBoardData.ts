import { useCallback, useEffect, useMemo, type SetStateAction } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../../lib/api'
import { onAssistantMutation } from '../../../lib/dataEvents'
import { useWebSocket } from '../../../hooks/useWebSocket'
import { useAuth } from '../../../contexts/AuthContext'
import { queryKeys } from '../../../lib/queryKeys'
import type { ProjectMember, ProjectVersion, CostCenter } from '../../../components/ItemModal'
import type { Tag } from '../../../components/TagSelector'
import type { BoardMode } from '@azy-board/domain'
import type { WsEvent, WsEventType } from '@azy-board/realtime-contracts'
import { BOARD_INVALIDATE_EVENT_TYPES, BOARD_PATCH_EVENT_TYPES } from '../../../lib/realtimeEvents'
import {
  computeIsLeaf,
  upsertItem,
  type Column,
  type ItemData,
  type Module,
  type ProjectContext,
  type Sprint,
} from '../model/types'
import { hydrateItemTags } from '../model/boardTags'
import { completedAtAfterStatus } from '../model/doneColumnView'

// Os patches de status não trazem a data de conclusão: ela é derivada com a mesma
// regra do trigger do banco até a próxima leitura (change concluidas-recentes).
function withStatusPatch(item: ItemData, updates: Record<string, unknown>): ItemData {
  const next = { ...item, ...updates } as ItemData
  if (typeof updates.status !== 'string' || 'completedAt' in updates) return next
  return { ...next, completedAt: completedAtAfterStatus(item, updates.status, new Date().toISOString()) }
}

// Estado remoto do board mantido na camada de cache (TanStack Query).
export interface BoardData {
  columns: Column[]
  allItems: ItemData[]
  modules: Module[]
  sprints: Sprint[]
  members: ProjectMember[]
  projectTags: Tag[]
  projectVersions: ProjectVersion[]
  projectCostCenters: CostCenter[]
  projectSquads: Array<{ id: string; name: string }>
  projectName: string
  boardMode: BoardMode
  simpleStoryId: string | null
  hideModules: boolean
  hideEpics: boolean
  advancedChecklists: boolean
  projectIcon: string | null
  projectColor: string | null
}

export interface BoardItemsPage {
  data: ItemData[]
  hasMore?: boolean
  nextCursor?: string | null
}

export type BoardItemsResponse = ItemData[] | BoardItemsPage

export function normalizeBoardItemsResponse(response: BoardItemsResponse): ItemData[] {
  return Array.isArray(response) ? response : response.data
}

export async function loadAllBoardItems(
  loadPage: (cursor?: string) => Promise<BoardItemsResponse>,
): Promise<ItemData[]> {
  const firstPage = await loadPage()
  if (Array.isArray(firstPage)) return firstPage

  const items = [...firstPage.data]
  let page = firstPage
  while (page.hasMore) {
    if (!page.nextCursor) throw new Error('A paginação dos itens do board não retornou o próximo cursor')
    const nextPage = await loadPage(page.nextCursor)
    if (Array.isArray(nextPage)) {
      items.push(...nextPage)
      break
    }
    page = nextPage
    items.push(...page.data)
  }
  return items
}

const EMPTY_BOARD: BoardData = {
  columns: [],
  allItems: [],
  modules: [],
  sprints: [],
  members: [],
  projectTags: [],
  projectVersions: [],
  projectCostCenters: [],
  projectSquads: [],
  projectName: '',
  boardMode: 'HIERARCHICAL',
  simpleStoryId: null,
  hideModules: false,
  hideEpics: false,
  advancedChecklists: false,
  projectIcon: null,
  projectColor: null,
}

function resolveValue<T>(previous: T, value: SetStateAction<T>): T {
  return typeof value === 'function' ? (value as (prev: T) => T)(previous) : value
}

// Eventos cujo payload não mapeia 1:1 para o cache do board são reconciliados
// por refetch em vez de patch (honestidade de mecanismo por evento).
export function needsBoardRefetch(event: WsEvent): boolean {
  const payload = (event.payload ?? {}) as { reordered?: boolean; unarchived?: boolean; itemIds?: string[]; itemId?: string; archived?: boolean }
  // A reordenação traz a ordem completa em `itemIds`: aplicar direto mantém o
  // movimento otimista na tela. Refazer a leitura aqui era o que fazia a interface
  // depender do banco — e a leitura podia chegar antes do commit do reorder,
  // devolvendo a ordem antiga até um refresh manual.
  if (payload.reordered && Array.isArray(payload.itemIds)) return false
  if (payload.reordered) return true                                  // ordem sem lista para aplicar
  if (payload.unarchived) return true                                 // restauração exige os itens completos
  if (payload.itemIds && !payload.itemId && !payload.archived) return true // "touch" sem estado para aplicar
  return false
}

// Reducer puro de eventos WebSocket sobre o cache do board (testável isoladamente).
export function applyBoardEvent(previous: BoardData, event: WsEvent): BoardData {
  switch (event.type) {
    case 'CARD_MOVED': {
      const { itemId, columnId, status } = event.payload as { itemId: string; columnId: string; status: string }
      return { ...previous, allItems: previous.allItems.map(item => item.id === itemId ? withStatusPatch(item, { columnId, status }) : item) }
    }
    case 'ITEM_CREATED':
      return { ...previous, allItems: upsertItem(previous.allItems, event.payload as ItemData) }
    case 'MODULE_CREATED': {
      const module = event.payload as Module
      return { ...previous, modules: previous.modules.some(item => item.id === module.id) ? previous.modules : [...previous.modules, module] }
    }
    case 'ITEM_UPDATED': {
      const payload = event.payload as { itemId?: string; itemIds?: string[]; archived?: boolean; [key: string]: unknown }
      // Arquivamento em lote: remove os itens do cache pelo conjunto de ids.
      if (payload.archived && Array.isArray(payload.itemIds)) {
        const ids = new Set(payload.itemIds)
        return { ...previous, allItems: computeIsLeaf(previous.allItems.filter(item => !ids.has(item.id))) }
      }
      const { itemId, itemIds: _itemIds, ...updates } = payload
      return itemId ? { ...previous, allItems: computeIsLeaf(previous.allItems.map(item => item.id === itemId ? withStatusPatch(item, updates) : item)) } : previous
    }
    case 'ITEM_DELETED': {
      const { itemId } = event.payload as { itemId: string }
      return { ...previous, allItems: computeIsLeaf(previous.allItems.filter(item => item.id !== itemId)) }
    }
    case 'CARD_UPDATED': {
      const { taskId, itemId, reordered, itemIds, ...updates } = event.payload as { taskId?: string; itemId?: string; reordered?: boolean; itemIds?: string[]; [key: string]: unknown }
      // Reordenação: a ordem completa vem no payload, então a posição de cada card
      // é aplicada no cliente sem reler o banco.
      if (reordered && Array.isArray(itemIds)) {
        const positions = new Map(itemIds.map((id, position) => [id, position]))
        return {
          ...previous,
          allItems: previous.allItems.map(item => positions.has(item.id) ? { ...item, position: positions.get(item.id)! } : item),
        }
      }
      const id = itemId ?? taskId
      return id ? { ...previous, allItems: previous.allItems.map(item => item.id === id ? withStatusPatch(item, updates) : item) } : previous
    }
    case 'TASK_CLAIMED': {
      const { itemId, taskId, assigneeId } = event.payload as { itemId?: string; taskId?: string; assigneeId: string }
      const id = itemId ?? taskId
      return id ? { ...previous, allItems: previous.allItems.map(item => item.id === id ? withStatusPatch(item, { assigneeId, status: 'IN_PROGRESS' }) : item) } : previous
    }
    case 'SUBTASK_CREATED': {
      const { parentId: newParentId, item, task } = event.payload as { parentId: string; item?: ItemData; task?: ItemData }
      const newItem = item ?? task
      return newItem ? { ...previous, allItems: upsertItem(previous.allItems, { ...newItem, parentId: newParentId }) } : previous
    }
    case 'CHECKLIST_UPDATED': {
      const { itemId, progress } = event.payload as { itemId: string; progress: { checked: number; total: number } }
      return { ...previous, allItems: previous.allItems.map(item => item.id === itemId ? { ...item, checklistProgress: progress.total > 0 ? progress : null } : item) }
    }
    default:
      return previous
  }
}

export function useBoardData(projectId: string | undefined) {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const key = useMemo(() => queryKeys.board(user?.id, projectId), [user?.id, projectId])

  const query = useQuery({
    queryKey: key,
    enabled: Boolean(projectId),
    queryFn: async ({ signal }) => {
      const pid = projectId as string
      const [cols, its, mods, tags, sprs, mbrs, vers, ccs, sqs, proj] = await Promise.all([
        api.get<Column[]>(`/projects/${pid}/columns`, { signal }),
        loadAllBoardItems((cursor) => {
          const params = new URLSearchParams({ limit: '100' })
          if (cursor) params.set('cursor', cursor)
          return api.get<BoardItemsResponse>(`/projects/${pid}/items?${params.toString()}`, { signal })
        }),
        api.get<Module[]>(`/projects/${pid}/modules`, { signal }),
        api.get<Tag[]>(`/projects/${pid}/tags`, { signal }),
        api.get<Sprint[]>(`/projects/${pid}/sprints`, { signal }).catch(() => [] as Sprint[]),
        api.get<ProjectMember[]>(`/projects/${pid}/members`, { signal }).catch(() => [] as ProjectMember[]),
        api.get<ProjectVersion[]>(`/projects/${pid}/versions`, { signal }).catch(() => [] as ProjectVersion[]),
        api.get<CostCenter[]>(`/projects/${pid}/cost-centers`, { signal }).catch(() => [] as CostCenter[]),
        api.get<{ id: string; name: string }[]>(`/projects/${pid}/squads`, { signal }).catch(() => []),
        api.get<ProjectContext>(`/projects/${pid}`, { signal }).catch(() => ({ name: '', boardMode: 'HIERARCHICAL' as const, simpleStoryId: null, hideModules: false, hideEpics: false, advancedChecklists: false, icon: null, color: null })),
      ])
      return {
        columns: cols,
         allItems: computeIsLeaf(hydrateItemTags(its, tags)),
        modules: mods,
        sprints: sprs,
        members: mbrs,
        projectTags: tags,
        projectVersions: vers,
        projectCostCenters: ccs,
        projectSquads: sqs,
        projectName: proj.name,
        boardMode: proj.boardMode ?? 'HIERARCHICAL',
        simpleStoryId: proj.simpleStoryId ?? null,
        hideModules: Boolean(proj.hideModules),
        hideEpics: Boolean(proj.hideEpics),
        advancedChecklists: Boolean(proj.advancedChecklists),
        projectIcon: proj.icon ?? null,
        projectColor: proj.color ?? null,
      } satisfies BoardData
    },
  })

  const data = query.data ?? EMPTY_BOARD

  const patch = useCallback((updater: (previous: BoardData) => BoardData) => {
    queryClient.setQueryData<BoardData>(key, (previous) => previous ? updater(previous) : previous)
  }, [queryClient, key])

  // A promise é devolvida de propósito: a barreira de refetch do RealtimeSession
  // aguarda esta chamada (`await deps.refetch()`), e com `void` a barreira abria
  // antes da releitura terminar — a resposta atrasada sobrescrevia o estado aplicado.
  const invalidateBoard = useCallback(() => (
    queryClient.invalidateQueries({ queryKey: key })
  ), [queryClient, key])

  // Cancela leituras do quadro já em voo: sem isso, uma resposta pedida antes da
  // mutação (foco da janela, ressincronização, barreira anterior) chega depois e
  // devolve o card para a posição antiga.
  const cancelBoardReads = useCallback(() => {
    void queryClient.cancelQueries({ queryKey: key })
  }, [queryClient, key])

  const setColumns = useCallback((value: SetStateAction<Column[]>) => patch(prev => ({ ...prev, columns: resolveValue(prev.columns, value) })), [patch])
  const setAllItems = useCallback((value: SetStateAction<ItemData[]>) => patch(prev => ({ ...prev, allItems: resolveValue(prev.allItems, value) })), [patch])
  const setModules = useCallback((value: SetStateAction<Module[]>) => patch(prev => ({ ...prev, modules: resolveValue(prev.modules, value) })), [patch])
  const setSprints = useCallback((value: SetStateAction<Sprint[]>) => patch(prev => ({ ...prev, sprints: resolveValue(prev.sprints, value) })), [patch])
  const setMembers = useCallback((value: SetStateAction<ProjectMember[]>) => patch(prev => ({ ...prev, members: resolveValue(prev.members, value) })), [patch])
  const setProjectTags = useCallback((value: SetStateAction<Tag[]>) => patch(prev => ({ ...prev, projectTags: resolveValue(prev.projectTags, value) })), [patch])
  const setProjectVersions = useCallback((value: SetStateAction<ProjectVersion[]>) => patch(prev => ({ ...prev, projectVersions: resolveValue(prev.projectVersions, value) })), [patch])
  const setProjectCostCenters = useCallback((value: SetStateAction<CostCenter[]>) => patch(prev => ({ ...prev, projectCostCenters: resolveValue(prev.projectCostCenters, value) })), [patch])
  const setProjectSquads = useCallback((value: SetStateAction<Array<{ id: string; name: string }>>) => patch(prev => ({ ...prev, projectSquads: resolveValue(prev.projectSquads, value) })), [patch])
  const setProjectName = useCallback((value: SetStateAction<string>) => patch(prev => ({ ...prev, projectName: resolveValue(prev.projectName, value) })), [patch])
  const setBoardMode = useCallback((value: SetStateAction<BoardMode>) => patch(prev => ({ ...prev, boardMode: resolveValue(prev.boardMode, value) })), [patch])
  const setSimpleStoryId = useCallback((value: SetStateAction<string | null>) => patch(prev => ({ ...prev, simpleStoryId: resolveValue(prev.simpleStoryId, value) })), [patch])
  const setAdvancedChecklists = useCallback((value: SetStateAction<boolean>) => patch(prev => ({ ...prev, advancedChecklists: resolveValue(prev.advancedChecklists, value) })), [patch])
  // Compatibilidade de assinatura: o carregamento é derivado do estado da query.
  const setLoading = useCallback(() => {}, [])

  // Mutação feita pelo assistente invalida o board do projeto afetado.
  useEffect(() => onAssistantMutation(({ result }) => {
    const payload = result && typeof result === 'object' ? result as Record<string, unknown> : null
    const resultProjectId = typeof payload?.projectId === 'string'
      ? payload.projectId
      : payload?.project && typeof payload.project === 'object' && typeof (payload.project as Record<string, unknown>).id === 'string'
        ? (payload.project as Record<string, unknown>).id as string
        : null
    if (!resultProjectId || resultProjectId === projectId) invalidateBoard()
  }), [projectId, invalidateBoard])

  const boardHandlers = useMemo(() => {
    const handlers: Partial<Record<WsEventType, (event: WsEvent) => void>> = {}
    for (const type of BOARD_PATCH_EVENT_TYPES) {
      handlers[type] = (event) => {
        if (needsBoardRefetch(event)) {
          invalidateBoard()
          return
        }
        patch(previous => applyBoardEvent(previous, event))
      }
    }
    for (const type of BOARD_INVALIDATE_EVENT_TYPES) {
      handlers[type] = () => invalidateBoard()
    }
    return handlers
  }, [patch, invalidateBoard])

  // Ressincronização explícita: replay impossível → refetch do board.
  const syncState = useWebSocket(projectId ?? null, boardHandlers, invalidateBoard)

  return {
    columns: data.columns, setColumns,
    allItems: data.allItems, setAllItems,
    modules: data.modules, setModules,
    sprints: data.sprints, setSprints,
    members: data.members, setMembers,
    projectTags: data.projectTags, setProjectTags,
    projectVersions: data.projectVersions, setProjectVersions,
    versionsLoaded: Boolean(query.data),
    projectCostCenters: data.projectCostCenters, setProjectCostCenters,
    costCentersLoaded: Boolean(query.data),
    projectSquads: data.projectSquads, setProjectSquads,
    projectName: data.projectName, setProjectName,
    boardMode: data.boardMode, setBoardMode,
    simpleStoryId: data.simpleStoryId, setSimpleStoryId,
    hideModules: data.hideModules,
    hideEpics: data.hideEpics,
    advancedChecklists: data.advancedChecklists, setAdvancedChecklists,
    projectIcon: data.projectIcon, projectColor: data.projectColor,
    loading: query.isPending, setLoading,
    syncState,
    invalidateBoard,
    cancelBoardReads,
  }
}
