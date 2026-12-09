// Change concluidas-recentes — preferência da coluna de concluídas por projeto
// (ordem e período), gravada no localStorage como as demais preferências do Board.
import { createContext, useCallback, useContext, useState } from 'react'
import { DEFAULT_DONE_COLUMN_VIEW, parseDoneColumnView, type DoneColumnView } from '../model/doneColumnView'

const storageKey = (projectId: string) => `board-done-view:${projectId}`

export function readDoneColumnView(projectId: string | undefined): DoneColumnView {
  if (!projectId) return DEFAULT_DONE_COLUMN_VIEW
  try {
    const raw = localStorage.getItem(storageKey(projectId))
    return raw ? parseDoneColumnView(JSON.parse(raw)) : DEFAULT_DONE_COLUMN_VIEW
  } catch {
    // JSON corrompido ou storage indisponível: usa o padrão sem erro visível.
    return DEFAULT_DONE_COLUMN_VIEW
  }
}

function writeDoneColumnView(projectId: string | undefined, view: DoneColumnView): void {
  if (!projectId) return
  try { localStorage.setItem(storageKey(projectId), JSON.stringify(view)) } catch {}
}

export function useDoneColumnView(projectId: string | undefined): [DoneColumnView, (view: DoneColumnView) => void] {
  const [state, setState] = useState(() => ({ projectId, view: readDoneColumnView(projectId) }))
  // Troca de projeto: reidrata no mesmo render, sem exibir a preferência do anterior.
  let current = state
  if (state.projectId !== projectId) {
    current = { projectId, view: readDoneColumnView(projectId) }
    setState(current)
  }
  const setView = useCallback((view: DoneColumnView) => {
    setState({ projectId, view })
    writeDoneColumnView(projectId, view)
  }, [projectId])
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
