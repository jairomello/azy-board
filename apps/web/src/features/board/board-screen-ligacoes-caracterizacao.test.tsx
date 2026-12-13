// Testes de caracterização das LIGAÇÕES do BoardScreen montado (rede de
// segurança antes do redesenho da barra). Os testes da BoardCommandBar isolada
// usam callbacks falsos; aqui a barra é a real, recebida pela tela real, e cada
// teste verifica o efeito na tela quando o usuário aciona a barra:
// - A4-01/A4-03: Board ↔ Unificado ↔ Árvore trocam o canvas; na Árvore some o menu Criar;
// - A4-05: no Unificado o contexto publicado ao assistente usa a visão `kanban`;
// - A5-13: densidade compacta aplica `density-compact`, esconde os chips e grava `board-density`
//   (P5: a densidade é escolhida no menu Exibir, não mais por um botão da barra);
// - A5-04/A5-14: Exportar abre o ExportDialog (lazy) e Arquivados abre o modal;
// - A3-24: o ExportDialog recebe os filtros atuais (com status, sem preferências de exibição),
//   cada valor na chave do filtro de origem;
// - A5-02: Recalcular datas faz POST no endpoint de cronograma e invalida o board;
// - A5-03: caminho crítico com 0 dependências avisa e não destaca; sem card com
//   dependência o switch fica desabilitado; com dependências destaca em âmbar;
// - A5-08: Recolher tudo grava os ids de módulos, épicos (+ 'orphan') e histórias;
// - A3-13: o squad da barra mostra só os cards de responsáveis membros dele
//   (card sem responsável some);
// - A1-05: limiar de 5 px do PointerSensor na alça (4 px não, 6 px sim); o corpo
//   do card não arrasta.
//
// Para montar a tela sem servidor, os módulos de borda são substituídos:
// sessão (AuthContext), casca (AppShell — que aqui renderiza a barra de comando
// e registra as props do assistente), toast, o cache remoto do board
// (useBoardData) e o ExportDialog (dublê que registra as props). O restante —
// barra, lanes, colunas, cards, DndContext, sensores e modais — é o real.
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import * as bunTest from 'bun:test'
import '../../test/setup'
import { act, configure, fireEvent, render, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type ReactNode } from 'react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from '../../i18n'
import type { Column, ItemData, Module } from './model/types'

configure({ asyncUtilTimeout: 5000 })
// A tela inteira montada é pesada: com a máquina carregada um teste longo passa dos 5 s padrão.
const { setDefaultTimeout } = bunTest as unknown as { setDefaultTimeout: (ms: number) => void }
setDefaultTimeout(20000)

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module

const toasts: Array<[string, string | undefined]> = []
// P6 — a ação do toast (ex.: "Desfazer") fica registrada à parte, na mesma ordem.
const acoesDosToasts: Array<{ label: string; onClick: () => void } | undefined> = []
// Refutação do P6 (D2): o toast devolve o id (posição na lista) e os toasts
// descartados pela tela ficam registrados.
const toastsDescartados: number[] = []
const toastFalso = (mensagem: string, tipo?: string, opcoes?: { action?: { label: string; onClick: () => void } }) => {
  toasts.push([mensagem, tipo])
  acoesDosToasts.push(opcoes?.action)
  return toasts.length - 1
}
const descartarToast = (id: number) => { toastsDescartados.push(id) }
mockModule('../../components/Toast', () => ({
  ToastProvider: ({ children }: { children: ReactNode }) => children,
  useToast: () => ({ toast: toastFalso, dismiss: descartarToast }),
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
  AppShell: (props: PropsDaCasca & { children: ReactNode; commandBar?: ReactNode; headerSearch?: ReactNode }) => {
    propsDaCasca.push({ assistantBoardView: props.assistantBoardView, assistantScreen: props.assistantScreen, assistantScreenSnapshot: props.assistantScreenSnapshot })
    return (
      <div>
        {/* P6 — a busca do cabeçalho recorta a mesma população usada na contagem dos filtros. */}
        <div data-testid="busca-do-cabecalho">{props.headerSearch}</div>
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

// task-3 não tem responsável: só entra no cenário do squad.
const TAREFA_SEM_RESPONSAVEL = base({ id: 'task-3', title: 'Tarefa sem responsável', parentId: 'story-1', ancestryPath: caminho(['epic-1', 'EPIC', 'Épico Um'], ['story-1', 'STORY', 'História Um']) })

const estadoDoBoard = { invalidacoes: 0 }

// Dados do board por teste (o padrão é restaurado no beforeEach).
interface Cenario {
  itens: ItemData[]
  sprints: Array<{ id: string; name: string; status: 'PROPOSED' | 'OPEN' | 'CLOSED' }>
  versoes: Array<{ id: string; name: string; status: 'PLANNED' | 'IN_DEV' | 'RELEASED' | 'CANCELLED' }>
  caminhoCritico: { criticalPath: string[]; dependencyCount: number }
  /** Colunas do board; sem valor, as duas colunas padrão (sem coluna de concluídas). */
  colunas?: Column[]
}
const cenarioPadrao = (): Cenario => ({ itens: ITENS, sprints: [], versoes: [], caminhoCritico: { criticalPath: ['task-1'], dependencyCount: 0 } })
let cenario = cenarioPadrao()

mockModule('./hooks/useBoardData', () => ({
  useBoardData: () => {
    const [columns, setColumns] = useState<Column[]>(cenario.colunas ?? COLUNAS)
    const [allItems, setAllItems] = useState<ItemData[]>(cenario.itens)
    const [modules, setModules] = useState<Module[]>(MODULOS)
    const [projectTags, setProjectTags] = useState([])
    return {
      columns, setColumns,
      allItems, setAllItems,
      modules, setModules,
      sprints: cenario.sprints, setSprints: () => {},
      members: MEMBROS, setMembers: () => {},
      projectTags, setProjectTags,
      projectVersions: cenario.versoes, setProjectVersions: () => {},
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
  if (url.includes('/projects/p1/schedule/critical-path')) return json(cenario.caminhoCritico)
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

// Refutação do P6 (D2): navegação entre projetos sem desmontar a tela.
let navegar: ((destino: string) => void) | null = null
function CapturarNavegacao() {
  const navigate = useNavigate()
  navegar = navigate
  return null
}

function renderBoard() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/projects/p1/board']}>
        <CapturarNavegacao />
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
// P5: o menu "Opções" virou "Exibir".
const abrirExibir = () => fireEvent.click(botaoDaBarra(t('displayMenu')))
// P5 — o menu Exibir é desenhado num portal no <body>, fora da barra.
const menuExibir = () => within(screen().getByTestId('board-display-menu'))
const opcaoDeDensidade = (nome: string) =>
  within(menuExibir().getByRole('group', { name: t('density') })).getByRole('button', { name: nome })
const lerJson = (chave: string) => JSON.parse(localStorage.getItem(chave) ?? 'null') as unknown
const mutacoes = () => requisicoes.filter(([metodo]) => metodo !== 'GET')
const ultimo = <T,>(lista: T[]): T | undefined => lista[lista.length - 1]

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  toasts.length = 0
  acoesDosToasts.length = 0
  toastsDescartados.length = 0
  navegar = null
  requisicoes.length = 0
  propsDaCasca.length = 0
  propsDoExport.length = 0
  estadoDoBoard.invalidacoes = 0
  cenario = cenarioPadrao()
  try { localStorage.clear() } catch { /* sem storage */ }
  try { sessionStorage.clear() } catch { /* sem storage */ }
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input)
    requisicoes.push([init?.method ?? 'GET', url])
    return responder(url)
  }) as typeof fetch
})

afterEach(() => { globalThis.fetch = fetchOriginal })

describe('BoardScreen — troca de visão pela barra (A4-01, A4-03, A4-05)', () => {
  test('Unificado mostra o board unificado; Árvore troca o canvas pela TreeViewPage e some o menu Criar', async () => {
    renderBoard()
    await boardMontado()
    expect(document.querySelector('[data-board-layout="unified"]')).toBeNull()
    expect(botaoDaBarra(t('viewBoard'))).toHaveAttribute('aria-pressed', 'true')
    expect(botaoDaBarra(t('create'))).toBeInTheDocument()

    fireEvent.click(botaoDaBarra(t('viewUnified')))
    await waitFor(() => expect(document.querySelector('[data-board-layout="unified"]')).not.toBeNull())
    expect(botaoDaBarra(t('viewUnified'))).toHaveAttribute('aria-pressed', 'true')
    // O unificado não tem lanes de épico/história: os cards estão na faixa única.
    expect(document.querySelector('[data-board-layout="unified"] .kanban-card[data-card-id="task-1"]')).not.toBeNull()
    expect(botaoDaBarra(t('create'))).toBeInTheDocument()
    expect(requisicoes.some(([, url]) => url.includes('/projects/p1/items/tree'))).toBe(false)

    fireEvent.click(botaoDaBarra(t('viewTree')))
    // A TreeViewPage é montada no lugar do canvas e busca a árvore do projeto.
    await waitFor(() => expect(requisicoes.some(([metodo, url]) => metodo === 'GET' && url.includes('/projects/p1/items/tree'))).toBe(true))
    expect(document.querySelector('[data-board-layout="unified"]')).toBeNull()
    expect(cardPorId('task-1')).toBeNull()
    expect(botaoDaBarra(t('viewTree'))).toHaveAttribute('aria-pressed', 'true')
    expect(consultaBotaoDaBarra(t('create'))).toBeNull()

    fireEvent.click(botaoDaBarra(t('viewBoard')))
    await boardMontado()
    expect(botaoDaBarra(t('create'))).toBeInTheDocument()
  })

  test('A4-05: no Unificado o contexto publicado ao assistente usa a visão kanban; na Árvore, tree', async () => {
    renderBoard()
    await boardMontado()
    expect(ultimo(propsDaCasca)?.assistantBoardView).toBe('kanban')

    fireEvent.click(botaoDaBarra(t('viewUnified')))
    await waitFor(() => expect(document.querySelector('[data-board-layout="unified"]')).not.toBeNull())
    const noUnificado = ultimo(propsDaCasca)!
    expect(noUnificado.assistantBoardView).toBe('kanban')
    expect(noUnificado.assistantScreen).toBe('project-board-kanban')
    expect(noUnificado.assistantScreenSnapshot?.view?.mode).toBe('kanban')

    fireEvent.click(botaoDaBarra(t('viewTree')))
    await waitFor(() => expect(ultimo(propsDaCasca)?.assistantBoardView).toBe('tree'))
    expect(ultimo(propsDaCasca)?.assistantScreen).toBe('project-board-tree')
  })
})

describe('BoardScreen — densidade pelo Exibir (A5-13)', () => {
  // P5: mudou de propósito — o botão de densidade saiu da barra; a densidade é o
  // controle segmentado Confortável/Compacta dentro do Exibir. O efeito na tela é o mesmo.
  test('alternar para compacta aplica density-compact, esconde os chips ativos e grava board-density', async () => {
    // Prioridade MEDIUM mantém os cards visíveis e gera um chip de filtro ativo.
    localStorage.setItem('board-filters:p1', JSON.stringify({ priority: 'MEDIUM' }))
    renderBoard()
    await boardMontado()
    const canvas = document.querySelector('.board-canvas') as HTMLElement
    expect(canvas.classList.contains('density-compact')).toBe(false)
    expect(document.querySelector('.board-filter-chips')).not.toBeNull()
    expect(consultaBotaoDaBarra(t('toggleDensity'))).toBeNull()

    abrirExibir()
    expect(opcaoDeDensidade(t('comfortable'))).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(opcaoDeDensidade(t('compact')))

    await waitFor(() => expect((document.querySelector('.board-canvas') as HTMLElement).classList.contains('density-compact')).toBe(true))
    expect(document.querySelector('.board-filter-chips')).toBeNull()
    expect(localStorage.getItem('board-density')).toBe('compact')
    expect(opcaoDeDensidade(t('compact'))).toHaveAttribute('aria-pressed', 'true')
    expect(opcaoDeDensidade(t('comfortable'))).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(opcaoDeDensidade(t('comfortable')))
    await waitFor(() => expect(document.querySelector('.board-filter-chips')).not.toBeNull())
    expect((document.querySelector('.board-canvas') as HTMLElement).classList.contains('density-compact')).toBe(false)
    expect(localStorage.getItem('board-density')).toBe('comfortable')
  })
})

// P5/Q-5 — chips só de filtro: na tela montada, o badge do botão Filtros, o
// "Limpar", a linha de chips (confortável) e o resumo compacto (compacta)
// contam a mesma coisa; preferências de exibição não entram em nenhum deles.
describe('BoardScreen — badge, Limpar, chips e resumo compacto contam o mesmo (P5/Q-5)', () => {
  const TODAS_AS_PREFERENCIAS = { hideEmptyEpics: true, hideEmptyStories: true, showSubtasks: true, storyDisplay: 'cards', moduleViewMode: 'tabs' }
  // O botão Filtros é o único da barra cujo texto começa por "Filtros"; o resumo compacto só mostra o número.
  const botaoFiltros = () => {
    const achados = barra().getAllByRole('button').filter(b => b.textContent?.startsWith(t('filtersMenu')))
    expect(achados).toHaveLength(1)
    return achados[0]!
  }
  const badge = () => botaoFiltros().textContent!.slice(t('filtersMenu').length)
  const resumoCompacto = () => barra().queryByRole('button', { name: /^Filtros \(\d+\)$/ })
  const irParaCompacta = async () => {
    abrirExibir()
    fireEvent.click(opcaoDeDensidade(t('compact')))
    await waitFor(() => expect((document.querySelector('.board-canvas') as HTMLElement).classList.contains('density-compact')).toBe(true))
  }

  test('só vazios, subtasks, histórias como cards e módulos em abas: sem badge, sem Limpar, sem chips e sem resumo compacto', async () => {
    localStorage.setItem('board-filters:p1', JSON.stringify(TODAS_AS_PREFERENCIAS))
    renderBoard()
    await boardMontado()

    expect(badge()).toBe('')
    expect(consultaBotaoDaBarra(t('clearAllFilters'))).toBeNull()
    expect(document.querySelector('.board-filter-chips')).toBeNull()
    expect(resumoCompacto()).toBeNull()

    await irParaCompacta()
    // Sanidade: as preferências persistidas chegaram à tela (o Exibir segue aberto).
    expect(menuExibir().getByRole('switch', { name: t('showSubtasks') })).toHaveAttribute('aria-checked', 'true')
    expect(menuExibir().getByRole('switch', { name: t('hideEmptyEpics') })).toHaveAttribute('aria-checked', 'true')
    expect(within(menuExibir().getByRole('group', { name: t('moduleModeLabel') })).getByRole('button', { name: t('displayModulesTabs') })).toHaveAttribute('aria-pressed', 'true')
    expect(within(menuExibir().getByRole('group', { name: t('displayStories') })).getByRole('button', { name: t('displayStoriesCards') })).toHaveAttribute('aria-pressed', 'true')
    expect(badge()).toBe('')
    expect(consultaBotaoDaBarra(t('clearAllFilters'))).toBeNull()
    expect(resumoCompacto()).toBeNull()
    expect(document.querySelector('.board-filter-chips')).toBeNull()
  })

  test('1 filtro de status com as mesmas preferências: badge = resumo compacto = 1 chip', async () => {
    // NOT_STARTED mantém os cards visíveis.
    localStorage.setItem('board-filters:p1', JSON.stringify({ ...TODAS_AS_PREFERENCIAS, status: 'NOT_STARTED' }))
    renderBoard()
    await boardMontado()

    expect(badge()).toBe('1')
    expect(botaoDaBarra(t('clearAllFilters')).textContent).toContain('1')
    const linha = document.querySelector('.board-filter-chips') as HTMLElement
    expect(linha).not.toBeNull()
    const chips = within(linha).getAllByRole('listitem')
    expect(chips).toHaveLength(1)
    expect(chips[0]!.textContent).toContain(t('statusNotStarted'))
    expect(resumoCompacto()).toBeNull()

    await irParaCompacta()
    expect(badge()).toBe('1')
    const resumo = resumoCompacto()!
    expect(resumo).toHaveAccessibleName(i18n.t('filtersSummary', { ns: 'board', count: 1 }))
    expect(resumo.textContent).toBe('1')
    fireEvent.click(resumo)
    // Refutação do P6: a caixa do resumo é desenhada no <body> (portal, posição fixa), fora da barra.
    const doResumo = within(screen().getByTestId('compact-filter-summary-panel')).getByRole('list', { name: t('activeFilters') })
    expect(within(doResumo).getAllByRole('listitem')).toHaveLength(1)
  })
})

// P6 — chips por campo com Desfazer, popover aberto pelo chip e contagem por
// valor calculada com a mesma população do board (busca do cabeçalho inclusa).
describe('BoardScreen — filtros em dois níveis e chips por campo (P6)', () => {
  const linhaDeChips = () => document.querySelector('.board-filter-chips') as HTMLElement | null
  const chips = () => within(linhaDeChips()!)
  const noPopover = () => within(screen().getByTestId('board-filter-popover'))
  const consultaPopover = () => document.querySelector('[data-testid="board-filter-popover"]')
  const linha = (rotulo: string) => noPopover().getByRole('option', { name: (nome: string) => nome === rotulo || nome.startsWith(`${rotulo}, `) })
  const contagem = (count: number) => i18n.t('filterCardCount', { ns: 'board', count })
  const gravados = () => lerJson('board-filters:p1') as Record<string, unknown>
  const botaoFiltros = () => barra().getAllByRole('button').find(botao => botao.textContent?.startsWith(t('filtersMenu')))!
  // Clique de verdade: mousedown (que fecha popovers "por fora") seguido do click.
  const clicar = (elemento: HTMLElement) => { fireEvent.mouseDown(elemento); fireEvent.click(elemento) }

  test('o × do chip remove o campo inteiro; o toast oferece Desfazer, que devolve só aquele campo', async () => {
    localStorage.setItem('board-filters:p1', JSON.stringify({ status: 'NOT_STARTED,IN_PROGRESS', priority: 'MEDIUM' }))
    renderBoard()
    await boardMontado()
    expect(chips().getAllByRole('listitem')).toHaveLength(2)

    clicar(chips().getByRole('button', { name: `${t('removeFilter')}: ${t('filterStatus')} ${t('statusNotStarted')}, ${t('statusInProgress')}` }))
    await waitFor(() => expect(gravados().status).toBe(''))
    expect(gravados().priority).toBe('MEDIUM')
    expect(chips().getAllByRole('listitem')).toHaveLength(1)
    expect(ultimo(toasts)).toEqual([i18n.t('filterRemovedToast', { ns: 'board', field: t('filterStatus') }), 'success'])
    const desfazerStatus = ultimo(acoesDosToasts)!
    expect(desfazerStatus.label).toBe(t('undo'))

    // Remove também a prioridade; desfazer o status não traz a prioridade de volta.
    clicar(chips().getByRole('button', { name: `${t('removeFilter')}: ${t('filterPriority')} ${t('priorityMedium')}` }))
    await waitFor(() => expect(gravados().priority).toBe(''))
    expect(linhaDeChips()).toBeNull()

    act(() => desfazerStatus.onClick())
    await waitFor(() => expect(gravados().status).toBe('NOT_STARTED,IN_PROGRESS'))
    expect(gravados().priority).toBe('')
    expect(chips().getAllByRole('listitem')).toHaveLength(1)
  })

  test('"Limpar tudo" da linha de chips limpa os filtros, preserva o Exibir e oferece Desfazer', async () => {
    localStorage.setItem('board-filters:p1', JSON.stringify({ status: 'NOT_STARTED', assigneeId: 'u1', showSubtasks: true }))
    renderBoard()
    await boardMontado()
    clicar(chips().getByRole('button', { name: t('filterClearAll') }))
    await waitFor(() => expect(linhaDeChips()).toBeNull())
    expect(gravados()).toMatchObject({ status: '', assigneeId: '', showSubtasks: true })
    expect(ultimo(toasts)).toEqual([t('filtersClearedToast'), 'success'])
    act(() => ultimo(acoesDosToasts)!.onClick())
    await waitFor(() => expect(gravados()).toMatchObject({ status: 'NOT_STARTED', assigneeId: 'u1', showSubtasks: true }))
  })

  test('clicar no chip abre o popover no nível 2 do campo; clicar de novo fecha; "+ Filtro" abre o nível 1', async () => {
    localStorage.setItem('board-filters:p1', JSON.stringify({ status: 'NOT_STARTED', priority: 'MEDIUM' }))
    renderBoard()
    await boardMontado()

    const chipStatus = () => chips().getByRole('button', { name: `${t('filterEdit')}: ${t('filterStatus')} ${t('statusNotStarted')}` })
    clicar(chipStatus())
    expect(screen().getByRole('dialog', { name: i18n.t('filterFieldDialog', { ns: 'board', field: t('filterStatus') }) })).toBeInTheDocument()
    expect(linha(t('statusNotStarted'))).toHaveAttribute('aria-selected', 'true')
    expect(botaoFiltros()).toHaveAttribute('aria-expanded', 'true')
    expect(chipStatus()).toHaveAttribute('aria-expanded', 'true')

    // Outro chip troca o campo sem fechar.
    clicar(chips().getByRole('button', { name: `${t('filterEdit')}: ${t('filterPriority')} ${t('priorityMedium')}` }))
    expect(screen().getByRole('dialog', { name: i18n.t('filterFieldDialog', { ns: 'board', field: t('filterPriority') }) })).toBeInTheDocument()
    clicar(chips().getByRole('button', { name: `${t('filterEdit')}: ${t('filterPriority')} ${t('priorityMedium')}` }))
    expect(consultaPopover()).toBeNull()

    clicar(chips().getByRole('button', { name: t('filterAdd') }))
    expect(noPopover().getByRole('searchbox')).toHaveFocus()
    expect(noPopover().queryByRole('button', { name: t('filterBack') })).toBeNull()
  })

  test('a contagem de cada valor usa a população do board: demais filtros, usuário logado e busca do cabeçalho', async () => {
    renderBoard()
    await boardMontado()

    fireEvent.click(botaoFiltros())
    // Ana (u1, usuária logada) tem 1 card; Bruno 1; ninguém sem responsável.
    expect(linha(t('filterQuickMine'))).toHaveAccessibleName(`${t('filterQuickMine')}, ${contagem(1)}`)
    fireEvent.click(linha(t('filterAssignee')))
    expect(linha('Ana')).toHaveAccessibleName(`Ana, ${contagem(1)}`)
    expect(linha('Bruno')).toHaveAccessibleName(`Bruno, ${contagem(1)}`)
    expect(linha(t('unassigned'))).toHaveAccessibleName(`${t('unassigned')}, ${contagem(0)}`)
    expect(linha(t('unassigned'))).toHaveAttribute('data-zero', 'true')

    // Escolher a Ana recorta o board e o rápido "Atribuídos a mim" aparece marcado.
    fireEvent.click(linha('Ana'))
    await waitFor(() => expect(cardPorId('task-2')).toBeNull())
    expect(gravados().assigneeId).toBe('u1')
    fireEvent.keyDown(noPopover().getByRole('listbox'), { key: 'Escape' })
    expect(consultaPopover()).toBeNull()

    // Busca do cabeçalho por "Bruno": a contagem passa a considerar só o que a busca deixa.
    // O campo de busca é carregado sob demanda.
    const busca = await waitFor(() => within(screen().getByTestId('busca-do-cabecalho')).getByRole('combobox') as HTMLInputElement)
    await userEvent.setup().type(busca, 'Bruno')
    // Sanidade: com Ana no filtro e "Bruno" na busca, o board fica sem cards.
    await waitFor(() => expect(cardPorId('task-1')).toBeNull())
    fireEvent.click(botaoFiltros())
    // Responsável está em uso (Ana): a linha do campo é achada pela chave.
    fireEvent.click(noPopover().getAllByRole('option').find(option => option.getAttribute('data-field') === 'assigneeId')!)
    await waitFor(() => expect(linha('Bruno')).toHaveAccessibleName(`Bruno, ${contagem(1)}`))
    expect(linha('Ana')).toHaveAccessibleName(`Ana, ${contagem(0)}`)
  })

  // ── Refutação do P6 ────────────────────────────────────────────────────────
  // D2: o "Desfazer" vale só para o projeto de origem. Trocar de projeto descarta
  // o toast, e uma ação atrasada não grava nada no projeto novo nem no antigo.
  test('D2: Desfazer do × depois de trocar de projeto não grava o campo no projeto novo e o toast é descartado', async () => {
    localStorage.setItem('board-filters:p1', JSON.stringify({ priority: 'MEDIUM' }))
    renderBoard()
    await boardMontado()
    clicar(chips().getByRole('button', { name: `${t('removeFilter')}: ${t('filterPriority')} ${t('priorityMedium')}` }))
    await waitFor(() => expect(gravados().priority).toBe(''))
    const idDoToast = toasts.length - 1
    const desfazer = ultimo(acoesDosToasts)!

    act(() => navegar!('/projects/p2/board'))
    await waitFor(() => expect(toastsDescartados).toContain(idDoToast))
    act(() => desfazer.onClick())
    await act(() => new Promise(resolve => setTimeout(resolve, 50)))
    expect((lerJson('board-filters:p2') as Record<string, unknown> | null)?.priority ?? '').toBe('')
    expect(gravados().priority).toBe('')
    expect(linhaDeChips()).toBeNull()
  })

  test('D2: Desfazer do "Limpar tudo" depois de trocar de projeto não grava nada no projeto novo', async () => {
    localStorage.setItem('board-filters:p1', JSON.stringify({ status: 'NOT_STARTED', assigneeId: 'u1' }))
    localStorage.setItem('board-filters:p2', JSON.stringify({ priority: 'HIGH' }))
    renderBoard()
    await boardMontado()
    clicar(chips().getByRole('button', { name: t('filterClearAll') }))
    await waitFor(() => expect(gravados()).toMatchObject({ status: '', assigneeId: '' }))
    const idDoToast = toasts.length - 1
    const desfazer = ultimo(acoesDosToasts)!

    act(() => navegar!('/projects/p2/board'))
    await waitFor(() => expect(toastsDescartados).toContain(idDoToast))
    act(() => desfazer.onClick())
    await act(() => new Promise(resolve => setTimeout(resolve, 50)))
    expect(lerJson('board-filters:p2')).toMatchObject({ priority: 'HIGH', status: '', assigneeId: '' })
    expect(gravados()).toMatchObject({ status: '', assigneeId: '' })
  })

  test('D2: no próprio projeto o Desfazer continua valendo e o toast não é descartado', async () => {
    localStorage.setItem('board-filters:p1', JSON.stringify({ priority: 'MEDIUM' }))
    renderBoard()
    await boardMontado()
    clicar(chips().getByRole('button', { name: `${t('removeFilter')}: ${t('filterPriority')} ${t('priorityMedium')}` }))
    await waitFor(() => expect(gravados().priority).toBe(''))
    act(() => ultimo(acoesDosToasts)!.onClick())
    await waitFor(() => expect(gravados().priority).toBe('MEDIUM'))
    expect(toastsDescartados).toEqual([])
  })

  // M05: o Desfazer do "Limpar tudo" devolve só os campos de conteúdo; uma
  // preferência de Exibir mudada depois da limpeza fica como está.
  test('M05: Desfazer do "Limpar tudo" não desfaz uma mudança de Exibir feita depois', async () => {
    localStorage.setItem('board-filters:p1', JSON.stringify({ status: 'NOT_STARTED', showSubtasks: false }))
    renderBoard()
    await boardMontado()
    clicar(chips().getByRole('button', { name: t('filterClearAll') }))
    await waitFor(() => expect(gravados().status).toBe(''))
    const desfazer = ultimo(acoesDosToasts)!
    abrirExibir()
    fireEvent.click(menuExibir().getByRole('switch', { name: t('showSubtasks') }))
    await waitFor(() => expect(gravados().showSubtasks).toBe(true))
    act(() => desfazer.onClick())
    await waitFor(() => expect(gravados().status).toBe('NOT_STARTED'))
    expect(gravados().showSubtasks).toBe(true)
  })

  // M10: remover pelo × (pelo teclado: sem mousedown, que já fecharia "por fora")
  // o campo aberto no popover fecha o popover; remover outro campo não fecha.
  test('M10: o × do campo aberto no popover (pelo teclado) fecha o popover; o × de outro campo não', async () => {
    localStorage.setItem('board-filters:p1', JSON.stringify({ status: 'NOT_STARTED', priority: 'MEDIUM' }))
    renderBoard()
    await boardMontado()
    clicar(chips().getByRole('button', { name: `${t('filterEdit')}: ${t('filterStatus')} ${t('statusNotStarted')}` }))
    expect(consultaPopover()).not.toBeNull()
    // Enter/Espaço no botão: só o click, sem mousedown.
    fireEvent.click(chips().getByRole('button', { name: `${t('removeFilter')}: ${t('filterPriority')} ${t('priorityMedium')}` }))
    await waitFor(() => expect(gravados().priority).toBe(''))
    expect(screen().getByRole('dialog', { name: i18n.t('filterFieldDialog', { ns: 'board', field: t('filterStatus') }) })).toBeInTheDocument()
    fireEvent.click(chips().getByRole('button', { name: `${t('removeFilter')}: ${t('filterStatus')} ${t('statusNotStarted')}` }))
    await waitFor(() => expect(gravados().status).toBe(''))
    expect(consultaPopover()).toBeNull()
  })

  // M04: com um recorte fixado do Azy Agent (open_planning_result), a contagem
  // por valor usa a mesma população recortada que o board mostra.
  test('M04: com recorte fixado, a contagem de cada valor considera só os cards do recorte', async () => {
    // task-3 (sem responsável) é irmã da tarefa da Ana na mesma história, mas fica
    // fora do recorte: contar sobre todos os itens a traria de volta.
    cenario.itens = [...ITENS, TAREFA_SEM_RESPONSAVEL]
    sessionStorage.setItem('azy-board:view-session:p1', JSON.stringify({
      current: {
        filters: {}, mode: 'kanban', activeModuleId: null, openItemId: null,
        pinnedResult: { resultId: 'r1', itemIds: ['task-1'], ancestorIds: ['epic-1', 'story-1'], hiddenCount: 0, totalDistinct: 1, capturedAt: '2026-11-24', labelKey: 'planning-gap-query' },
      },
      history: [],
    }))
    renderBoard()
    await boardMontado()
    // Sanidade: o recorte deixa só a tarefa da Ana no board.
    expect(cardPorId('task-2')).toBeNull()
    expect(cardPorId('task-3')).toBeNull()
    for (const visao of [t('viewBoard'), t('viewUnified')]) {
      fireEvent.click(botaoDaBarra(visao))
      await waitFor(() => expect(cardPorId('task-1')).not.toBeNull())
      fireEvent.click(botaoFiltros())
      fireEvent.click(linha(t('filterAssignee')))
      expect(linha('Ana')).toHaveAccessibleName(`Ana, ${contagem(1)}`)
      expect(linha('Bruno')).toHaveAccessibleName(`Bruno, ${contagem(0)}`)
      expect(linha(t('unassigned'))).toHaveAccessibleName(`${t('unassigned')}, ${contagem(0)}`)
      fireEvent.keyDown(noPopover().getByRole('listbox'), { key: 'Escape' })
    }
  })

  // Refutação no navegador (P6): a contagem por valor é o que a TELA mostra.
  const cardsNaTela = () => new Set(Array.from(document.querySelectorAll('.kanban-card[data-card-id]')).map(card => card.getAttribute('data-card-id'))).size

  // Refutação do P6, rodada 3 (D2) — sair do board desmonta a tela: o Desfazer
  // pendente é descartado e um clique atrasado não grava nada.
  test('D2: sair do board (ex.: para o Dashboard) descarta o Desfazer; clicar depois não grava e voltar não traz o campo', async () => {
    localStorage.setItem('board-filters:p1', JSON.stringify({ priority: 'MEDIUM' }))
    renderBoard()
    await boardMontado()
    clicar(chips().getByRole('button', { name: `${t('removeFilter')}: ${t('filterPriority')} ${t('priorityMedium')}` }))
    await waitFor(() => expect(gravados().priority).toBe(''))
    const idDoToast = toasts.length - 1
    const desfazer = ultimo(acoesDosToasts)!

    act(() => navegar!('/projects/p1/dashboard'))
    await waitFor(() => expect(cardPorId('task-1')).toBeNull())
    expect(toastsDescartados).toContain(idDoToast)
    act(() => desfazer.onClick())
    await act(() => new Promise(resolve => setTimeout(resolve, 50)))
    expect(gravados().priority).toBe('')

    act(() => navegar!('/projects/p1/board'))
    await boardMontado()
    expect(gravados().priority).toBe('')
    expect(linhaDeChips()).toBeNull()
  })

  // Decisão Q-7 (2026-12-10): com período na coluna de concluídas, a contagem por
  // valor segue a tela e desconta as concluídas que o período esconde.
  test('Q-7: com período de 7 dias na coluna de concluídas, a contagem desconta as concluídas antigas (Board e Unificado)', async () => {
    const agora = new Date().toISOString()
    cenario.colunas = [...COLUNAS, { id: 'done', name: 'Concluído', baseStatus: 'DONE', position: 2 } as Column]
    const concluida = (id: string, completedAt: string) => base({
      id, title: id, status: 'DONE', columnId: 'done', priority: 'HIGH', parentId: 'story-1', completedAt, updatedAt: completedAt,
      ancestryPath: caminho(['epic-1', 'EPIC', 'Épico Um'], ['story-1', 'STORY', 'História Um']),
    } as Partial<ItemData>)
    cenario.itens = [...ITENS, concluida('done-antiga', '2020-01-15T12:00:00.000Z'), concluida('done-hoje', agora)]
    localStorage.setItem('board-done-view:u1:p1', JSON.stringify({ order: 'recent', period: '7d' }))
    renderBoard()
    await boardMontado()
    await waitFor(() => expect(cardPorId('done-hoje')).not.toBeNull())
    expect(cardPorId('done-antiga')).toBeNull()
    for (const visao of [t('viewBoard'), t('viewUnified')]) {
      fireEvent.click(botaoDaBarra(visao))
      await waitFor(() => expect(cardPorId('done-hoje')).not.toBeNull())
      fireEvent.click(botaoFiltros())
      fireEvent.click(linha(t('filterPriority')))
      expect(linha(t('priorityHigh'))).toHaveAccessibleName(`${t('priorityHigh')}, ${contagem(1)}`)
      fireEvent.keyDown(noPopover().getByRole('listbox'), { key: 'Escape' })
    }
    // Prova: escolher Alta deixa na tela exatamente o número mostrado.
    fireEvent.click(botaoFiltros())
    fireEvent.click(linha(t('filterPriority')))
    fireEvent.click(linha(t('priorityHigh')))
    await waitFor(() => expect(cardPorId('task-1')).toBeNull())
    expect(cardsNaTela()).toBe(1)
  })

  test('Exibir › Módulos em abas: a contagem considera só a aba de módulo ativa', async () => {
    localStorage.setItem('board-filters:p1', JSON.stringify({ moduleViewMode: 'tabs' }))
    renderBoard()
    await boardMontado()
    // Aba ativa: Módulo Um (task-1, da Ana); a tarefa do Bruno está na aba Módulo Dois.
    expect(cardPorId('task-2')).toBeNull()
    fireEvent.click(botaoFiltros())
    fireEvent.click(linha(t('filterAssignee')))
    expect(linha('Ana')).toHaveAccessibleName(`Ana, ${contagem(1)}`)
    expect(linha('Bruno')).toHaveAccessibleName(`Bruno, ${contagem(0)}`)
    // Outra aba: a contagem acompanha.
    fireEvent.keyDown(noPopover().getByRole('listbox'), { key: 'Escape' })
    fireEvent.click(screen().getByRole('tab', { name: 'Módulo Dois' }))
    await waitFor(() => expect(cardPorId('task-2')).not.toBeNull())
    fireEvent.click(botaoFiltros())
    fireEvent.click(linha(t('filterAssignee')))
    expect(linha('Ana')).toHaveAccessibleName(`Ana, ${contagem(0)}`)
    expect(linha('Bruno')).toHaveAccessibleName(`Bruno, ${contagem(1)}`)
  })

  test('Exibir › Histórias como cards: as histórias que aparecem como card entram na contagem', async () => {
    localStorage.setItem('board-filters:p1', JSON.stringify({ storyDisplay: 'cards' }))
    renderBoard()
    await boardMontado()
    // Duas tarefas (prioridade Média) + duas histórias com filhos, que aparecem como card.
    await waitFor(() => expect(cardsNaTela()).toBe(4))
    fireEvent.click(botaoFiltros())
    fireEvent.click(linha(t('filterPriority')))
    expect(linha(t('priorityMedium'))).toHaveAccessibleName(`${t('priorityMedium')}, ${contagem(4)}`)
    expect(linha(t('priorityLow'))).toHaveAccessibleName(`${t('priorityLow')}, ${contagem(2)}`)
    // Prova: escolher Baixa deixa na tela exatamente o número mostrado.
    fireEvent.click(linha(t('priorityLow')))
    await waitFor(() => expect(cardPorId('task-1')).toBeNull())
    expect(cardsNaTela()).toBe(2)
  })

  test('na Árvore o popover não mostra contagem por valor; no Board e no Unificado mostra', async () => {
    renderBoard()
    await boardMontado()
    fireEvent.click(botaoDaBarra(t('viewTree')))
    fireEvent.click(botaoFiltros())
    fireEvent.click(linha(t('filterAssignee')))
    expect(linha('Ana')).toHaveAccessibleName('Ana')
    expect(linha(t('unassigned'))).not.toHaveAttribute('data-zero')
    expect(noPopover().getAllByRole('option').every(option => !/\d/.test(option.textContent ?? ''))).toBe(true)
    fireEvent.keyDown(noPopover().getByRole('listbox'), { key: 'Escape' })

    fireEvent.click(botaoDaBarra(t('viewUnified')))
    fireEvent.click(botaoFiltros())
    fireEvent.click(linha(t('filterAssignee')))
    expect(linha('Ana')).toHaveAccessibleName(`Ana, ${contagem(1)}`)
  })
})

describe('BoardScreen — Exportar e Arquivados pela barra (A5-04, A5-14, A3-24)', () => {
  test('o ícone Exportar abre o ExportDialog (lazy) do projeto', async () => {
    renderBoard()
    await boardMontado()
    expect(document.querySelector('[data-testid="export-dialog"]')).toBeNull()

    fireEvent.click(botaoDaBarra(t('exportData')))

    await waitFor(() => expect(document.querySelector('[data-testid="export-dialog"]')).not.toBeNull())
    expect(ultimo(propsDoExport)?.projectId).toBe('p1')
  })

  test('A3-24: o ExportDialog recebe os filtros atuais, com status, sem updatedWithin nem hideEmpty*', async () => {
    localStorage.setItem('board-filters:p1', JSON.stringify({
      priority: 'MEDIUM', status: 'NOT_STARTED,IN_PROGRESS', types: ['TASK'], assigneeId: 'u1',
      updatedWithin: '1w', hideEmptyEpics: true, hideEmptyStories: true, showSubtasks: true,
    }))
    renderBoard()
    await waitFor(() => expect(consultaBotaoDaBarra(t('exportData'))).not.toBeNull())

    fireEvent.click(botaoDaBarra(t('exportData')))

    await waitFor(() => expect(propsDoExport.length).toBeGreaterThan(0))
    const filtros = ultimo(propsDoExport)!.filters
    // Só as chaves preenchidas chegam com valor; as vazias vão como undefined.
    const definidos = Object.fromEntries(Object.entries(filtros).filter(([, valor]) => valor !== undefined))
    expect(definidos).toEqual({ priority: 'MEDIUM', status: 'NOT_STARTED,IN_PROGRESS', types: ['TASK'], assigneeId: 'u1' })
    expect(Object.keys(filtros).sort()).toEqual([
      'assigneeId', 'authorId', 'costCenterId', 'moduleId', 'priority', 'sprintId', 'squadId', 'status', 'tagIds', 'types', 'versionId',
    ])
  })

  test('A3-24: cada filtro de recorte chega ao ExportDialog na chave de origem (squad, módulo, sprint, versão, tags)', async () => {
    // Valores distintos em cada filtro: uma troca entre chaves aparece no valor.
    cenario.sprints = [{ id: 'sprint-7', name: 'Sprint 7', status: 'PROPOSED' }]
    cenario.versoes = [{ id: 'versao-9', name: 'Versão 9', status: 'PLANNED' }]
    localStorage.setItem('board-filters:p1', JSON.stringify({
      squadId: 'squad-b', moduleId: 'mod-2', sprintId: 'sprint-7', versionId: 'versao-9', tagIds: ['tag-x', 'tag-y'],
    }))
    renderBoard()
    await waitFor(() => expect(consultaBotaoDaBarra(t('exportData'))).not.toBeNull())

    fireEvent.click(botaoDaBarra(t('exportData')))

    await waitFor(() => expect(propsDoExport.length).toBeGreaterThan(0))
    const filtros = ultimo(propsDoExport)!.filters
    const definidos = Object.fromEntries(Object.entries(filtros).filter(([, valor]) => valor !== undefined))
    expect(definidos).toEqual({
      squadId: 'squad-b', moduleId: 'mod-2', sprintId: 'sprint-7', versionId: 'versao-9', tagIds: ['tag-x', 'tag-y'],
    })
  })

  test('o ícone Arquivados busca os arquivados e abre o modal', async () => {
    renderBoard()
    await boardMontado()
    expect(document.querySelector(`[role="dialog"][aria-label="${t('archivedItems')}"]`)).toBeNull()

    fireEvent.click(botaoDaBarra(t('archivedItems')))

    const dialogo = await waitFor(() => {
      const encontrado = document.querySelector(`[role="dialog"][aria-label="${t('archivedItems')}"]`) as HTMLElement | null
      expect(encontrado).not.toBeNull()
      return encontrado!
    })
    expect(requisicoes.some(([metodo, url]) => metodo === 'GET' && url.includes('/projects/p1/items/archived'))).toBe(true)
    await waitFor(() => expect(dialogo).toHaveTextContent(t('noArchivedItems')))
  })
})

describe('BoardScreen — cronograma em Exibir (A5-02, A5-03)', () => {
  test('Recalcular datas faz POST /schedule/recalculate, avisa a contagem e invalida o board', async () => {
    renderBoard()
    await boardMontado()
    abrirExibir()
    fireEvent.click(menuExibir().getByRole('button', { name: t('scheduleRecalculate') }))

    await waitFor(() => expect(estadoDoBoard.invalidacoes).toBe(1))
    expect(mutacoes()).toHaveLength(1)
    expect(mutacoes()[0]![0]).toBe('POST')
    expect(mutacoes()[0]![1].endsWith('/projects/p1/schedule/recalculate')).toBe(true)
    expect(toasts).toEqual([['2 item(ns) com datas ajustadas.', undefined]])
  })

  test('caminho crítico com 0 dependências no servidor mostra toast de erro e não destaca nada', async () => {
    renderBoard()
    await boardMontado()
    abrirExibir()
    const chave = menuExibir().getByRole('switch', { name: t('scheduleCriticalPath') })
    // Habilitado porque um card exibido tem dependencyCount > 0.
    expect(chave).toBeEnabled()
    expect(chave).toHaveAttribute('aria-checked', 'false')

    fireEvent.click(chave)

    await waitFor(() => expect(toasts).toEqual([[t('scheduleNoDependencies'), 'error']]))
    expect(requisicoes.some(([metodo, url]) => metodo === 'GET' && url.endsWith('/projects/p1/schedule/critical-path'))).toBe(true)
    expect(menuExibir().getByRole('switch', { name: t('scheduleCriticalPath') })).toHaveAttribute('aria-checked', 'false')
    expect(document.querySelector('.kanban-card.ring-amber-400\\/80')).toBeNull()
  })
})

describe('BoardScreen — caminho crítico em Exibir (A5-03)', () => {
  test('sem nenhum card com dependência, o switch do caminho crítico fica desabilitado', async () => {
    cenario.itens = ITENS.map(item => ({ ...item, dependencyCount: 0 }) as ItemData)
    renderBoard()
    await boardMontado()
    abrirExibir()

    const chave = menuExibir().getByRole('switch', { name: t('scheduleCriticalPath') })
    expect(chave).toBeDisabled()
    expect(chave).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(chave)
    await act(() => new Promise(resolve => setTimeout(resolve, 30)))
    expect(requisicoes.some(([, url]) => url.includes('/schedule/critical-path'))).toBe(false)
  })

  test('com dependências no servidor, liga o switch e destaca em âmbar só os cards do caminho crítico', async () => {
    cenario.caminhoCritico = { criticalPath: ['task-1'], dependencyCount: 1 }
    renderBoard()
    await boardMontado()
    expect(cardPorId('task-1')!.classList.contains('ring-amber-400/80')).toBe(false)
    abrirExibir()

    fireEvent.click(menuExibir().getByRole('switch', { name: t('scheduleCriticalPath') }))

    await waitFor(() => expect(cardPorId('task-1')!.classList.contains('ring-amber-400/80')).toBe(true))
    expect(cardPorId('task-2')!.classList.contains('ring-amber-400/80')).toBe(false)
    expect(menuExibir().getByRole('switch', { name: t('scheduleCriticalPath') })).toHaveAttribute('aria-checked', 'true')
    expect(toasts).toEqual([])
  })
})

describe('BoardScreen — Recolher tudo em Exibir (A5-08)', () => {
  test('grava módulos, épicos + "orphan" e os grupos de história em board-collapsed-*:p1', async () => {
    renderBoard()
    await boardMontado()
    abrirExibir()
    fireEvent.click(menuExibir().getByRole('button', { name: t('collapseAll') }))

    await waitFor(() => expect((lerJson('board-collapsed-epics:p1') as string[] | null)?.length).toBe(3))
    expect((lerJson('board-collapsed-modules:p1') as string[]).sort()).toEqual(['mod-1', 'mod-2'])
    expect((lerJson('board-collapsed-epics:p1') as string[]).sort()).toEqual(['epic-1', 'epic-2', 'orphan'])
    expect((lerJson('board-collapsed-stories:p1') as string[]).sort()).toEqual(['story-1', 'story-2'])
    // Recolhidos, os cards saem da tela.
    await waitFor(() => expect(cardPorId('task-1')).toBeNull())
  })
})

describe('BoardScreen — squad na barra (A3-13)', () => {
  test('escolher um squad mostra só os cards de responsáveis membros dele (card sem responsável some)', async () => {
    cenario.itens = [...ITENS, TAREFA_SEM_RESPONSAVEL]
    renderBoard()
    await boardMontado()
    expect(cardPorId('task-2')).not.toBeNull()
    expect(cardPorId('task-3')).not.toBeNull()
    const select = barra().getByRole('combobox', { name: t('filterSquad') })

    fireEvent.change(select, { target: { value: 'squad-a' } })
    await waitFor(() => expect(cardPorId('task-2')).toBeNull())
    expect(cardPorId('task-1')).not.toBeNull()
    expect(cardPorId('task-3')).toBeNull()

    fireEvent.change(select, { target: { value: 'squad-b' } })
    await waitFor(() => expect(cardPorId('task-1')).toBeNull())
    expect(cardPorId('task-2')).not.toBeNull()
    expect(cardPorId('task-3')).toBeNull()

    fireEvent.change(select, { target: { value: '' } })
    await waitFor(() => expect(cardPorId('task-3')).not.toBeNull())
  })
})

describe('BoardScreen — limiar do arraste com ponteiro real (A1-05)', () => {
  // As coordenadas ficam longe das colunas (retângulos zerados no jsdom): o
  // arraste, quando inicia, termina fora e é cancelado sem mutação.
  const arrastando = () => document.querySelector('.kanban-card--dragging[data-card-id="task-1"]')

  test('na alça, mover 4 px não inicia o arraste; 6 px (passou de 5) inicia', async () => {
    renderBoard()
    const card = await boardMontado()
    const alca = card.querySelector('.kanban-card-grip') as HTMLElement

    act(() => { fireEvent.pointerDown(alca, { button: 0, isPrimary: true, pointerId: 1, clientX: 5000, clientY: 5000 }) })
    act(() => { fireEvent.pointerMove(document, { pointerId: 1, clientX: 5003, clientY: 5000 }) })
    act(() => { fireEvent.pointerMove(document, { pointerId: 1, clientX: 5004, clientY: 5000 }) })
    await act(() => new Promise(resolve => setTimeout(resolve, 30)))
    expect(arrastando()).toBeNull()

    act(() => { fireEvent.pointerMove(document, { pointerId: 1, clientX: 5006, clientY: 5000 }) })
    await waitFor(() => expect(arrastando()).not.toBeNull())
    act(() => { fireEvent.pointerUp(document, { pointerId: 1, clientX: 5006, clientY: 5000 }) })
    await waitFor(() => expect(toasts).toEqual([[t('dragDropCanceled'), undefined]]))
    expect(mutacoes()).toEqual([])
    // Após a soltura o dnd-kit mantém por 50 ms um filtro de clique no documento.
    await act(() => new Promise(resolve => setTimeout(resolve, 120)))
  })

  test('na alça, pointerdown e pointerup sem mover não inicia o arraste', async () => {
    renderBoard()
    const card = await boardMontado()
    const alca = card.querySelector('.kanban-card-grip') as HTMLElement

    act(() => { fireEvent.pointerDown(alca, { button: 0, isPrimary: true, pointerId: 1, clientX: 5000, clientY: 5000 }) })
    await act(() => new Promise(resolve => setTimeout(resolve, 30)))
    expect(arrastando()).toBeNull()
    act(() => { fireEvent.pointerUp(document, { pointerId: 1, clientX: 5000, clientY: 5000 }) })
    await act(() => new Promise(resolve => setTimeout(resolve, 30)))
    expect(toasts).toEqual([])
    expect(arrastando()).toBeNull()
  })

  test('no corpo do card, pointerdown + pointerup sem mover abre o detalhe e não arrasta', async () => {
    renderBoard()
    const card = await boardMontado()
    const corpo = card.querySelector('.kanban-card-footer .priority') as HTMLElement

    act(() => { fireEvent.pointerDown(corpo, { button: 0, isPrimary: true, pointerId: 1, clientX: 5000, clientY: 5000 }) })
    act(() => { fireEvent.pointerUp(corpo, { pointerId: 1, clientX: 5000, clientY: 5000 }) })
    fireEvent.click(corpo)

    const dialogo = await waitFor(() => {
      const encontrado = document.querySelector('[role="dialog"]') as HTMLElement | null
      expect(encontrado).not.toBeNull()
      return encontrado!
    })
    expect(dialogo.querySelector('#item-modal-title')).toHaveTextContent('Tarefa da Ana')
    expect(arrastando()).toBeNull()
    expect(toasts).toEqual([])
  })

  test('no corpo do card, pointerdown e mover 40 px não inicia o arraste (só a alça arrasta)', async () => {
    renderBoard()
    const card = await boardMontado()
    const corpo = card.querySelector('.kanban-card-footer .priority') as HTMLElement

    act(() => { fireEvent.pointerDown(corpo, { button: 0, isPrimary: true, pointerId: 1, clientX: 5000, clientY: 5000 }) })
    act(() => { fireEvent.pointerMove(document, { pointerId: 1, clientX: 5040, clientY: 5040 }) })
    await act(() => new Promise(resolve => setTimeout(resolve, 30)))
    expect(arrastando()).toBeNull()
    act(() => { fireEvent.pointerUp(document, { pointerId: 1, clientX: 5040, clientY: 5040 }) })
    await act(() => new Promise(resolve => setTimeout(resolve, 120)))
    expect(toasts).toEqual([])
  })
})
