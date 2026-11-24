// P6: mudou de propósito — um chip por CAMPO (não mais por valor). Clicar no
// chip abre o popover no nível 2 daquele campo; o × remove o campo inteiro; ao
// fim da linha ficam "+ Filtro" e "Limpar tudo". Os rótulos vêm do i18n (antes
// chegavam prontos por prop).
import { screen } from '../test/setup'
import { beforeEach, describe, expect, test } from 'bun:test'
import { render, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '../i18n'
import type { BoardFilterState } from './BoardFilters'
import { EMPTY_FILTER_VALUE } from '../features/board/model/types'
import { ActiveFilterChips, type ActiveFilterCatalogs } from './ActiveFilterChips'
import type { FilterFieldKey } from './boardFilterFields'

const t = (key: string, options?: Record<string, unknown>) => i18n.t(key, { ns: 'board', ...options })

const filters: BoardFilterState = {
  moduleId: 'module-1', sprintId: '', assigneeId: '', squadId: '', types: ['TASK'], tagIds: [], versionId: '', priority: '', status: '', authorId: '', costCenterId: '', updatedWithin: '',
  hideEmptyEpics: false, hideEmptyStories: false, showSubtasks: false, storyDisplay: 'lanes', moduleViewMode: 'hierarchy',
}

const catalogs: ActiveFilterCatalogs = {
  modules: [{ id: 'module-1', name: 'Pagamentos' }], sprints: [], versions: [], squads: [], members: [], tags: [], costCenters: [],
}

const noop = () => {}

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
})

describe('ActiveFilterChips', () => {
  test('exibe o nome da pessoa em duas partes e o completo no tooltip (T76)', () => {
    const withMember: ActiveFilterCatalogs = {
      ...catalogs,
      members: [{ userId: 'user-1', name: 'Thiago Corrêa Simas de Melo Porto' }],
    }
    render(
      <ActiveFilterChips
        filters={{ ...filters, moduleId: '', types: [], assigneeId: 'user-1' }}
        catalogs={withMember}
        onRemove={noop}
      />,
    )

    // O chip mostra duas partes; o tooltip e o rótulo acessível mantêm o nome completo.
    expect(screen.getByText('Thiago Porto')).toBeInTheDocument()
    expect(screen.getByTitle(`${t('filterAssignee')}: Thiago Corrêa Simas de Melo Porto`)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: `${t('removeFilter')}: ${t('filterAssignee')} Thiago Corrêa Simas de Melo Porto` })).toBeInTheDocument()
  })

  test('não renderiza a linha quando não há filtros ativos', () => {
    const { container } = render(
      <ActiveFilterChips filters={{ ...filters, moduleId: '', types: [] }} catalogs={catalogs} onRemove={noop} onAdd={noop} onClearAll={noop} />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  test('expõe os chips como lista acessível, um item por campo', () => {
    render(<ActiveFilterChips filters={{ ...filters, types: ['TASK', 'BUG'] }} catalogs={catalogs} onRemove={noop} />)

    expect(screen.getByRole('list', { name: t('activeFilters') })).toBeInTheDocument()
    // P6: mudou de propósito — eram 3 (módulo + um por tipo); agora 2 campos.
    const itens = screen.getAllByRole('listitem')
    expect(itens).toHaveLength(2)
    expect(screen.getByText('Pagamentos')).toBeInTheDocument()
    expect(itens[1]!.textContent).toBe(`${t('filterType')}: ${t('typeTask')}, ${t('typeBug')}`)
  })

  test('o × remove o campo inteiro (chave do campo)', async () => {
    const user = userEvent.setup()
    const removidos: FilterFieldKey[] = []
    render(<ActiveFilterChips filters={{ ...filters, status: 'IN_PROGRESS,BLOCKED' }} catalogs={catalogs} onRemove={key => removidos.push(key)} />)

    await user.click(screen.getByRole('button', { name: `${t('removeFilter')}: ${t('filterModule')} Pagamentos` }))
    await user.click(screen.getByRole('button', { name: `${t('removeFilter')}: ${t('filterStatus')} ${t('statusInProgress')}, ${t('statusBlocked')}` }))

    expect(removidos).toEqual(['moduleId', 'status'])
  })

  test('clicar no chip pede para editar aquele campo (abre o nível 2) e indica qual está aberto', async () => {
    const user = userEvent.setup()
    const editados: FilterFieldKey[] = []
    const { rerender } = render(<ActiveFilterChips filters={filters} catalogs={catalogs} onRemove={noop} onEdit={key => editados.push(key)} />)

    const chipModulo = screen.getByRole('button', { name: `${t('filterEdit')}: ${t('filterModule')} Pagamentos` })
    expect(chipModulo).toHaveAttribute('aria-haspopup', 'dialog')
    expect(chipModulo).toHaveAttribute('aria-expanded', 'false')
    // Marcado como gatilho: o mousedown nele não conta como "clique fora" do popover.
    expect(chipModulo).toHaveAttribute('data-board-filter-trigger')
    await user.click(chipModulo)
    expect(editados).toEqual(['moduleId'])

    rerender(<ActiveFilterChips filters={filters} catalogs={catalogs} onRemove={noop} onEdit={noop} editingField="moduleId" />)
    expect(screen.getByRole('button', { name: `${t('filterEdit')}: ${t('filterModule')} Pagamentos` })).toHaveAttribute('aria-expanded', 'true')
  })

  test('com muitos valores o chip mostra "N selecionados" e a lista completa no título', () => {
    render(<ActiveFilterChips filters={{ ...filters, moduleId: '', types: [], status: 'NOT_STARTED,IN_PROGRESS,IN_HOMOLOGATION,BLOCKED' }} catalogs={catalogs} onRemove={noop} />)
    const item = screen.getByRole('listitem')
    expect(item.textContent).toBe(`${t('filterStatus')}: ${t('filterNSelected', { count: 4 })}`)
    expect(screen.getByTitle(`${t('filterStatus')}: ${t('statusNotStarted')}, ${t('statusInProgress')}, ${t('statusInHomologation')}, ${t('statusBlocked')}`)).toBeInTheDocument()
  })

  test('ao fim da linha, "+ Filtro" (abre o nível 1) e "Limpar tudo", fora da lista de chips', async () => {
    const user = userEvent.setup()
    const chamadas: string[] = []
    render(<ActiveFilterChips filters={filters} catalogs={catalogs} onRemove={noop} onAdd={() => chamadas.push('add')} onClearAll={() => chamadas.push('clear')} />)

    const adicionar = screen.getByRole('button', { name: t('filterAdd') })
    const limpar = screen.getByRole('button', { name: t('filterClearAll') })
    expect(adicionar).toHaveAttribute('data-board-filter-trigger')
    expect(within(screen.getByRole('list', { name: t('activeFilters') })).queryByRole('button', { name: t('filterAdd') })).toBeNull()
    await user.click(adicionar)
    await user.click(limpar)
    expect(chamadas).toEqual(['add', 'clear'])
  })

  test('exibe chip de valor vazio com rótulo do estado vazio', () => {
    render(
      <ActiveFilterChips
        filters={{ ...filters, moduleId: '', types: [], sprintId: EMPTY_FILTER_VALUE }}
        catalogs={catalogs}
        onRemove={noop}
      />,
    )

    expect(screen.getByText(t('noSprint'))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: `${t('removeFilter')}: ${t('filterSprint')} ${t('noSprint')}` })).toBeInTheDocument()
  })
})
