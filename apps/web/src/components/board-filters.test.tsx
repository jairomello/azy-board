// P6: mudou de propósito — o componente `BoardFilters` (selects, caixas e
// botões, com as seções "filters"/"options") foi substituído pelo popover em
// dois níveis da BoardCommandBar. Os testes de filtro foram trazidos para o
// novo caminho com as mesmas asserções de efeito. Os da seção "options" (abas
// de módulo, controles por visão na Árvore e no Unificado, seção de opções sem
// filtros) já tinham equivalente no menu Exibir desde o P5 e saíram daqui:
// ver `board-display-menu.test.tsx` (Módulos: segmentado Hierarquia/Abas;
// A5-12 por visão) e `board-command-bar-caracterizacao.test.tsx` (A3-03: o
// popover Filtros não tem nenhum controle de exibição).
import { screen } from '../test/setup'
import { beforeEach, describe, expect, test } from 'bun:test'
import { fireEvent, render, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type ComponentProps } from 'react'
import i18n from '../i18n'
import type { BoardFilterState } from './BoardFilters'
import { BoardCommandBar } from './BoardCommandBar'
import { EMPTY_FILTER_VALUE } from '../features/board/model/types'

const t = (key: string, options?: Record<string, unknown>) => i18n.t(key, { ns: 'board', ...options })

const baseFilters: BoardFilterState = {
  moduleId: '', sprintId: '', assigneeId: '', types: [], tagIds: [], versionId: '', priority: '', status: '',
  authorId: '', costCenterId: '', updatedWithin: '', hideEmptyEpics: false, hideEmptyStories: false, squadId: '', showSubtasks: false,
  storyDisplay: 'lanes', moduleViewMode: 'hierarchy',
}

type BarProps = ComponentProps<typeof BoardCommandBar>
const noop = () => {}

function Barra({ inicial, mudancas, extra }: { inicial: BoardFilterState; mudancas: BoardFilterState[]; extra: Partial<BarProps> }) {
  const [filters, setFilters] = useState(inicial)
  return (
    <BoardCommandBar
      view="kanban" onViewChange={noop} density="comfortable" onDensityChange={noop} boardMode="HIERARCHICAL"
      modules={[{ id: 'module-1', name: 'Pagamentos' }]}
      sprints={[{ id: 'sprint-1', name: 'Sprint 1', status: 'OPEN' }]}
      members={[{ userId: 'user-1', name: 'Ana' }]}
      tags={[{ id: 'tag-1', name: 'Urgente', color: '#f00' }]}
      versions={[{ id: 'version-1', name: 'v1' }]}
      costCenters={[{ id: 'cc-1', code: 'CC1', description: null, sortOrder: 0 }]}
      squads={[{ id: 'squad-1', name: 'Squad A' }]}
      onExpandAll={noop} onCollapseAll={noop} onOpenArchived={noop} onCreate={noop}
      {...extra}
      filters={filters}
      onFiltersChange={next => { mudancas.push(next); setFilters(next) }}
    />
  )
}

function renderFilters(overrides: Partial<BoardFilterState> = {}, extra: Partial<BarProps> = {}) {
  const mudancas: BoardFilterState[] = []
  render(<Barra inicial={{ ...baseFilters, ...overrides }} mudancas={mudancas} extra={extra} />)
  fireEvent.click(screen.getByRole('button', { name: /^Filtros/ }))
  return { mudancas, ultima: () => mudancas[mudancas.length - 1] }
}

const popover = () => within(screen.getByTestId('board-filter-popover'))
const abrirCampo = (campo: string) => fireEvent.click(popover().getAllByRole('option').find(option => option.getAttribute('data-field') === campo)!)
const valor = (rotulo: string) => popover().getByRole('option', { name: (nome: string) => nome === rotulo || nome.startsWith(`${rotulo}, `) })

describe('Filtros do board (popover em dois níveis, DOM por papel/rótulo)', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('pt-BR')
  })

  test('filtra por módulo pelo campo Módulo', async () => {
    const user = userEvent.setup()
    const { ultima } = renderFilters()
    abrirCampo('moduleId')
    await user.click(valor('Pagamentos'))
    expect(ultima()?.moduleId).toBe('module-1')
  })

  test('filtra por sprint vazia pelo valor sentinela', async () => {
    const user = userEvent.setup()
    const { ultima } = renderFilters()
    abrirCampo('sprintId')
    await user.click(valor(t('noSprint')))
    expect(ultima()?.sprintId).toBe(EMPTY_FILTER_VALUE)
  })

  test('alterna filtro de tipo por opção acessível', async () => {
    const user = userEvent.setup()
    const { ultima } = renderFilters()
    abrirCampo('types')
    await user.click(valor(t('typeTask')))
    expect(ultima()?.types).toEqual(['TASK'])
  })

  test('alterna status por caixa e permite múltiplos valores', async () => {
    const user = userEvent.setup()
    const { ultima } = renderFilters({ status: 'IN_PROGRESS' })
    abrirCampo('status')

    expect(valor(t('statusInProgress'))).toHaveAttribute('aria-selected', 'true')
    expect(valor(t('statusDone'))).toHaveAttribute('aria-selected', 'false')

    await user.click(valor(t('statusDone')))

    expect(ultima()?.status).toBe('IN_PROGRESS,DONE')
  })

  test('desmarca apenas o status clicado', async () => {
    const user = userEvent.setup()
    const { ultima } = renderFilters({ status: 'IN_PROGRESS,DONE' })
    abrirCampo('status')

    await user.click(valor(t('statusDone')))

    expect(ultima()?.status).toBe('IN_PROGRESS')
  })

  // P6: mudou de propósito — antes as caixas de status quebravam linha dentro
  // do próprio grupo; agora são as linhas de uma lista (vários valores), na
  // ordem do fluxo, todas na mesma lista.
  test('as opções de status ficam juntas, na ordem do fluxo, numa lista de vários valores', () => {
    renderFilters()
    abrirCampo('status')
    const lista = popover().getByRole('listbox')
    expect(lista).toHaveAttribute('aria-multiselectable', 'true')
    expect(within(lista).getAllByRole('option').map(option => option.getAttribute('data-value')))
      .toEqual(['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IN_HOMOLOGATION', 'BLOCKED', 'DONE', 'CANCELLED'])
  })

  test('filtra por janela de última alteração', async () => {
    const user = userEvent.setup()
    const { ultima } = renderFilters()
    abrirCampo('updatedWithin')
    await user.click(valor(t('recent3d')))
    expect(ultima()?.updatedWithin).toBe('3d')
  })

  test('limpa os filtros de dados preservando subtasks, visão e modo de módulo', async () => {
    const user = userEvent.setup()
    const { ultima } = renderFilters({ moduleId: 'module-1', showSubtasks: true, storyDisplay: 'cards', moduleViewMode: 'tabs' })

    await user.click(popover().getByRole('button', { name: t('filterClearAll') }))

    expect(ultima()).toMatchObject({ moduleId: '', showSubtasks: true, storyDisplay: 'cards', moduleViewMode: 'tabs' })
  })

  test('não oferece limpar quando não há filtro ativo', () => {
    renderFilters()

    expect(popover().queryByRole('button', { name: t('filterClearAll') })).toBeNull()
    abrirCampo('priority')
    expect(popover().queryByRole('button', { name: t('clear') })).toBeNull()
  })

  test('todos os controles têm nome acessível, nos dois níveis', () => {
    renderFilters({ moduleId: 'module-1' })

    const verificar = () => {
      const controls = Array.from(screen.getByTestId('board-filter-popover').querySelectorAll('button, select, input, [role="button"], [role="option"]'))
      expect(controls.length).toBeGreaterThan(0)
      for (const control of controls) expect(control).toHaveAccessibleName()
    }
    verificar()
    abrirCampo('moduleId')
    verificar()
  })

  test('T61 — sem módulos disponíveis (nível oculto) o filtro de módulo não é exibido', () => {
    renderFilters({}, { modules: [], sprints: [], members: [], tags: [], versions: [], costCenters: [], squads: [] })
    expect(popover().getAllByRole('option').some(option => option.getAttribute('data-field') === 'moduleId')).toBe(false)
  })
})
