// P5 — menu "Exibir" (BoardDisplayMenu), que substituiu o antigo "Opções".
// Prende o que é novo: visibilidade de cada controle por visão (Board,
// Unificado, Árvore) e por modo do projeto (HIERARCHICAL, SIMPLE), rótulos por
// visão, os controles com papel acessível (segmentado com aria-pressed, switch
// com aria-checked), o "Restaurar padrão" e a separação entre preferências de
// exibição (ocultar vazios) e filtros de população (badge e "Limpar filtros").
import { screen } from '../test/setup'
import { beforeEach, describe, expect, test } from 'bun:test'
import { render, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type ComponentProps } from 'react'
import type { BoardMode } from '@azy-board/domain'
import i18n from '../i18n'
import { BoardDisplayMenu, DISPLAY_DEFAULTS, isDisplayAtDefaults } from './BoardDisplayMenu'
import { BoardCommandBar } from './BoardCommandBar'
import type { BoardFilterState } from './BoardFilters'
import { CompactFilterSummary } from './CompactFilterSummary'
import { ActiveFilterChips, removeActiveBoardFilter, type ActiveFilterCatalogs, type ActiveFilterKey, type ActiveFilterLabels } from './ActiveFilterChips'
import type { BoardView } from '../features/board/model/types'

const t = (key: string) => i18n.t(key, { ns: 'board' })

type Density = 'comfortable' | 'compact'
type MenuProps = ComponentProps<typeof BoardDisplayMenu>

const baseFilters: BoardFilterState = {
  moduleId: '', sprintId: '', assigneeId: '', types: [], tagIds: [], versionId: '', priority: '', status: '',
  authorId: '', costCenterId: '', updatedWithin: '', hideEmptyEpics: false, hideEmptyStories: false, squadId: '',
  showSubtasks: false, storyDisplay: 'lanes', moduleViewMode: 'hierarchy',
}

const noop = () => {}

// O menu é controlado: o wrapper guarda filtros e densidade e registra cada pedido.
function MenuComEstado({ overrides, filtros, densidades }: {
  overrides: Partial<MenuProps>
  filtros: BoardFilterState[]
  densidades: Density[]
}) {
  const [filters, setFilters] = useState(overrides.filters ?? baseFilters)
  const [density, setDensity] = useState<Density>(overrides.density ?? 'comfortable')
  return (
    <BoardDisplayMenu
      view="kanban"
      boardMode="HIERARCHICAL"
      onExpandAll={noop}
      onCollapseAll={noop}
      {...overrides}
      filters={filters}
      onFiltersChange={next => { filtros.push(next); setFilters(next) }}
      density={density}
      onDensityChange={next => { densidades.push(next); setDensity(next) }}
    />
  )
}

function renderMenu(overrides: Partial<MenuProps> = {}) {
  const filtros: BoardFilterState[] = []
  const densidades: Density[] = []
  render(<MenuComEstado overrides={overrides} filtros={filtros} densidades={densidades} />)
  return { filtros, densidades, ultimo: () => filtros[filtros.length - 1] }
}

const grupo = (nome: string) => screen.queryByRole('group', { name: nome })
const opcao = (nomeDoGrupo: string, nome: string) =>
  within(screen.getByRole('group', { name: nomeDoGrupo })).getByRole('button', { name: nome })
const chave = (nome: string) => screen.queryByRole('switch', { name: nome })
const botao = (nome: string) => screen.queryByRole('button', { name: nome })
const restaurar = () => botao(t('displayRestoreDefaults'))

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
})

describe('P5 — visibilidade dos controles por visão e por modo', () => {
  // Esperado para cada combinação (histórias em lanes, padrão).
  const casos: Array<{
    view: BoardView
    modo: BoardMode
    modulos: boolean
    historias: boolean
    subtasks: boolean
    epicosVazios: string | null
    historiasVazias: boolean
    expandir: boolean
  }> = [
    { view: 'kanban', modo: 'HIERARCHICAL', modulos: true, historias: true, subtasks: true, epicosVazios: 'hideEmptyEpics', historiasVazias: true, expandir: true },
    { view: 'unified', modo: 'HIERARCHICAL', modulos: false, historias: true, subtasks: true, epicosVazios: null, historiasVazias: false, expandir: false },
    { view: 'tree', modo: 'HIERARCHICAL', modulos: false, historias: false, subtasks: false, epicosVazios: 'hideEmptyBranches', historiasVazias: true, expandir: false },
    { view: 'kanban', modo: 'SIMPLE', modulos: false, historias: false, subtasks: true, epicosVazios: null, historiasVazias: false, expandir: false },
    { view: 'unified', modo: 'SIMPLE', modulos: false, historias: false, subtasks: true, epicosVazios: null, historiasVazias: false, expandir: false },
    { view: 'tree', modo: 'SIMPLE', modulos: false, historias: false, subtasks: false, epicosVazios: null, historiasVazias: false, expandir: false },
  ]

  for (const caso of casos) {
    test(`${caso.view} + ${caso.modo}`, () => {
      renderMenu({ view: caso.view, boardMode: caso.modo })

      expect(grupo(t('moduleModeLabel')) !== null).toBe(caso.modulos)
      expect(grupo(t('displayStories')) !== null).toBe(caso.historias)
      // Densidade aparece em qualquer visão e modo.
      expect(grupo(t('density'))).not.toBeNull()
      expect(chave(t('showSubtasks')) !== null).toBe(caso.subtasks)
      expect(chave(t('hideEmptyEpics')) !== null).toBe(caso.epicosVazios === 'hideEmptyEpics')
      expect(chave(t('hideEmptyBranches')) !== null).toBe(caso.epicosVazios === 'hideEmptyBranches')
      expect(chave(t('hideEmptyStories')) !== null).toBe(caso.historiasVazias)
      expect(botao(t('expandAll')) !== null).toBe(caso.expandir)
      expect(botao(t('collapseAll')) !== null).toBe(caso.expandir)
      // A seção "Mostrar" só existe quando há algo dentro dela.
      const algoParaMostrar = caso.subtasks || caso.epicosVazios !== null || caso.historiasVazias || caso.expandir
      expect(screen.queryByText(t('displayShow')) !== null).toBe(algoParaMostrar)
    })
  }

  test('rótulo de vazios por visão: "épicos vazios" no Board, "ramos vazios" na Árvore (mesmo campo)', async () => {
    const user = userEvent.setup()
    const noBoard = renderMenu({ view: 'kanban' })
    expect(chave(t('hideEmptyEpics'))).not.toBeNull()
    expect(chave(t('hideEmptyBranches'))).toBeNull()
    await user.click(chave(t('hideEmptyEpics'))!)
    expect(noBoard.ultimo()?.hideEmptyEpics).toBe(true)
  })

  test('na Árvore o switch de ramos vazios grava hideEmptyEpics', async () => {
    const user = userEvent.setup()
    const naArvore = renderMenu({ view: 'tree' })
    expect(chave(t('hideEmptyEpics'))).toBeNull()
    await user.click(chave(t('hideEmptyBranches'))!)
    expect(naArvore.ultimo()?.hideEmptyEpics).toBe(true)
    expect(naArvore.ultimo()?.hideEmptyStories).toBe(false)
  })

  test('histórias como cards: some "ocultar histórias vazias" no Board, mas não na Árvore', () => {
    renderMenu({ view: 'kanban', filters: { ...baseFilters, storyDisplay: 'cards' } })
    expect(chave(t('hideEmptyStories'))).toBeNull()
    expect(chave(t('hideEmptyEpics'))).not.toBeNull()
  })

  test('histórias como cards na Árvore: "ocultar histórias vazias" continua', () => {
    renderMenu({ view: 'tree', filters: { ...baseFilters, storyDisplay: 'cards' } })
    expect(chave(t('hideEmptyStories'))).not.toBeNull()
  })

  test('caminho crítico: aparece no Board e no Unificado, nunca na Árvore (mesmo com o callback)', () => {
    for (const view of ['kanban', 'unified'] as const) {
      const { unmount } = render(
        <BoardDisplayMenu
          view={view} boardMode="HIERARCHICAL" filters={baseFilters} onFiltersChange={noop}
          density="comfortable" onDensityChange={noop} onExpandAll={noop} onCollapseAll={noop}
          onToggleCriticalPath={noop} criticalPathAvailable
        />,
      )
      expect(chave(t('scheduleCriticalPath'))).not.toBeNull()
      unmount()
    }
    renderMenu({ view: 'tree', onToggleCriticalPath: noop, criticalPathAvailable: true })
    expect(chave(t('scheduleCriticalPath'))).toBeNull()
    // Sem nenhuma outra ação, a seção Cronograma e dados some na Árvore.
    expect(screen.queryByText(t('displayScheduleData'))).toBeNull()
  })

  test('Cronograma e dados: aparece só com alguma ação; Exportar sozinho já basta', () => {
    const { unmount } = render(
      <BoardDisplayMenu
        view="kanban" boardMode="HIERARCHICAL" filters={baseFilters} onFiltersChange={noop}
        density="comfortable" onDensityChange={noop} onExpandAll={noop} onCollapseAll={noop}
      />,
    )
    expect(screen.queryByText(t('displayScheduleData'))).toBeNull()
    unmount()
    renderMenu({ onOpenExport: noop })
    expect(screen.getByText(t('displayScheduleData'))).toBeInTheDocument()
    expect(botao(t('exportData'))).not.toBeNull()
    expect(botao(t('scheduleRecalculate'))).toBeNull()
    expect(chave(t('scheduleCriticalPath'))).toBeNull()
  })
})

describe('P5 — controles do Exibir alteram só o campo esperado', () => {
  test('Módulos: segmentado Hierarquia/Abas com aria-pressed e grava moduleViewMode', async () => {
    const user = userEvent.setup()
    const { ultimo, filtros } = renderMenu({ filters: { ...baseFilters, status: 'DONE' } })
    expect(opcao(t('moduleModeLabel'), t('moduleViewHierarchy'))).toHaveAttribute('aria-pressed', 'true')
    expect(opcao(t('moduleModeLabel'), t('displayModulesTabs'))).toHaveAttribute('aria-pressed', 'false')

    await user.click(opcao(t('moduleModeLabel'), t('displayModulesTabs')))
    expect(filtros).toHaveLength(1)
    expect(ultimo()).toEqual({ ...baseFilters, status: 'DONE', moduleViewMode: 'tabs' })
    expect(opcao(t('moduleModeLabel'), t('displayModulesTabs'))).toHaveAttribute('aria-pressed', 'true')
    expect(opcao(t('moduleModeLabel'), t('moduleViewHierarchy'))).toHaveAttribute('aria-pressed', 'false')

    await user.click(opcao(t('moduleModeLabel'), t('moduleViewHierarchy')))
    expect(ultimo()?.moduleViewMode).toBe('hierarchy')
  })

  test('Histórias: segmentado Raias/Cards grava storyDisplay', async () => {
    const user = userEvent.setup()
    const { ultimo } = renderMenu()
    expect(opcao(t('displayStories'), t('displayStoriesLanes'))).toHaveAttribute('aria-pressed', 'true')

    await user.click(opcao(t('displayStories'), t('displayStoriesCards')))
    expect(ultimo()).toEqual({ ...baseFilters, storyDisplay: 'cards' })
    expect(opcao(t('displayStories'), t('displayStoriesCards'))).toHaveAttribute('aria-pressed', 'true')
    expect(opcao(t('displayStories'), t('displayStoriesLanes'))).toHaveAttribute('aria-pressed', 'false')

    await user.click(opcao(t('displayStories'), t('displayStoriesLanes')))
    expect(ultimo()?.storyDisplay).toBe('lanes')
  })

  test('Densidade: segmentado Confortável/Compacta chama onDensityChange e reflete o valor', async () => {
    const user = userEvent.setup()
    const { densidades, filtros } = renderMenu()
    expect(opcao(t('density'), t('comfortable'))).toHaveAttribute('aria-pressed', 'true')
    expect(opcao(t('density'), t('compact'))).toHaveAttribute('aria-pressed', 'false')

    await user.click(opcao(t('density'), t('compact')))
    expect(densidades).toEqual(['compact'])
    expect(opcao(t('density'), t('compact'))).toHaveAttribute('aria-pressed', 'true')
    // Densidade não é filtro: não mexe no estado dos filtros.
    expect(filtros).toHaveLength(0)

    await user.click(opcao(t('density'), t('comfortable')))
    expect(densidades).toEqual(['compact', 'comfortable'])
  })

  for (const [rotulo, campo] of [
    ['showSubtasks', 'showSubtasks'],
    ['hideEmptyEpics', 'hideEmptyEpics'],
    ['hideEmptyStories', 'hideEmptyStories'],
  ] as const) {
    test(`switch "${rotulo}": aria-checked acompanha ${campo} e o clique alterna só ele`, async () => {
      const user = userEvent.setup()
      const { ultimo } = renderMenu({ filters: { ...baseFilters, sprintId: 'sprint-1' } })
      const antes = chave(t(rotulo))!
      expect(antes).toHaveAttribute('aria-checked', 'false')

      await user.click(antes)
      expect(ultimo()).toEqual({ ...baseFilters, sprintId: 'sprint-1', [campo]: true })
      expect(chave(t(rotulo))).toHaveAttribute('aria-checked', 'true')

      await user.click(chave(t(rotulo))!)
      expect(ultimo()).toEqual({ ...baseFilters, sprintId: 'sprint-1', [campo]: false })
      expect(chave(t(rotulo))).toHaveAttribute('aria-checked', 'false')
    })
  }

  test('Expandir e Recolher tudo chamam os callbacks', async () => {
    const user = userEvent.setup()
    const chamadas: string[] = []
    renderMenu({ onExpandAll: () => chamadas.push('expandir'), onCollapseAll: () => chamadas.push('recolher') })
    await user.click(botao(t('expandAll'))!)
    await user.click(botao(t('collapseAll'))!)
    expect(chamadas).toEqual(['expandir', 'recolher'])
  })

  test('Exportar chama onOpenExport', async () => {
    const user = userEvent.setup()
    let chamadas = 0
    renderMenu({ onOpenExport: () => { chamadas++ } })
    await user.click(botao(t('exportData'))!)
    expect(chamadas).toBe(1)
  })

  test('Recalcular datas: chama a ação; durante o recálculo fica desabilitado e com spinner', async () => {
    const user = userEvent.setup()
    let chamadas = 0
    const { unmount } = render(
      <BoardDisplayMenu
        view="kanban" boardMode="HIERARCHICAL" filters={baseFilters} onFiltersChange={noop}
        density="comfortable" onDensityChange={noop} onExpandAll={noop} onCollapseAll={noop}
        onRecalculate={() => { chamadas++ }}
      />,
    )
    const livre = botao(t('scheduleRecalculate'))!
    expect(livre).toBeEnabled()
    expect(livre.querySelector('.animate-spin')).toBeNull()
    await user.click(livre)
    expect(chamadas).toBe(1)
    unmount()

    renderMenu({ onRecalculate: () => { chamadas++ }, recalculating: true })
    const ocupado = botao(t('scheduleRecalculate'))!
    expect(ocupado).toBeDisabled()
    expect(ocupado.querySelector('.animate-spin')).not.toBeNull()
    await user.click(ocupado)
    expect(chamadas).toBe(1)
  })

  test('Caminho crítico: switch desabilitado sem dependências, habilitado se já ativo', async () => {
    const user = userEvent.setup()
    let chamadas = 0
    const { unmount } = render(
      <BoardDisplayMenu
        view="kanban" boardMode="HIERARCHICAL" filters={baseFilters} onFiltersChange={noop}
        density="comfortable" onDensityChange={noop} onExpandAll={noop} onCollapseAll={noop}
        onToggleCriticalPath={() => { chamadas++ }} criticalPathAvailable={false} criticalPathActive={false}
      />,
    )
    expect(chave(t('scheduleCriticalPath'))).toBeDisabled()
    expect(chave(t('scheduleCriticalPath'))).toHaveAttribute('aria-checked', 'false')
    await user.click(chave(t('scheduleCriticalPath'))!)
    expect(chamadas).toBe(0)
    unmount()

    renderMenu({ onToggleCriticalPath: () => { chamadas++ }, criticalPathAvailable: false, criticalPathActive: true })
    expect(chave(t('scheduleCriticalPath'))).toBeEnabled()
    expect(chave(t('scheduleCriticalPath'))).toHaveAttribute('aria-checked', 'true')
    await user.click(chave(t('scheduleCriticalPath'))!)
    expect(chamadas).toBe(1)
  })
})

describe('P5 — Restaurar padrão', () => {
  test('os padrões são os mesmos do estado inicial do board', () => {
    expect(DISPLAY_DEFAULTS).toEqual({
      moduleViewMode: 'hierarchy', storyDisplay: 'lanes', showSubtasks: false, hideEmptyEpics: false, hideEmptyStories: false,
    })
  })

  test('no padrão (preferências e densidade confortável) o botão não aparece', () => {
    renderMenu()
    expect(restaurar()).toBeNull()
    expect(screen.getByText(t('displaySavedHint'))).toBeInTheDocument()
  })

  test('filtros de população (status, sprint, prioridade) não tiram do padrão', () => {
    renderMenu({ filters: { ...baseFilters, status: 'DONE', sprintId: 'sprint-1', priority: 'HIGH', squadId: 'squad-1' } })
    expect(restaurar()).toBeNull()
  })

  const desvios: Array<[string, Partial<BoardFilterState>, Density]> = [
    ['módulos em abas', { moduleViewMode: 'tabs' }, 'comfortable'],
    ['histórias como cards', { storyDisplay: 'cards' }, 'comfortable'],
    ['subtasks visíveis', { showSubtasks: true }, 'comfortable'],
    ['épicos vazios ocultos', { hideEmptyEpics: true }, 'comfortable'],
    ['histórias vazias ocultas', { hideEmptyStories: true }, 'comfortable'],
    ['densidade compacta', {}, 'compact'],
  ]

  for (const [nome, parcial, densidade] of desvios) {
    test(`fora do padrão (${nome}) o botão aparece e restaura tudo`, async () => {
      const user = userEvent.setup()
      const { ultimo, densidades } = renderMenu({ filters: { ...baseFilters, ...parcial, status: 'DONE' }, density: densidade })
      expect(isDisplayAtDefaults({ ...baseFilters, ...parcial }, densidade)).toBe(false)

      await user.click(restaurar()!)
      expect(ultimo()).toEqual({ ...baseFilters, status: 'DONE' })
      if (densidade === 'compact') expect(densidades).toEqual(['comfortable'])
      else expect(densidades).toEqual([])
      // Voltou ao padrão: o botão some.
      expect(restaurar()).toBeNull()
    })
  }

  test('restaura as 5 preferências e a densidade de uma vez, sem tocar nos filtros de população', async () => {
    const user = userEvent.setup()
    const populacao: Partial<BoardFilterState> = {
      status: 'IN_PROGRESS,DONE', sprintId: 'sprint-1', priority: 'HIGH', types: ['TASK'], tagIds: ['tag-1'],
      assigneeId: 'user-1', squadId: 'squad-1', moduleId: 'mod-1', versionId: 'v1', authorId: 'user-2',
      costCenterId: 'cc-1', updatedWithin: '1w',
    }
    const { ultimo, densidades, filtros } = renderMenu({
      view: 'tree',
      filters: {
        ...baseFilters, ...populacao,
        moduleViewMode: 'tabs', storyDisplay: 'cards', showSubtasks: true, hideEmptyEpics: true, hideEmptyStories: true,
      },
      density: 'compact',
    })

    await user.click(restaurar()!)
    expect(filtros).toHaveLength(1)
    expect(ultimo()).toEqual({ ...baseFilters, ...populacao })
    expect(densidades).toEqual(['comfortable'])
    expect(restaurar()).toBeNull()
    // Os controles visíveis refletem o padrão.
    expect(chave(t('hideEmptyBranches'))).toHaveAttribute('aria-checked', 'false')
    expect(chave(t('hideEmptyStories'))).toHaveAttribute('aria-checked', 'false')
    expect(opcao(t('density'), t('comfortable'))).toHaveAttribute('aria-pressed', 'true')
  })

  test('isDisplayAtDefaults: padrão só com as 5 preferências no padrão e densidade confortável', () => {
    expect(isDisplayAtDefaults(baseFilters, 'comfortable')).toBe(true)
    expect(isDisplayAtDefaults(baseFilters, 'compact')).toBe(false)
    expect(isDisplayAtDefaults({ ...baseFilters, status: 'DONE', types: ['BUG'] }, 'comfortable')).toBe(true)
    expect(isDisplayAtDefaults({ ...baseFilters, hideEmptyStories: true }, 'comfortable')).toBe(false)
  })
})

describe('P5 — ocultar vazios é preferência do Exibir, não filtro', () => {
  function BarraComEstado({ inicial, mudancas }: { inicial: BoardFilterState; mudancas: BoardFilterState[] }) {
    const [filters, setFilters] = useState(inicial)
    return (
      <BoardCommandBar
        view="kanban" onViewChange={noop} density="comfortable" onDensityChange={noop}
        modules={[]} boardMode="HIERARCHICAL" sprints={[]} members={[]} squads={[]} tags={[]} versions={[]} costCenters={[]}
        filters={filters}
        onFiltersChange={next => { mudancas.push(next); setFilters(next) }}
        onExpandAll={noop} onCollapseAll={noop} onOpenArchived={noop} onCreate={noop}
      />
    )
  }

  test('o badge não conta os vazios e "Limpar filtros" não os desliga', async () => {
    const user = userEvent.setup()
    const mudancas: BoardFilterState[] = []
    render(<BarraComEstado inicial={{ ...baseFilters, status: 'DONE', hideEmptyEpics: true, hideEmptyStories: true }} mudancas={mudancas} />)

    // Só o status conta.
    expect(screen.getByRole('button', { name: /^Filtros/ }).textContent).toBe(`${t('filtersMenu')}1`)
    await user.click(screen.getByRole('button', { name: t('clearAllFilters') }))

    const limpo = mudancas[mudancas.length - 1]!
    expect(limpo.status).toBe('')
    expect(limpo.hideEmptyEpics).toBe(true)
    expect(limpo.hideEmptyStories).toBe(true)
    expect(screen.queryByRole('button', { name: t('clearAllFilters') })).toBeNull()

    // No Exibir os switches continuam ligados.
    await user.click(screen.getByRole('button', { name: t('displayMenu') }))
    expect(screen.getByRole('switch', { name: t('hideEmptyEpics') })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('switch', { name: t('hideEmptyStories') })).toHaveAttribute('aria-checked', 'true')
  })

  test('"Limpar N" do popover Filtros também preserva os vazios', async () => {
    const user = userEvent.setup()
    const mudancas: BoardFilterState[] = []
    render(<BarraComEstado inicial={{ ...baseFilters, priority: 'HIGH', hideEmptyEpics: true }} mudancas={mudancas} />)
    await user.click(screen.getByRole('button', { name: /^Filtros/ }))
    await user.click(screen.getByRole('button', { name: `${t('clear')} 1` }))
    expect(mudancas[mudancas.length - 1]?.priority).toBe('')
    expect(mudancas[mudancas.length - 1]?.hideEmptyEpics).toBe(true)
  })

  test('só vazios ligados: sem badge e sem botão de limpar na barra', () => {
    render(<BarraComEstado inicial={{ ...baseFilters, hideEmptyEpics: true, hideEmptyStories: true }} mudancas={[]} />)
    expect(screen.getByRole('button', { name: /^Filtros/ }).textContent).toBe(t('filtersMenu'))
    expect(screen.queryByRole('button', { name: t('clearAllFilters') })).toBeNull()
  })

  test('ligar um vazio pelo Exibir não acende o badge; Restaurar padrão pela barra não mexe no status', async () => {
    const user = userEvent.setup()
    const mudancas: BoardFilterState[] = []
    render(<BarraComEstado inicial={{ ...baseFilters, status: 'DONE' }} mudancas={mudancas} />)
    await user.click(screen.getByRole('button', { name: t('displayMenu') }))
    await user.click(screen.getByRole('switch', { name: t('hideEmptyEpics') }))
    expect(mudancas[mudancas.length - 1]?.hideEmptyEpics).toBe(true)
    expect(screen.getByRole('button', { name: /^Filtros/ }).textContent).toBe(`${t('filtersMenu')}1`)

    await user.click(screen.getByRole('button', { name: t('displayRestoreDefaults') }))
    expect(mudancas[mudancas.length - 1]).toEqual({ ...baseFilters, status: 'DONE' })
    expect(screen.getByRole('button', { name: /^Filtros/ }).textContent).toBe(`${t('filtersMenu')}1`)
  })
})

// --- P5/Q-5: correções do P5 (layout do Exibir, acessibilidade dos switches,
// módulos ocultos e chips só de filtro). -------------------------------------

const tituloDaSecao = (elemento: HTMLElement) =>
  elemento.closest('section')?.querySelector('h3')?.textContent ?? null

function renderMenuCompleto(overrides: Partial<MenuProps> = {}) {
  return renderMenu({
    onRecalculate: noop,
    onOpenExport: noop,
    onToggleCriticalPath: noop,
    criticalPathAvailable: true,
    ...overrides,
  })
}

describe('P5 — cada controle do Exibir está na seção certa', () => {
  test('três seções, nesta ordem: Layout, Mostrar, Cronograma e dados', () => {
    renderMenuCompleto()
    const titulos = Array.from((screen.getByTestId('board-display-menu') as HTMLElement).querySelectorAll('section > h3')).map(h => h.textContent)
    expect(titulos).toEqual([t('displayLayout'), t('displayShow'), t('displayScheduleData')])
    for (const titulo of titulos) {
      expect(screen.getByRole('heading', { name: titulo! }).closest('section')).not.toBeNull()
    }
  })

  test('Board + HIERARCHICAL: Módulos/Histórias/Densidade em Layout; subtasks, vazios e Expandir/Recolher em Mostrar; Recalcular, Exportar e Caminho crítico em Cronograma e dados', () => {
    renderMenuCompleto()
    const layout = within(screen.getByRole('heading', { name: t('displayLayout') }).closest('section') as HTMLElement)
    const mostrar = within(screen.getByRole('heading', { name: t('displayShow') }).closest('section') as HTMLElement)
    const cronograma = within(screen.getByRole('heading', { name: t('displayScheduleData') }).closest('section') as HTMLElement)

    // Presença na seção esperada.
    expect(layout.getByRole('group', { name: t('moduleModeLabel') })).toBeInTheDocument()
    expect(layout.getByRole('group', { name: t('displayStories') })).toBeInTheDocument()
    expect(layout.getByRole('group', { name: t('density') })).toBeInTheDocument()
    expect(mostrar.getByRole('switch', { name: t('showSubtasks') })).toBeInTheDocument()
    expect(mostrar.getByRole('switch', { name: t('hideEmptyEpics') })).toBeInTheDocument()
    expect(mostrar.getByRole('switch', { name: t('hideEmptyStories') })).toBeInTheDocument()
    expect(mostrar.getByRole('button', { name: t('expandAll') })).toBeInTheDocument()
    expect(mostrar.getByRole('button', { name: t('collapseAll') })).toBeInTheDocument()
    expect(cronograma.getByRole('button', { name: t('scheduleRecalculate') })).toBeInTheDocument()
    expect(cronograma.getByRole('button', { name: t('exportData') })).toBeInTheDocument()
    expect(cronograma.getByRole('switch', { name: t('scheduleCriticalPath') })).toBeInTheDocument()

    // E só nela: cada controle aparece uma única vez no menu, sob o título certo.
    const esperado: Array<[string, string, string]> = [
      ['group', 'moduleModeLabel', 'displayLayout'],
      ['group', 'displayStories', 'displayLayout'],
      ['group', 'density', 'displayLayout'],
      ['switch', 'showSubtasks', 'displayShow'],
      ['switch', 'hideEmptyEpics', 'displayShow'],
      ['switch', 'hideEmptyStories', 'displayShow'],
      ['button', 'expandAll', 'displayShow'],
      ['button', 'collapseAll', 'displayShow'],
      ['button', 'scheduleRecalculate', 'displayScheduleData'],
      ['button', 'exportData', 'displayScheduleData'],
      ['switch', 'scheduleCriticalPath', 'displayScheduleData'],
    ]
    for (const [papel, rotulo, secao] of esperado) {
      const achados = screen.getAllByRole(papel, { name: t(rotulo) })
      expect({ rotulo, secoes: achados.map(tituloDaSecao) }).toEqual({ rotulo, secoes: [t(secao)] })
    }
  })

  test('Árvore: "ramos vazios" e histórias vazias em Mostrar; Densidade segue em Layout', () => {
    renderMenuCompleto({ view: 'tree' })
    expect(tituloDaSecao(screen.getByRole('switch', { name: t('hideEmptyBranches') }))).toBe(t('displayShow'))
    expect(tituloDaSecao(screen.getByRole('switch', { name: t('hideEmptyStories') }))).toBe(t('displayShow'))
    expect(tituloDaSecao(screen.getByRole('group', { name: t('density') }))).toBe(t('displayLayout'))
    expect(tituloDaSecao(screen.getByRole('button', { name: t('scheduleRecalculate') }))).toBe(t('displayScheduleData'))
  })
})

describe('P5 — switch: nome acessível é o rótulo e a dica é a descrição', () => {
  test('Board: vazios de épico e caminho crítico têm dica como descrição; subtasks e histórias vazias não têm descrição', () => {
    renderMenuCompleto()
    // Nome exato (sem a dica colada) e descrição = dica.
    expect(screen.getByRole('switch', { name: t('hideEmptyEpics'), description: t('displayEmptyHint') })).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: t('scheduleCriticalPath'), description: t('scheduleCriticalPathHint') })).toBeInTheDocument()
    for (const rotulo of ['showSubtasks', 'hideEmptyStories']) {
      const chaveSemDica = screen.getByRole('switch', { name: t(rotulo) })
      expect(chaveSemDica).toHaveAccessibleName(t(rotulo))
      expect(chaveSemDica).toHaveAccessibleDescription('')
      expect(chaveSemDica).not.toHaveAttribute('aria-describedby')
    }
  })

  test('Árvore: "ramos vazios" também lê a dica', () => {
    renderMenu({ view: 'tree' })
    const chaveArvore = screen.getByRole('switch', { name: t('hideEmptyBranches'), description: t('displayEmptyHint') })
    expect(chaveArvore).toHaveAccessibleName(t('hideEmptyBranches'))
  })

  test('cada switch aponta para o próprio rótulo e a própria dica (ids únicos)', () => {
    renderMenuCompleto()
    const chaves = screen.getAllByRole('switch')
    const rotulos = chaves.map((chave: HTMLElement) => chave.getAttribute('aria-labelledby'))
    expect(new Set(rotulos).size).toBe(chaves.length)
    for (const chave of chaves) {
      const rotulo = document.getElementById(chave.getAttribute('aria-labelledby')!)
      expect(chave.contains(rotulo)).toBe(true)
      const dica = chave.getAttribute('aria-describedby')
      if (dica) expect(chave.contains(document.getElementById(dica))).toBe(true)
    }
  })
})

describe('P5 — módulos ocultos no projeto (hideModules)', () => {
  test('esconde o segmentado de Módulos e mantém Histórias, Densidade e o restante', () => {
    renderMenuCompleto({ hideModules: true })
    expect(grupo(t('moduleModeLabel'))).toBeNull()
    expect(screen.queryByText(t('displayModules'))).toBeNull()
    expect(grupo(t('displayStories'))).not.toBeNull()
    expect(grupo(t('density'))).not.toBeNull()
    expect(chave(t('showSubtasks'))).not.toBeNull()
    expect(chave(t('hideEmptyEpics'))).not.toBeNull()
    expect(chave(t('hideEmptyStories'))).not.toBeNull()
    expect(botao(t('expandAll'))).not.toBeNull()
    expect(botao(t('scheduleRecalculate'))).not.toBeNull()
    expect(chave(t('scheduleCriticalPath'))).not.toBeNull()
  })

  test('sem hideModules (padrão) o segmentado de Módulos aparece', () => {
    renderMenuCompleto()
    expect(grupo(t('moduleModeLabel'))).not.toBeNull()
    expect(screen.getByText(t('displayModules'))).toBeInTheDocument()
  })

  test('a barra repassa hideModules ao Exibir', async () => {
    const user = userEvent.setup()
    const { unmount } = render(
      <BoardCommandBar
        view="kanban" onViewChange={noop} density="comfortable" onDensityChange={noop}
        modules={[{ id: 'mod-1', name: 'Módulo' }]} boardMode="HIERARCHICAL" hideModules
        sprints={[]} members={[]} squads={[]} tags={[]} versions={[]} costCenters={[]}
        filters={baseFilters} onFiltersChange={noop}
        onExpandAll={noop} onCollapseAll={noop} onOpenArchived={noop} onCreate={noop}
      />,
    )
    await user.click(screen.getByRole('button', { name: t('displayMenu') }))
    expect(grupo(t('moduleModeLabel'))).toBeNull()
    expect(grupo(t('displayStories'))).not.toBeNull()
    expect(grupo(t('density'))).not.toBeNull()
    unmount()

    render(
      <BoardCommandBar
        view="kanban" onViewChange={noop} density="comfortable" onDensityChange={noop}
        modules={[{ id: 'mod-1', name: 'Módulo' }]} boardMode="HIERARCHICAL"
        sprints={[]} members={[]} squads={[]} tags={[]} versions={[]} costCenters={[]}
        filters={baseFilters} onFiltersChange={noop}
        onExpandAll={noop} onCollapseAll={noop} onOpenArchived={noop} onCreate={noop}
      />,
    )
    await user.click(screen.getByRole('button', { name: t('displayMenu') }))
    expect(grupo(t('moduleModeLabel'))).not.toBeNull()
  })
})

// Barra montada como o BoardScreen monta: BoardCommandBar com o
// CompactFilterSummary no modo compacto e a linha de ActiveFilterChips no
// confortável, todos com os mesmos filtros, rótulos e contexto visual.
describe('P5/Q-5 — barra montada: badge, Limpar, chips e resumo compacto contam a mesma coisa', () => {
  function rotulosDosChips(view: BoardView): ActiveFilterLabels {
    return {
      filterLabel: t('activeFilters'), module: t('filterModule'), sprint: t('filterSprint'), version: t('filterVersion'),
      squad: t('filterSquad'), assignee: t('filterAssignee'), author: t('filterAuthor'), costCenter: t('filterCostCenter'),
      sprintEmpty: t('noSprint'), versionEmpty: t('noVersion'), assigneeEmpty: t('unassigned'), authorEmpty: t('noAuthor'), costCenterEmpty: t('noCostCenter'),
      priority: t('filterPriority'), status: t('filterStatus'), type: t('filterType'), tag: t('filterTag'),
      updated: t('filterUpdated'), updatedValues: {},
      hideEmptyEpics: view === 'tree' ? t('hideEmptyBranches') : t('hideEmptyEpics'), hideEmptyStories: t('hideEmptyStories'), showSubtasks: t('showSubtasks'),
      storyDisplay: t('storyDisplay'), moduleViewMode: t('moduleViewMode'), typeValues: { TASK: t('typeTask'), BUG: t('typeBug') },
      priorityValues: {}, statusValues: { DONE: t('statusDone'), NOT_STARTED: t('statusNotStarted') },
      storyDisplayCards: t('storyDisplayCards'), moduleViewTabs: t('moduleViewTabs'), enabled: t('enabled'), remove: t('removeFilter'),
    }
  }

  function BarraMontada({ inicial, view, boardMode, density }: { inicial: BoardFilterState; view: BoardView; boardMode: BoardMode; density: Density }) {
    const [filters, setFilters] = useState(inicial)
    const catalogos: ActiveFilterCatalogs = { modules: [], sprints: [], versions: [], squads: [], members: [], tags: [], costCenters: [] }
    const contexto = { isSimpleBoard: boardMode === 'SIMPLE', view: view === 'tree' ? 'tree' as const : 'kanban' as const }
    const remover = (key: ActiveFilterKey, value?: string) => setFilters(anterior => removeActiveBoardFilter(anterior, key, value))
    return (
      <div>
        <BoardCommandBar
          view={view} onViewChange={noop} density={density} onDensityChange={noop}
          modules={[]} boardMode={boardMode} sprints={[]} members={[]} squads={[]} tags={[]} versions={[]} costCenters={[]}
          filters={filters} onFiltersChange={setFilters}
          onExpandAll={noop} onCollapseAll={noop} onOpenArchived={noop} onCreate={noop}
          compactFilters={density === 'compact' ? (
            <CompactFilterSummary filters={filters} catalogs={catalogos} labels={rotulosDosChips(view)} visualContext={contexto} onRemove={remover} />
          ) : undefined}
        />
        {density !== 'compact' && (
          <ActiveFilterChips filters={filters} catalogs={catalogos} labels={rotulosDosChips(view)} visualContext={contexto} onRemove={remover} />
        )}
      </div>
    )
  }

  // Botão Filtros: o único cujo texto começa por "Filtros" (o resumo compacto só tem o número).
  const botaoFiltros = () => {
    const achados = screen.getAllByRole('button').filter((b: HTMLElement) => b.textContent?.startsWith(t('filtersMenu')))
    expect(achados).toHaveLength(1)
    return achados[0]!
  }
  const badge = () => botaoFiltros().textContent!.slice(t('filtersMenu').length)
  const resumoCompacto = () => screen.queryByRole('button', { name: /^Filtros \(\d+\)$/ })
  const linhaDeChips = () => screen.queryByRole('list', { name: t('activeFilters') })

  const soPreferencias: Array<[string, Partial<BoardFilterState>]> = [
    ['épicos vazios', { hideEmptyEpics: true }],
    ['histórias vazias (em raias)', { hideEmptyStories: true, storyDisplay: 'lanes' }],
    ['subtasks', { showSubtasks: true }],
    ['histórias como cards', { storyDisplay: 'cards' }],
    ['módulos em abas', { moduleViewMode: 'tabs' }],
    ['todas juntas', { hideEmptyEpics: true, hideEmptyStories: true, showSubtasks: true, storyDisplay: 'cards', moduleViewMode: 'tabs' }],
  ]
  const cenarios: Array<[BoardView, BoardMode]> = [
    ['kanban', 'HIERARCHICAL'], ['unified', 'HIERARCHICAL'], ['tree', 'HIERARCHICAL'], ['kanban', 'SIMPLE'],
  ]

  for (const [nome, parcial] of soPreferencias) {
    test(`só ${nome}: sem badge, sem Limpar, sem chips e sem resumo compacto`, () => {
      for (const [view, boardMode] of cenarios) {
        for (const density of ['comfortable', 'compact'] as const) {
          const { unmount } = render(<BarraMontada inicial={{ ...baseFilters, ...parcial }} view={view} boardMode={boardMode} density={density} />)
          const onde = `${view}/${boardMode}/${density}`
          expect({ onde, badge: badge() }).toEqual({ onde, badge: '' })
          expect({ onde, limpar: botao(t('clearAllFilters')) }).toEqual({ onde, limpar: null })
          expect({ onde, chips: linhaDeChips() }).toEqual({ onde, chips: null })
          expect({ onde, resumo: resumoCompacto() }).toEqual({ onde, resumo: null })
          unmount()
        }
      }
    })
  }

  test('1 filtro de status (com todas as preferências ligadas): badge = resumo compacto = 1 chip', async () => {
    const user = userEvent.setup()
    const inicial = { ...baseFilters, status: 'DONE', hideEmptyEpics: true, hideEmptyStories: true, showSubtasks: true, storyDisplay: 'cards' as const, moduleViewMode: 'tabs' as const }
    for (const [view, boardMode] of cenarios) {
      // Confortável: badge, Limpar e a linha de chips.
      const confortavel = render(<BarraMontada inicial={inicial} view={view} boardMode={boardMode} density="comfortable" />)
      expect(badge()).toBe('1')
      expect(botao(t('clearAllFilters'))?.textContent).toContain('1')
      const chips = within(linhaDeChips()!).getAllByRole('listitem')
      expect(chips).toHaveLength(1)
      expect(chips[0]!.textContent).toContain(t('statusDone'))
      expect(resumoCompacto()).toBeNull()
      confortavel.unmount()

      // Compacta: badge e o resumo (que abre a mesma lista).
      const compacta = render(<BarraMontada inicial={inicial} view={view} boardMode={boardMode} density="compact" />)
      expect(badge()).toBe('1')
      const resumo = resumoCompacto()!
      expect(resumo).toHaveAccessibleName(i18n.t('filtersSummary', { ns: 'board', count: 1 }))
      expect(resumo.textContent).toBe('1')
      await user.click(resumo)
      expect(within(linhaDeChips()!).getAllByRole('listitem')).toHaveLength(1)
      compacta.unmount()
    }
  })

  // Cenário "Campo com vários valores" (spec): comportamento herdado da main, mantido
  // até a change ux-board-filtros-dois-niveis (um chip por campo). Quem mudar a
  // contagem tem de mudar este teste e a spec juntos.
  test('2 status marcados: chips e resumo contam por valor, badge conta o campo uma vez', () => {
    const inicial = { ...baseFilters, status: 'DONE,NOT_STARTED', hideEmptyEpics: true }
    const confortavel = render(<BarraMontada inicial={inicial} view="kanban" boardMode="HIERARCHICAL" density="comfortable" />)
    expect(badge()).toBe('1')
    expect(within(linhaDeChips()!).getAllByRole('listitem')).toHaveLength(2)
    confortavel.unmount()

    render(<BarraMontada inicial={inicial} view="kanban" boardMode="HIERARCHICAL" density="compact" />)
    expect(badge()).toBe('1')
    expect(resumoCompacto()!.textContent).toBe('2')
  })

  // No celular (< sm) o rótulo visível some com display: none; o nome acessível e o
  // tooltip não podem depender dele.
  test('botão Exibir tem nome acessível e tooltip próprios, independentes do rótulo visível', () => {
    render(<BarraMontada inicial={baseFilters} view="kanban" boardMode="HIERARCHICAL" density="comfortable" />)
    const exibir = screen.getByRole('button', { name: t('displayMenu') })
    expect(exibir.getAttribute('aria-label')).toBe(t('displayMenu'))
    expect(exibir.getAttribute('title')).toBe(t('displayMenu'))
  })
})
