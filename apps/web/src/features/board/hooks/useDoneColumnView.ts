// Change concluidas-recentes — preferência da coluna de concluídas (ordem e período)
// salva no perfil do usuário no servidor, por projeto, para seguir o usuário em
// qualquer navegador. O localStorage é só cache: hidrata a tela sem piscar enquanto a
// leitura do servidor chega, e o servidor prevalece quando responde.
import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { BoardPreferences } from '@azy-board/domain'
import { api } from '../../../lib/api'
import { queryKeys } from '../../../lib/queryKeys'
import { useAuth } from '../../../contexts/AuthContext'
import { DEFAULT_DONE_COLUMN_VIEW, parseDoneColumnView, type DoneColumnView } from '../model/doneColumnView'

const storageKey = (userId: string | undefined, projectId: string) => `board-done-view:${userId ?? 'anonymous'}:${projectId}`

export function readDoneColumnView(userId: string | undefined, projectId: string | undefined): DoneColumnView | null {
  if (!projectId) return null
  try {
    const raw = localStorage.getItem(storageKey(userId, projectId))
    return raw ? parseDoneColumnView(JSON.parse(raw)) : null
  } catch {
    // JSON corrompido ou storage indisponível: sem cache, usa o padrão.
    return null
  }
}

function writeDoneColumnView(userId: string | undefined, projectId: string | undefined, view: DoneColumnView): void {
  if (!projectId) return
  try { localStorage.setItem(storageKey(userId, projectId), JSON.stringify(view)) } catch {}
}

const sameView = (left: DoneColumnView, right: DoneColumnView) => left.order === right.order && left.period === right.period

function saveOnServer(projectId: string, view: DoneColumnView) {
  // Falha de rede não desfaz a escolha na tela; a próxima escolha grava de novo.
  return api.put<BoardPreferences>(`/projects/${projectId}/board-preferences`, { doneColumnView: view }).catch(() => undefined)
}

export function useDoneColumnView(projectId: string | undefined): [DoneColumnView, (view: DoneColumnView) => void] {
  const { user } = useAuth()
  const userId = user?.id
  const queryClient = useQueryClient()
  const key = queryKeys.boardPreferences(userId, projectId)
  const owner = `${userId ?? ''}:${projectId ?? ''}`
  const [state, setState] = useState(() => ({ owner, view: readDoneColumnView(userId, projectId) ?? DEFAULT_DONE_COLUMN_VIEW }))
  // Troca de projeto/usuário: reidrata do cache no mesmo render, sem exibir a anterior.
  let current = state
  if (state.owner !== owner) {
    current = { owner, view: readDoneColumnView(userId, projectId) ?? DEFAULT_DONE_COLUMN_VIEW }
    setState(current)
  }

  const query = useQuery({
    queryKey: key,
    enabled: Boolean(projectId && userId),
    queryFn: ({ signal }) => api.get<BoardPreferences>(`/projects/${projectId}/board-preferences`, { signal }),
    staleTime: 60_000,
  })
  const serverView = query.data?.doneColumnView ?? null
  const loaded = query.isSuccess

  useEffect(() => {
    if (!projectId || !loaded) return
    if (serverView) {
      const view = parseDoneColumnView(serverView)
      writeDoneColumnView(userId, projectId, view)
      setState(previous => previous.owner === owner && sameView(previous.view, view) ? previous : { owner, view })
      return
    }
    // Servidor sem preferência e navegador com uma escolha anterior (feita antes de a
    // preferência ir para o perfil): leva a escolha para o servidor.
    const cached = readDoneColumnView(userId, projectId)
    if (cached && !sameView(cached, DEFAULT_DONE_COLUMN_VIEW)) {
      queryClient.setQueryData(key, { doneColumnView: cached })
      void saveOnServer(projectId, cached)
    }
  }, [loaded, serverView?.order, serverView?.period, owner])

  const setView = useCallback((view: DoneColumnView) => {
    setState({ owner, view })
    writeDoneColumnView(userId, projectId, view)
    if (!projectId) return
    queryClient.setQueryData(queryKeys.boardPreferences(userId, projectId), { doneColumnView: view })
    void saveOnServer(projectId, view)
  }, [owner, userId, projectId, queryClient])

  return [current.view, setView]
}

export interface DoneColumnViewContextValue {
  view: DoneColumnView
  /** Ausente fora do Board (testes, telas sem preferência): a coluna não mostra os controles. */
  onChange?: (view: DoneColumnView) => void
}

export const DoneColumnViewContext = createContext<DoneColumnViewContextValue>({ view: DEFAULT_DONE_COLUMN_VIEW })

export function useDoneColumnViewContext(): DoneColumnViewContextValue {
  return useContext(DoneColumnViewContext)
}
