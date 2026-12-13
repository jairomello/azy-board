// P1 — visão lembrada (change ux-board-visao-lembrada). A spec
// board-view-state-per-project exige que o modo de visualização seja gravado e
// restaurado por projeto; até aqui o BoardScreen sempre abria em Board.
// Monta a tela real com as mesmas bordas substituídas do teste de ligações.
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import * as bunTest from 'bun:test'
import '../../test/setup'
import { act, configure, fireEvent, render, waitFor, within } from '@testing-library/react'
import { useState, type ReactNode } from 'react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from '../../i18n'
import type { Column, ItemData, Module } from './model/types'
import { VIEW_COMMAND_SCHEMA_VERSION, type AssistantViewCommand } from '@azy-board/assistant-contracts'
import { applyViewCommand } from '../../lib/assistantViewStore'

configure({ asyncUtilTimeout: 5000 })
// A tela inteira montada é pesada: com a máquina carregada um teste longo passa dos 5 s padrão.
const { setDefaultTimeout } = bunTest as unknown as { setDefaultTimeout: (ms: number) => void }
setDefaultTimeout(20000)

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module

const toasts: Array<[string, string | undefined]> = []
mockModule('../../components/Toast', () => ({
  ToastProvider: ({ children }: { children: ReactNode }) => children,
  useToast: () => ({ toast: (mensagem: string, tipo?: string) => { toasts.push([mensagem, tipo]) } }),
}))

mockModule('../../contexts/AuthContext', () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => children,
  useAuth: () => ({ user: { id: 'u1', name: 'Ana', email: 'ana@exemplo.test' }, loading: false }),
  useOptionalAuth: () => null,
}))

// Props publicadas pela tela para a casca (contexto do assistente).
interface PropsDaCasca { assistantBoardView?: string; assistantScreen?: string; assistantScreenSnapshot?: { view?: { mode?: string } } | null }
const propsDaCasca: PropsDaCasca[] = []
mockModule('../../components/AppShell', () => ({
  AppShell: (props: PropsDaCasca & { children: ReactNode; commandBar?: ReactNode }) => {
    propsDaCasca.push({ assistantBoardView: props.assistantBoardView, assistantScreen: props.assistantScreen, assistantScreenSnapshot: props.assistantScreenSnapshot })
    return (
      <div>
        <div data-testid="barra">{props.commandBar}</div>
        <div data-testid="casca">{props.children}</div>
      </div>
    )
  },
}))

// Dublê do ExportDialog: o lazy do BoardScreen importa este módulo; o dublê
// registra as props recebidas para verificar os filtros repassados.
const propsDoExport: Array<{ projectId: string; filters: Record<string, unknown> }> = []
mockModule('../../components/ExportDialog', () => ({
  ExportDialog: (props: { projectId: string; filters: Record<string, unknown>; onClose: () => void }) => {
    propsDoExport.push({ projectId: props.projectId, filters: props.filters })
    return <div role="dialog" aria-label="dublê do ExportDialog" data-testid="export-dialog" />
  },
}))

const COLUNAS: Column[] = [
  { id: 'todo', name: 'A Fazer', baseStatus: 'NOT_STARTED', position: 0 },
  { id: 'doing', name: 'Fazendo', baseStatus: 'IN_PROGRESS', position: 1 },
] as Column[]

const MODULOS: Module[] = [
  { id: 'mod-1', name: 'Módulo Um', position: 0 },
  { id: 'mod-2', name: 'Módulo Dois', position: 1 },
]

const MEMBROS = [
  { userId: 'u1', name: 'Ana', email: 'ana@exemplo.test', role: 'MEMBER', squadId: 'squad-a' },
  { userId: 'u2', name: 'Bruno', email: 'bruno@exemplo.test', role: 'MEMBER', squadId: 'squad-b' },
]

const SQUADS = [{ id: 'squad-a', name: 'Squad A' }, { id: 'squad-b', name: 'Squad B' }]

function caminho(...nos: Array<[string, string, string]>) {
  return JSON.stringify(nos.map(([id, type, title]) => ({ id, type, title })))
}

function base(overrides: Partial<ItemData>): ItemData {
  return {
    id: 'x', title: 'x', type: 'TASK', status: 'NOT_STARTED', priority: 'MEDIUM', columnId: 'todo',
    isLeaf: true, ancestryPath: '[]', position: 0, parentId: null, ...overrides,
  } as ItemData
}

// task-1 (Ana, squad A) tem uma dependência cadastrada: habilita o switch do caminho crítico.
const ITENS: ItemData[] = [
  base({ id: 'epic-1', title: 'Épico Um', type: 'EPIC', isLeaf: false, columnId: null, moduleId: 'mod-1' }),
  base({ id: 'story-1', title: 'História Um', type: 'STORY', isLeaf: false, columnId: 'todo', parentId: 'epic-1', ancestryPath: caminho(['epic-1', 'EPIC', 'Épico Um']) }),
  base({ id: 'task-1', title: 'Tarefa da Ana', parentId: 'story-1', assigneeId: 'u1', dependencyCount: 1, ancestryPath: caminho(['epic-1', 'EPIC', 'Épico Um'], ['story-1', 'STORY', 'História Um']) } as Partial<ItemData>),
  base({ id: 'epic-2', title: 'Épico Dois', type: 'EPIC', isLeaf: false, columnId: null, moduleId: 'mod-2' }),
  base({ id: 'story-2', title: 'História Dois', type: 'STORY', isLeaf: false, columnId: 'todo', parentId: 'epic-2', ancestryPath: caminho(['epic-2', 'EPIC', 'Épico Dois']) }),
  base({ id: 'task-2', title: 'Tarefa do Bruno', parentId: 'story-2', assigneeId: 'u2', ancestryPath: caminho(['epic-2', 'EPIC', 'Épico Dois'], ['story-2', 'STORY', 'História Dois']) }),
]

const estadoDoBoard = { invalidacoes: 0 }

mockModule('./hooks/useBoardData', () => ({
  useBoardData: () => {
    const [columns, setColumns] = useState<Column[]>(COLUNAS)
    const [allItems, setAllItems] = useState<ItemData[]>(ITENS)
    const [modules, setModules] = useState<Module[]>(MODULOS)
    const [projectTags, setProjectTags] = useState([])
    return {
      columns, setColumns,
      allItems, setAllItems,
      modules, setModules,
      sprints: [], setSprints: () => {},
      members: MEMBROS, setMembers: () => {},
      projectTags, setProjectTags,
      projectVersions: [], setProjectVersions: () => {},
      versionsLoaded: true,
      projectCostCenters: [], setProjectCostCenters: () => {},
      costCentersLoaded: true,
      projectSquads: SQUADS, setProjectSquads: () => {},
      projectName: 'Projeto Teste', setProjectName: () => {},
      boardMode: 'HIERARCHICAL', setBoardMode: () => {},
      simpleStoryId: null, setSimpleStoryId: () => {},
      hideModules: false,
      hideEpics: false,
      advancedChecklists: false, setAdvancedChecklists: () => {},
      projectIcon: null, projectColor: null,
      loading: false, setLoading: () => {},
      syncState: 'synced',
      invalidateBoard: () => { estadoDoBoard.invalidacoes += 1 },
      cancelBoardReads: () => {},
    }
  },
}))

const { default: BoardPage } = await import('./BoardScreen')
// O ItemModal é carregado sob demanda pelo BoardModals; pré-carregá-lo evita que
// o teste que abre o detalhe pague a importação (editor rico) no tempo limite.
await import('../../components/ItemModal')

const t = (key: string) => i18n.t(key, { ns: 'board' })

const fetchOriginal = globalThis.fetch
const requisicoes: Array<[string, string]> = []

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

function responder(url: string): Response {
  if (url.includes('/projects/p1/schedule/critical-path')) return json({ criticalPath: ['task-1'], dependencyCount: 0 })
  if (url.includes('/projects/p1/schedule/recalculate')) return json({ updatedCount: 2 })
  if (url.includes('/projects/p1/items/archived')) return json([])
  if (url.includes('/projects/p1/items/tree')) return json([])
  for (const item of ITENS) {
    if (url.endsWith(`/projects/p1/items/${item.id}`)) return json(item)
  }
  if (url.includes('/tenant/attachments/enabled')) return json({ enabled: false })
  if (url.includes('/checklists')) return json([])
  if (url.includes('/work-log') || url.includes('/audit') || url.includes('/children')) return json({ data: [], total: 0 })
  return json({})
}

function renderBoard(projeto = 'p1') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/projects/${projeto}/board`]}>
        <Routes>
          <Route path="/projects/:projectId/board" element={<BoardPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function cardPorId(id: string) {
  return document.querySelector(`.kanban-card[data-card-id="${id}"]`) as HTMLElement | null
}

async function boardMontado() {
  return waitFor(() => {
    const card = cardPorId('task-1')
    expect(card).not.toBeNull()
    return card!
  })
}

// Consultas restritas à barra: `ByRole` no board inteiro montado é lento.
const barra = () => within(screen().getByTestId('barra'))
const screen = () => within(document.body)
const botaoDaBarra = (nome: string) => barra().getByRole('button', { name: nome })
const consultaBotaoDaBarra = (nome: string) => barra().queryByRole('button', { name: nome })
const lerJson = (chave: string) => JSON.parse(localStorage.getItem(chave) ?? 'null') as unknown
const mutacoes = () => requisicoes.filter(([metodo]) => metodo !== 'GET')
const ultimo = <T,>(lista: T[]): T | undefined => lista[lista.length - 1]

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  toasts.length = 0
  requisicoes.length = 0
  propsDaCasca.length = 0
  propsDoExport.length = 0
  estadoDoBoard.invalidacoes = 0
  try { localStorage.clear() } catch { /* sem storage */ }
  try { sessionStorage.clear() } catch { /* sem storage */ }
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input)
    requisicoes.push([init?.method ?? 'GET', url])
    return responder(url)
  }) as typeof fetch
})

afterEach(() => { globalThis.fetch = fetchOriginal })

const pressionado = (rotulo: string) => botaoDaBarra(rotulo).getAttribute('aria-pressed')

describe('BoardScreen — visão lembrada por projeto (P1)', () => {
  test('escolher Árvore grava board-view:p1 e, ao abrir de novo, o board volta na Árvore', async () => {
    const primeira = renderBoard()
    await boardMontado()
    fireEvent.click(botaoDaBarra(t('viewTree')))
    await waitFor(() => expect(pressionado(t('viewTree'))).toBe('true'))
    expect(localStorage.getItem('board-view:p1')).toBe('tree')
    primeira.unmount()

    renderBoard()
    await waitFor(() => expect(pressionado(t('viewTree'))).toBe('true'))
    expect(pressionado(t('viewBoard'))).toBe('false')
    expect(cardPorId('task-1')).toBeNull()
  })

  test('Unificado também é lembrado', async () => {
    const primeira = renderBoard()
    await boardMontado()
    fireEvent.click(botaoDaBarra(t('viewUnified')))
    await waitFor(() => expect(document.querySelector('[data-board-layout="unified"]')).not.toBeNull())
    expect(localStorage.getItem('board-view:p1')).toBe('unified')
    primeira.unmount()

    renderBoard()
    await waitFor(() => expect(document.querySelector('[data-board-layout="unified"]')).not.toBeNull())
    expect(pressionado(t('viewUnified'))).toBe('true')
  })

  test('voltar para Board também é gravado', async () => {
    localStorage.setItem('board-view:p1', 'unified')
    const primeira = renderBoard()
    await waitFor(() => expect(pressionado(t('viewUnified'))).toBe('true'))
    fireEvent.click(botaoDaBarra(t('viewBoard')))
    await boardMontado()
    expect(localStorage.getItem('board-view:p1')).toBe('kanban')
    primeira.unmount()
    renderBoard()
    await boardMontado()
    expect(pressionado(t('viewBoard'))).toBe('true')
  })

  test('sem nada gravado, o board abre em Board, como antes', async () => {
    renderBoard()
    await boardMontado()
    expect(pressionado(t('viewBoard'))).toBe('true')
  })

  test('valor inválido gravado é ignorado e o board abre em Board', async () => {
    localStorage.setItem('board-view:p1', 'galeria')
    renderBoard()
    await boardMontado()
    expect(pressionado(t('viewBoard'))).toBe('true')
  })

  test('cada projeto lembra a própria visão', async () => {
    localStorage.setItem('board-view:p1', 'tree')
    renderBoard('p2')
    await boardMontado()
    expect(pressionado(t('viewBoard'))).toBe('true')
  })

  test('localStorage indisponível: abre em Board e trocar de visão continua funcionando', async () => {
    const real = window.localStorage
    const bloqueado = (chave: string) => chave.startsWith('board-view:')
    const falso = {
      get length() { return real.length },
      key: (i: number) => real.key(i),
      clear: () => real.clear(),
      removeItem: (chave: string) => real.removeItem(chave),
      getItem: (chave: string) => {
        if (bloqueado(chave)) throw new DOMException('bloqueado', 'SecurityError')
        return real.getItem(chave)
      },
      setItem: (chave: string, valor: string) => {
        if (bloqueado(chave)) throw new DOMException('bloqueado', 'SecurityError')
        real.setItem(chave, valor)
      },
    }
    Object.defineProperty(window, 'localStorage', { value: falso, configurable: true })
    Object.defineProperty(globalThis, 'localStorage', { value: falso, configurable: true })
    try {
      // prova de que o dublê está valendo
      expect(() => localStorage.getItem('board-view:p1')).toThrow()
      renderBoard()
      await boardMontado()
      expect(pressionado(t('viewBoard'))).toBe('true')
      fireEvent.click(botaoDaBarra(t('viewUnified')))
      await waitFor(() => expect(document.querySelector('[data-board-layout="unified"]')).not.toBeNull())
    } finally {
      Object.defineProperty(window, 'localStorage', { value: real, configurable: true })
      Object.defineProperty(globalThis, 'localStorage', { value: real, configurable: true })
    }
  })

  test('trocar de projeto sem desmontar a tela relê a visão do novo projeto', async () => {
    localStorage.setItem('board-view:p1', 'tree')
    localStorage.setItem('board-view:p2', 'unified')
    let irPara: (rota: string) => void = () => {}
    function Navegador() {
      const navigate = useNavigate()
      irPara = navigate
      return null
    }
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/projects/p1/board']}>
          <Navegador />
          <Routes>
            <Route path="/projects/:projectId/board" element={<BoardPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    await waitFor(() => expect(pressionado(t('viewTree'))).toBe('true'))
    act(() => { irPara('/projects/p2/board') })
    await waitFor(() => expect(pressionado(t('viewUnified'))).toBe('true'))
    act(() => { irPara('/projects/p3/board') })
    await waitFor(() => expect(pressionado(t('viewBoard'))).toBe('true'))
  })
})

function comando(parcial: Partial<AssistantViewCommand> & Pick<AssistantViewCommand, 'type'>): AssistantViewCommand {
  return { schemaVersion: VIEW_COMMAND_SCHEMA_VERSION, commandId: crypto.randomUUID(), ...parcial } as AssistantViewCommand
}

describe('BoardScreen — visão lembrada sem flash e com o Azy Agent (P1)', () => {
  test('na montagem, a primeira renderização já usa a visão gravada', async () => {
    localStorage.setItem('board-view:p1', 'tree')
    renderBoard()
    await waitFor(() => expect(pressionado(t('viewTree'))).toBe('true'))
    expect(propsDaCasca[0]?.assistantScreen).toBe('project-board-tree')
    expect(propsDaCasca.some(props => props.assistantScreen === 'project-board-kanban')).toBe(false)
  })

  test('na troca de projeto, a visão do projeto anterior não chega a ser montada no novo', async () => {
    localStorage.setItem('board-view:p1', 'tree')
    localStorage.setItem('board-view:p2', 'unified')
    let irPara: (rota: string) => void = () => {}
    function Navegador() {
      irPara = useNavigate()
      return null
    }
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/projects/p1/board']}>
          <Navegador />
          <Routes>
            <Route path="/projects/:projectId/board" element={<BoardPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    await waitFor(() => expect(pressionado(t('viewTree'))).toBe('true'))
    const antes = propsDaCasca.length
    requisicoes.length = 0
    act(() => { irPara('/projects/p2/board') })
    await waitFor(() => expect(document.querySelector('[data-board-layout="unified"]')).not.toBeNull())
    const depois = propsDaCasca.slice(antes).map(props => props.assistantScreen)
    expect(depois).not.toContain('project-board-tree')
    expect(requisicoes.some(([, url]) => url.includes('/projects/p2/items/tree'))).toBe(false)
  })

  test('comando do Azy Agent troca a visão sem gravar; a escolha seguinte do usuário grava mesmo com a sessão ativa', async () => {
    localStorage.setItem('board-view:p1', 'unified')
    renderBoard()
    await waitFor(() => expect(pressionado(t('viewUnified'))).toBe('true'))
    act(() => { applyViewCommand('p1', comando({ type: 'set_view', view: { mode: 'tree', activeModuleId: null } })) })
    await waitFor(() => expect(pressionado(t('viewTree'))).toBe('true'))
    expect(localStorage.getItem('board-view:p1')).toBe('unified')
    expect(sessionStorage.getItem('azy-board:view-session:p1')).not.toBeNull()

    fireEvent.click(botaoDaBarra(t('viewBoard')))
    await boardMontado()
    expect(localStorage.getItem('board-view:p1')).toBe('kanban')
  })

  test('faixa de lacunas: "Ver na árvore" e "Voltar à visão anterior" navegam só na aba e não mudam a preferência', async () => {
    renderBoard()
    await boardMontado()
    act(() => {
      applyViewCommand('p1', comando({ type: 'open_planning_result', planningResult: {
        resultId: 'r1', itemIds: ['task-1'], ancestorIds: ['epic-1', 'story-1'], hiddenCount: 0,
        totalDistinct: 1, capturedAt: '2026-11-24T12:00:00.000Z', labelKey: 'planning-gap:points', group: 'points',
      } }))
    })
    const botaoComTexto = (texto: string) => [...document.querySelectorAll('button')].find(b => b.textContent === texto) as HTMLButtonElement | undefined
    const verNaArvore = await waitFor(() => {
      const alvo = botaoComTexto(t('planningGapViewTree'))
      expect(alvo).not.toBeUndefined()
      return alvo as HTMLButtonElement
    })
    fireEvent.click(verNaArvore)
    await waitFor(() => expect(pressionado(t('viewTree'))).toBe('true'))
    expect(localStorage.getItem('board-view:p1')).toBeNull()

    const voltar = await waitFor(() => {
      const alvo = botaoComTexto(t('planningGapRestore'))
      expect(alvo).not.toBeUndefined()
      return alvo as HTMLButtonElement
    })
    fireEvent.click(voltar)
    await waitFor(() => expect(pressionado(t('viewBoard'))).toBe('true'))
    expect(localStorage.getItem('board-view:p1')).toBeNull()
  })
})
