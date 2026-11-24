import { describe, expect, test } from 'bun:test'
import { normalizeActiveBoardFilters, removeActiveBoardFilter, type ActiveFilterKey, type ActiveFilterLabels, type ActiveFilterVisualContext } from './components/ActiveFilterChips'
import type { BoardFilterState } from './components/BoardFilters'
import { EMPTY_FILTER_VALUE } from './features/board/model/types'

const labels: ActiveFilterLabels = {
  filterLabel: 'Active filters', module: 'Module', sprint: 'Sprint', version: 'Version', squad: 'Squad', assignee: 'Assignee', author: 'Author',
  costCenter: 'Cost center', priority: 'Priority', status: 'Status', type: 'Type', tag: 'Tag', hideEmptyEpics: 'Hide empty epics', hideEmptyStories: 'Hide empty stories', showSubtasks: 'Show subtasks', storyDisplay: 'Stories', moduleViewMode: 'Modules',
  updated: 'Updated', updatedValues: { '3d': 'Last 3 days', 'current-sprint': 'Current sprint' },
  sprintEmpty: 'No sprint', versionEmpty: 'No version', assigneeEmpty: 'Unassigned', authorEmpty: 'No author', costCenterEmpty: 'No cost center',
  typeValues: { TASK: 'Task', BUG: 'Bug' }, priorityValues: { HIGH: 'High' }, statusValues: { DONE: 'Done' }, storyDisplayCards: 'as cards', moduleViewTabs: 'as tabs', enabled: 'enabled', remove: 'Remove filter',
}

const filters: BoardFilterState = {
  moduleId: 'module-1', sprintId: 'sprint-1', assigneeId: 'member-1', squadId: 'squad-1', types: ['TASK', 'BUG'], tagIds: ['tag-1', 'missing-tag'], versionId: 'version-1', priority: 'HIGH', status: 'DONE', authorId: 'member-2', costCenterId: 'cc-1', updatedWithin: '3d',
  hideEmptyEpics: true, hideEmptyStories: true, showSubtasks: true, storyDisplay: 'cards', moduleViewMode: 'tabs',
}

// Preferências de exibição: vivem no menu Exibir e nunca viram chip (P5/Q-5).
const DISPLAY_KEYS: ActiveFilterKey[] = ['hideEmptyEpics', 'hideEmptyStories', 'showSubtasks', 'storyDisplay', 'moduleViewMode']

const catalogs = {
  modules: [{ id: 'module-1', name: 'Payments' }], sprints: [{ id: 'sprint-1', name: 'Sprint 1' }], versions: [{ id: 'version-1', name: 'v1.0' }], squads: [{ id: 'squad-1', name: 'Platform' }],
  members: [{ userId: 'member-1', name: 'Ana' }, { userId: 'member-2', name: 'Bruno' }], tags: [{ id: 'tag-1', name: 'Urgent', color: '#f00' }], costCenters: [{ id: 'cc-1', code: 'ENG', description: 'Engineering' }],
}

describe('filtros ativos do Board', () => {
  test('não cria chips para o estado padrão e cria um por valor selecionado', () => {
    const defaults = { ...filters, moduleId: '', sprintId: '', assigneeId: '', squadId: '', types: [], tagIds: [], versionId: '', priority: '', status: '', authorId: '', costCenterId: '', updatedWithin: '', hideEmptyEpics: false, hideEmptyStories: false, showSubtasks: false, storyDisplay: 'lanes' as const, moduleViewMode: 'hierarchy' as const }
    expect(JSON.stringify(normalizeActiveBoardFilters(defaults, catalogs, labels))).toBe('[]')
    const active = normalizeActiveBoardFilters(filters, catalogs, labels)
    // P5/Q-5: mudou de propósito — chips só de filtro. Antes eram 18 (14 de
    // conteúdo + vazios de épico, subtasks, histórias como cards e módulos em
    // abas); as preferências de exibição saíram dos chips.
    expect(active.length).toBe(14)
    expect(active.some(item => DISPLAY_KEYS.includes(item.key))).toBe(false)
    expect(active.find(item => item.key === 'moduleId')?.valueLabel).toBe('Payments')
    expect(active.find(item => item.value === 'missing-tag')?.valueLabel).toBe('missing-tag')
  })

  test('cria um chip por status marcado e remove apenas o status clicado', () => {
    const multi = { ...filters, status: 'DONE,IN_PROGRESS' }
    const active = normalizeActiveBoardFilters(multi, catalogs, labels)
    const statusChips = active.filter(item => item.key === 'status')
    expect(statusChips.map(item => item.value)).toEqual(['DONE', 'IN_PROGRESS'])
    expect(removeActiveBoardFilter(multi, 'status', 'DONE').status).toBe('IN_PROGRESS')
    expect(removeActiveBoardFilter(multi, 'status', 'IN_PROGRESS').status).toBe('DONE')
    expect(removeActiveBoardFilter(multi, 'status').status).toBe('')
  })

  // P5/Q-5: mudou de propósito — chips só de filtro. Antes, com histórias como
  // cards, o chip "Stories: as cards" aparecia (e só o de histórias vazias sumia);
  // agora nenhum dos dois vira chip, em lanes ou em cards.
  test('representação de histórias e ocultação de histórias vazias não viram chip (cards ou lanes)', () => {
    for (const storyDisplay of ['cards', 'lanes'] as const) {
      const active = normalizeActiveBoardFilters({ ...filters, storyDisplay }, catalogs, labels)
      expect(active.some(item => item.key === 'hideEmptyStories')).toBe(false)
      expect(active.some(item => item.key === 'storyDisplay')).toBe(false)
      expect(active.some(item => item.valueLabel === 'as cards')).toBe(false)
    }
  })

  test('remove somente o campo ou valor selecionado', () => {
    const withoutType = removeActiveBoardFilter(filters, 'types', 'TASK')
    expect(JSON.stringify(withoutType.types)).toBe('["BUG"]')
    expect(JSON.stringify(withoutType.tagIds)).toBe(JSON.stringify(filters.tagIds))
    const withoutMiddle = removeActiveBoardFilter(withoutType, 'tagIds', 'missing-tag')
    expect(JSON.stringify(withoutMiddle.tagIds)).toBe('["tag-1"]')
    expect(withoutMiddle.moduleId).toBe(filters.moduleId)
    expect(removeActiveBoardFilter(filters, 'moduleId').moduleId).toBe('')
    expect(removeActiveBoardFilter(filters, 'storyDisplay').storyDisplay).toBe('lanes')
  })

  test('cria chip para filtro por valor vazio com o rótulo do estado vazio', () => {
    const empty = {
      ...filters,
      sprintId: EMPTY_FILTER_VALUE,
      versionId: EMPTY_FILTER_VALUE,
      assigneeId: EMPTY_FILTER_VALUE,
      authorId: EMPTY_FILTER_VALUE,
      costCenterId: EMPTY_FILTER_VALUE,
    }
    const active = normalizeActiveBoardFilters(empty, catalogs, labels)
    expect(active.find(item => item.key === 'sprintId')?.valueLabel).toBe('No sprint')
    expect(active.find(item => item.key === 'versionId')?.valueLabel).toBe('No version')
    expect(active.find(item => item.key === 'assigneeId')?.valueLabel).toBe('Unassigned')
    expect(active.find(item => item.key === 'authorId')?.valueLabel).toBe('No author')
    expect(active.find(item => item.key === 'costCenterId')?.valueLabel).toBe('No cost center')
  })

  test('remove o filtro por valor vazio restaurando o estado neutro', () => {
    const empty = { ...filters, sprintId: EMPTY_FILTER_VALUE }
    expect(removeActiveBoardFilter(empty, 'sprintId').sprintId).toBe('')
  })
})

// P5/Q-5 — chips só de filtro: as 5 preferências de exibição não geram chip em
// nenhuma visão nem modo de projeto; todos os filtros de conteúdo continuam gerando.
describe('P5/Q-5 — chips só de filtro de conteúdo', () => {
  const neutros: BoardFilterState = {
    moduleId: '', sprintId: '', assigneeId: '', squadId: '', types: [], tagIds: [], versionId: '', priority: '', status: '', authorId: '', costCenterId: '', updatedWithin: '',
    hideEmptyEpics: false, hideEmptyStories: false, showSubtasks: false, storyDisplay: 'lanes', moduleViewMode: 'hierarchy',
  }

  // Cada preferência fora do padrão, isolada (com histórias em lanes, que era a
  // condição em que "histórias vazias" virava chip) e também a combinação de todas.
  const preferencias: Array<[string, Partial<BoardFilterState>]> = [
    ['hideEmptyEpics', { hideEmptyEpics: true }],
    ['hideEmptyStories', { hideEmptyStories: true, storyDisplay: 'lanes' }],
    ['showSubtasks', { showSubtasks: true }],
    ['storyDisplay=cards', { storyDisplay: 'cards' }],
    ['moduleViewMode=tabs', { moduleViewMode: 'tabs' }],
    ['todas juntas', { hideEmptyEpics: true, hideEmptyStories: true, showSubtasks: true, storyDisplay: 'cards', moduleViewMode: 'tabs' }],
  ]

  // Contextos em que o código antigo gerava chip para alguma preferência.
  const contextos: Array<[string, ActiveFilterVisualContext | undefined]> = [
    ['sem contexto', undefined],
    ['Board hierárquico', { view: 'kanban', isSimpleBoard: false }],
    ['Árvore hierárquica', { view: 'tree', isSimpleBoard: false }],
    ['Board simples', { view: 'kanban', isSimpleBoard: true }],
    ['Árvore simples', { view: 'tree', isSimpleBoard: true }],
  ]

  for (const [nome, parcial] of preferencias) {
    for (const [contexto, visualContext] of contextos) {
      test(`preferência ${nome} não gera chip (${contexto})`, () => {
        const active = normalizeActiveBoardFilters({ ...neutros, ...parcial }, catalogs, labels, visualContext)
        expect(active).toEqual([])
      })
    }
  }

  // Um caso por filtro de conteúdo: o valor e quantos chips ele gera.
  const conteudo: Array<[ActiveFilterKey, Partial<BoardFilterState>, number]> = [
    ['moduleId', { moduleId: 'module-1' }, 1],
    ['sprintId', { sprintId: 'sprint-1' }, 1],
    ['versionId', { versionId: 'version-1' }, 1],
    ['squadId', { squadId: 'squad-1' }, 1],
    ['assigneeId', { assigneeId: 'member-1' }, 1],
    ['authorId', { authorId: 'member-2' }, 1],
    ['costCenterId', { costCenterId: 'cc-1' }, 1],
    ['priority', { priority: 'HIGH' }, 1],
    ['status', { status: 'DONE,IN_PROGRESS' }, 2],
    ['types', { types: ['TASK', 'BUG'] }, 2],
    ['tagIds', { tagIds: ['tag-1'] }, 1],
    ['updatedWithin', { updatedWithin: '3d' }, 1],
  ]

  for (const [chave, parcial, quantos] of conteudo) {
    for (const [contexto, visualContext] of contextos) {
      test(`filtro de conteúdo ${chave} gera ${quantos} chip(s) (${contexto}), com ou sem preferências ligadas`, () => {
        const soFiltro = normalizeActiveBoardFilters({ ...neutros, ...parcial }, catalogs, labels, visualContext)
        expect(soFiltro.map(item => item.key)).toEqual(Array.from({ length: quantos }, () => chave))
        // Ligar todas as preferências não acrescenta nem tira chip.
        const comPreferencias = normalizeActiveBoardFilters(
          { ...neutros, ...parcial, hideEmptyEpics: true, hideEmptyStories: true, showSubtasks: true, storyDisplay: 'cards', moduleViewMode: 'tabs' },
          catalogs, labels, visualContext,
        )
        expect(comPreferencias).toEqual(soFiltro)
      })
    }
  }

  test('com todos os filtros de conteúdo e todas as preferências: só chips de conteúdo, em qualquer contexto', () => {
    for (const [, visualContext] of contextos) {
      const active = normalizeActiveBoardFilters(filters, catalogs, labels, visualContext)
      expect(active).toHaveLength(14)
      expect(new Set(active.map(item => item.key))).toEqual(new Set<ActiveFilterKey>(conteudo.map(([chave]) => chave)))
    }
  })
})
