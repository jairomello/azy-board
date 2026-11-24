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
