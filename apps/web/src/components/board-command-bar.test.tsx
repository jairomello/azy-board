import { screen } from '../test/setup'
import { beforeEach, describe, expect, test } from 'bun:test'
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '../i18n'
import { BoardCommandBar } from './BoardCommandBar'
import type { BoardFilterState } from './BoardFilters'

const baseFilters: BoardFilterState = {
  moduleId: '', sprintId: '', assigneeId: '', types: [], tagIds: [], versionId: '', priority: '', status: '',
  authorId: '', costCenterId: '', updatedWithin: '', hideEmptyEpics: false, hideEmptyStories: false, squadId: '',
  showSubtasks: false, storyDisplay: 'lanes', moduleViewMode: 'hierarchy',
}

function renderBar(filters: BoardFilterState, onFiltersChange: (next: BoardFilterState) => void, view: 'kanban' | 'unified' | 'tree' = 'tree', onViewChange: (next: 'kanban' | 'unified' | 'tree') => void = () => {}) {
  render(
    <BoardCommandBar
      view={view}
      onViewChange={onViewChange}
      density="comfortable"
      onDensityChange={() => {}}
      modules={[]}
      boardMode="HIERARCHICAL"
      sprints={[]}
      members={[]}
      squads={[]}
      tags={[]}
      versions={[]}
      costCenters={[]}
      filters={filters}
      onFiltersChange={onFiltersChange}
      onExpandAll={() => {}}
      onCollapseAll={() => {}}
      onOpenArchived={() => {}}
      onCreate={() => {}}
    />,
  )
}

describe('BoardCommandBar — três visualizações do board', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('pt-BR')
  })

  test('oferece Board, Unificado e Árvore, sem substituir o Kanban existente', async () => {
    const user = userEvent.setup()
    const views: string[] = []
    renderBar(baseFilters, () => {}, 'kanban', next => views.push(next))

    expect(screen.getByRole('button', { name: 'Board' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Unificado' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Árvore' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Unificado' }))
    expect(views).toEqual(['unified'])
  })
})

describe('BoardCommandBar — Exibir em todas as visualizações', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('pt-BR')
  })

  // P5: o botão "Opções" passou a se chamar "Exibir"; o painel continua na árvore.
  test('mantém o painel Exibir disponível na árvore', async () => {
    const user = userEvent.setup()
    renderBar(baseFilters, () => {}, 'tree')
    const botao = await screen.findByRole('button', { name: 'Exibir' })
    expect(screen.queryByRole('button', { name: 'Opções' })).toBeNull()

    await user.click(botao)
    expect(botao).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByTestId('board-display-menu')).toBeInTheDocument()
  })
})

describe('BoardCommandBar — limpar filtro sempre visível quando há filtro aplicado', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('pt-BR')
  })

  test('mostra o botão de limpar fora do popover quando existe filtro ativo', async () => {
    renderBar({ ...baseFilters, status: 'IN_PROGRESS' }, () => {})
    // O botão de filtros já mostra o contador; o limpar precisa estar visível sem abrir o menu.
    expect(await screen.findByRole('button', { name: 'Limpar filtros' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Limpar filtros' }).textContent).toContain('1')
  })

  test('não mostra o limpar quando não há filtro ativo', async () => {
    renderBar(baseFilters, () => {})
    await screen.findByRole('button', { name: 'Filtros' })
    expect(screen.queryByRole('button', { name: 'Limpar filtros' })).not.toBeInTheDocument()
  })

  test('limpar zera os filtros de população e preserva as preferências de exibição', async () => {
    const user = userEvent.setup()
    const changes: BoardFilterState[] = []
    renderBar({ ...baseFilters, status: 'DONE', priority: 'HIGH', showSubtasks: true, storyDisplay: 'cards' }, next => changes.push(next))

    await user.click(await screen.findByRole('button', { name: 'Limpar filtros' }))

    const limpo = changes[changes.length - 1]!
    expect(limpo.status).toBe('')
    expect(limpo.priority).toBe('')
    expect(limpo.showSubtasks).toBe(true)
    expect(limpo.storyDisplay).toBe('cards')
  })
})
