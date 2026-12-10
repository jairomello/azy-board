import { describe, expect, test } from 'bun:test'
import { normalizeActiveBoardFilters, type ActiveFilterLabels } from './components/ActiveFilterChips'
import type { BoardFilterState } from './components/BoardFilters'
import { clearFilterField, toggleFilterValue, type FilterFieldKey } from './components/boardFilterFields'
import { EMPTY_FILTER_VALUE } from './features/board/model/types'

const labels: ActiveFilterLabels = {
  fields: {
    squadId: 'Squad', moduleId: 'Module', sprintId: 'Sprint', assigneeId: 'Assignee', versionId: 'Version', priority: 'Priority',
    authorId: 'Author', costCenterId: 'Cost center', updatedWithin: 'Updated', status: 'Status', types: 'Type', tagIds: 'Tags',
  },
  empty: { sprintId: 'No sprint', versionId: 'No version', assigneeId: 'Unassigned', authorId: 'No author', costCenterId: 'No cost center' },
  noCatalog: { sprintId: 'No sprints', versionId: 'No versions', costCenterId: 'No cost centers' },
  priorityValues: { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High', CRITICAL: 'Critical' },
  statusValues: { NOT_STARTED: 'Not started', PLANNED: 'Planned', IN_PROGRESS: 'In progress', IN_HOMOLOGATION: 'In homologation', BLOCKED: 'Blocked', DONE: 'Done', CANCELLED: 'Cancelled' },
  typeValues: { TASK: 'Task', BUG: 'Bug' },
  updatedValues: { '1d': 'Last day', '2d': 'Last 2 days', '3d': 'Last 3 days', '5d': 'Last 5 days', '1w': 'Last week', 'current-sprint': 'Current sprint', '1m': 'Last month' },
  manySelected: count => `${count} selected`,
}

const filters: BoardFilterState = {
  moduleId: 'module-1', sprintId: 'sprint-1', assigneeId: 'member-1', squadId: 'squad-1', types: ['TASK', 'BUG'], tagIds: ['tag-1', 'missing-tag'], versionId: 'version-1', priority: 'HIGH', status: 'DONE', authorId: 'member-2', costCenterId: 'cc-1', updatedWithin: '3d',
  hideEmptyEpics: true, hideEmptyStories: true, showSubtasks: true, storyDisplay: 'cards', moduleViewMode: 'tabs',
}

const catalogs = {
  modules: [{ id: 'module-1', name: 'Payments' }], sprints: [{ id: 'sprint-1', name: 'Sprint 1' }], versions: [{ id: 'version-1', name: 'v1.0' }], squads: [{ id: 'squad-1', name: 'Platform' }],
  members: [{ userId: 'member-1', name: 'Ana' }, { userId: 'member-2', name: 'Bruno' }], tags: [{ id: 'tag-1', name: 'Urgent', color: '#f00' }], costCenters: [{ id: 'cc-1', code: 'ENG', description: 'Engineering' }],
}

describe('filtros ativos do Board', () => {
  test('não cria chips para o estado padrão e cria um por CAMPO com valor', () => {
    const defaults = { ...filters, moduleId: '', sprintId: '', assigneeId: '', squadId: '', types: [], tagIds: [], versionId: '', priority: '', status: '', authorId: '', costCenterId: '', updatedWithin: '', hideEmptyEpics: false, hideEmptyStories: false, showSubtasks: false, storyDisplay: 'lanes' as const, moduleViewMode: 'hierarchy' as const }
    expect(JSON.stringify(normalizeActiveBoardFilters(defaults, catalogs, labels))).toBe('[]')
    const active = normalizeActiveBoardFilters(filters, catalogs, labels)
    // P6: mudou de propósito — um chip por campo. Antes eram 14 (tipos e tags
    // geravam um chip por valor); agora são os 12 campos de conteúdo.
    expect(active.length).toBe(12)
    expect(active.find(item => item.key === 'moduleId')?.valueLabel).toBe('Payments')
    // Valor fora do catálogo continua legível pelo próprio id.
    expect(active.find(item => item.key === 'tagIds')?.valueLabel).toBe('Urgent, missing-tag')
    expect(active.find(item => item.key === 'tagIds')?.values).toEqual(['tag-1', 'missing-tag'])
  })

  test('status múltiplo vira UM chip com os valores; o × remove o campo e o popover desmarca um valor só', () => {
    const multi = { ...filters, status: 'DONE,IN_PROGRESS' }
    const active = normalizeActiveBoardFilters(multi, catalogs, labels)
    const statusChips = active.filter(item => item.key === 'status')
    // P6: mudou de propósito — antes um chip por status (DONE e IN_PROGRESS).
    expect(statusChips).toHaveLength(1)
    expect(statusChips[0]!.values).toEqual(['DONE', 'IN_PROGRESS'])
    expect(statusChips[0]!.valueLabel).toBe('Done, In progress')
    // Remover um status só continua possível (pelo nível 2 do popover).
    expect(toggleFilterValue(multi, 'status', 'DONE').status).toBe('IN_PROGRESS')
    expect(toggleFilterValue(multi, 'status', 'IN_PROGRESS').status).toBe('DONE')
    // O × do chip remove o campo inteiro.
    expect(clearFilterField(multi, 'status').status).toBe('')
  })

  test('com muitos valores o chip resume em "N selecionados" e guarda a lista completa no título', () => {
    const muitos = { ...filters, status: 'NOT_STARTED,IN_PROGRESS,IN_HOMOLOGATION,BLOCKED' }
    const chip = normalizeActiveBoardFilters(muitos, catalogs, labels).find(item => item.key === 'status')!
    expect(chip.valueLabel).toBe('4 selected')
    expect(chip.valueTitle).toBe('Not started, In progress, In homologation, Blocked')
    // Poucos valores curtos: mostra a lista.
    const dois = normalizeActiveBoardFilters({ ...filters, types: ['TASK', 'BUG'] }, catalogs, labels).find(item => item.key === 'types')!
    expect(dois.valueLabel).toBe('Task, Bug')
  })

  test('representação de histórias e ocultação de histórias vazias não viram chip (cards ou lanes)', () => {
    for (const storyDisplay of ['cards', 'lanes'] as const) {
      const active = normalizeActiveBoardFilters({ ...filters, storyDisplay }, catalogs, labels)
      expect(active.some(item => (item.key as string) === 'hideEmptyStories')).toBe(false)
      expect(active.some(item => (item.key as string) === 'storyDisplay')).toBe(false)
      expect(active.some(item => item.valueLabel === 'as cards')).toBe(false)
    }
  })

  test('remover um campo limpa só ele', () => {
    const withoutType = clearFilterField(filters, 'types')
    expect(JSON.stringify(withoutType.types)).toBe('[]')
    expect(JSON.stringify(withoutType.tagIds)).toBe(JSON.stringify(filters.tagIds))
    const withoutTags = clearFilterField(withoutType, 'tagIds')
    expect(JSON.stringify(withoutTags.tagIds)).toBe('[]')
    expect(withoutTags.moduleId).toBe(filters.moduleId)
    expect(clearFilterField(filters, 'moduleId').moduleId).toBe('')
    // Preferências de exibição ficam como estavam.
    expect(clearFilterField(filters, 'moduleId').storyDisplay).toBe('cards')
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
    expect(clearFilterField(empty, 'sprintId').sprintId).toBe('')
  })
})

// P5/Q-5 — chips só de filtro: as 5 preferências de exibição não geram chip;
// todos os filtros de conteúdo continuam gerando.
// P6: mudou de propósito — o contexto visual (visão/modo do projeto) era um
// parâmetro ignorado desde o P5 e saiu da assinatura; a proteção continua
// valendo para cada preferência isolada e para todas juntas.
describe('P5/Q-5 — chips só de filtro de conteúdo', () => {
  const neutros: BoardFilterState = {
    moduleId: '', sprintId: '', assigneeId: '', squadId: '', types: [], tagIds: [], versionId: '', priority: '', status: '', authorId: '', costCenterId: '', updatedWithin: '',
    hideEmptyEpics: false, hideEmptyStories: false, showSubtasks: false, storyDisplay: 'lanes', moduleViewMode: 'hierarchy',
  }

  const preferencias: Array<[string, Partial<BoardFilterState>]> = [
    ['hideEmptyEpics', { hideEmptyEpics: true }],
    ['hideEmptyStories', { hideEmptyStories: true, storyDisplay: 'lanes' }],
    ['showSubtasks', { showSubtasks: true }],
    ['storyDisplay=cards', { storyDisplay: 'cards' }],
    ['moduleViewMode=tabs', { moduleViewMode: 'tabs' }],
    ['todas juntas', { hideEmptyEpics: true, hideEmptyStories: true, showSubtasks: true, storyDisplay: 'cards', moduleViewMode: 'tabs' }],
  ]

  for (const [nome, parcial] of preferencias) {
    test(`preferência ${nome} não gera chip`, () => {
      expect(normalizeActiveBoardFilters({ ...neutros, ...parcial }, catalogs, labels)).toEqual([])
    })
  }

  // Um caso por filtro de conteúdo. P6: mudou de propósito — status e tipos
  // com dois valores geravam 2 chips; agora todo campo gera exatamente 1.
  const conteudo: Array<[FilterFieldKey, Partial<BoardFilterState>]> = [
    ['moduleId', { moduleId: 'module-1' }],
    ['sprintId', { sprintId: 'sprint-1' }],
    ['versionId', { versionId: 'version-1' }],
    ['squadId', { squadId: 'squad-1' }],
    ['assigneeId', { assigneeId: 'member-1' }],
    ['authorId', { authorId: 'member-2' }],
    ['costCenterId', { costCenterId: 'cc-1' }],
    ['priority', { priority: 'HIGH' }],
    ['status', { status: 'DONE,IN_PROGRESS' }],
    ['types', { types: ['TASK', 'BUG'] }],
    ['tagIds', { tagIds: ['tag-1'] }],
    ['updatedWithin', { updatedWithin: '3d' }],
  ]

  for (const [chave, parcial] of conteudo) {
    test(`filtro de conteúdo ${chave} gera 1 chip, com ou sem preferências ligadas`, () => {
      const soFiltro = normalizeActiveBoardFilters({ ...neutros, ...parcial }, catalogs, labels)
      expect(soFiltro.map(item => item.key)).toEqual([chave])
      const comPreferencias = normalizeActiveBoardFilters(
        { ...neutros, ...parcial, hideEmptyEpics: true, hideEmptyStories: true, showSubtasks: true, storyDisplay: 'cards', moduleViewMode: 'tabs' },
        catalogs, labels,
      )
      expect(comPreferencias).toEqual(soFiltro)
    })
  }

  test('com todos os filtros de conteúdo e todas as preferências: só chips de conteúdo, um por campo, na ordem do popover', () => {
    const active = normalizeActiveBoardFilters(filters, catalogs, labels)
    expect(active.map(item => item.key)).toEqual(['squadId', 'moduleId', 'sprintId', 'assigneeId', 'versionId', 'priority', 'authorId', 'costCenterId', 'updatedWithin', 'status', 'types', 'tagIds'])
    expect(new Set(active.map(item => item.key))).toEqual(new Set<FilterFieldKey>(conteudo.map(([chave]) => chave)))
  })
})
