// P6 — modelo dos campos de filtro do popover em dois níveis. Prende a
// semântica de cada campo (um valor x vários valores, sentinela de vazio,
// status em CSV), a remoção/restauração de um campo inteiro (chip × e
// Desfazer) e o estado usado para contar os cards de cada valor.
import { describe, expect, test } from 'bun:test'
import type { BoardFilterState } from './BoardFilters'
import { countActiveBoardFilters } from './BoardFilters'
import {
  FILTER_FIELD_ORDER,
  activeFilterFields,
  buildFilterFields,
  clearFilterField,
  describeFilterField,
  filtersWithOnlyValue,
  isMultiValueField,
  restoreFilterField,
  restorePopulationFilters,
  selectedFilterValues,
  toggleFilterValue,
  type FilterFieldLabels,
} from './boardFilterFields'
import { EMPTY_FILTER_VALUE } from '../features/board/model/types'

const neutros: BoardFilterState = {
  moduleId: '', sprintId: '', assigneeId: '', types: [], tagIds: [], versionId: '', priority: '', status: '',
  authorId: '', costCenterId: '', updatedWithin: '', hideEmptyEpics: false, hideEmptyStories: false, squadId: '',
  showSubtasks: false, storyDisplay: 'lanes', moduleViewMode: 'hierarchy',
}

const labels: FilterFieldLabels = {
  fields: {
    squadId: 'Squad', moduleId: 'Módulo', sprintId: 'Sprint', assigneeId: 'Responsável', versionId: 'Versão', priority: 'Prioridade',
    authorId: 'Autor', costCenterId: 'Centro de custo', updatedWithin: 'Alterados', status: 'Status', types: 'Tipo', tagIds: 'Tags',
  },
  empty: { sprintId: 'Sem sprint', versionId: 'Sem versão', assigneeId: 'Não atribuído', authorId: 'Sem autor', costCenterId: 'Sem centro de custo' },
  noCatalog: { sprintId: 'Nenhuma sprint', versionId: 'Nenhuma versão', costCenterId: 'Nenhum centro de custo cadastrado' },
  priorityValues: { LOW: 'Baixa', MEDIUM: 'Média', HIGH: 'Alta', CRITICAL: 'Crítica' },
  statusValues: {
    NOT_STARTED: 'Não iniciada', PLANNED: 'Planejada', IN_PROGRESS: 'Em andamento', IN_HOMOLOGATION: 'Em homologação',
    BLOCKED: 'Bloqueada', DONE: 'Concluída', CANCELLED: 'Cancelada',
  },
  typeValues: { TASK: 'Task', BUG: 'Bug' },
  updatedValues: { '1d': 'Último dia', '2d': 'Últimos 2 dias', '3d': 'Últimos 3 dias', '5d': 'Últimos 5 dias', '1w': 'Última semana', 'current-sprint': 'Sprint atual', '1m': 'Último mês' },
}

const catalogos = {
  modules: [{ id: 'module-1', name: 'Pagamentos' }],
  sprints: [{ id: 'sprint-1', name: 'Sprint 1' }],
  versions: [{ id: 'version-1', name: 'v1' }],
  squads: [{ id: 'squad-1', name: 'Squad A' }],
  members: [{ userId: 'user-1', name: 'Ana Maria Souza' }],
  tags: [{ id: 'tag-1', name: 'Urgente', color: '#f00' }],
  costCenters: [{ id: 'cc-1', code: 'CC1', description: 'Operações' }, { id: 'cc-2', code: 'CC2', description: null }],
}

describe('P6 — semântica de cada campo', () => {
  test('campos de vários valores são só status, tipos e tags', () => {
    expect(FILTER_FIELD_ORDER.filter(isMultiValueField)).toEqual(['status', 'types', 'tagIds'])
  })

  test('valores selecionados: status vem do CSV (sem espaços nem vazios); listas como estão; escalares viram lista de um', () => {
    expect(selectedFilterValues({ ...neutros, status: 'IN_PROGRESS, BLOCKED,,' }, 'status')).toEqual(['IN_PROGRESS', 'BLOCKED'])
    expect(selectedFilterValues({ ...neutros, types: ['BUG', 'TASK'] }, 'types')).toEqual(['BUG', 'TASK'])
    expect(selectedFilterValues({ ...neutros, tagIds: ['t2'] }, 'tagIds')).toEqual(['t2'])
    expect(selectedFilterValues({ ...neutros, sprintId: EMPTY_FILTER_VALUE }, 'sprintId')).toEqual([EMPTY_FILTER_VALUE])
    expect(selectedFilterValues(neutros, 'priority')).toEqual([])
  })

  test('um valor: escolher outro substitui; escolher o mesmo desmarca (volta ao neutro)', () => {
    const alta = toggleFilterValue(neutros, 'priority', 'HIGH')
    expect(alta.priority).toBe('HIGH')
    expect(toggleFilterValue(alta, 'priority', 'LOW').priority).toBe('LOW')
    expect(toggleFilterValue(alta, 'priority', 'HIGH').priority).toBe('')
    // O sentinela de vazio é um valor como outro qualquer.
    const semSprint = toggleFilterValue(neutros, 'sprintId', EMPTY_FILTER_VALUE)
    expect(semSprint.sprintId).toBe(EMPTY_FILTER_VALUE)
    expect(toggleFilterValue(semSprint, 'sprintId', 'sprint-1').sprintId).toBe('sprint-1')
    expect(toggleFilterValue(semSprint, 'sprintId', EMPTY_FILTER_VALUE).sprintId).toBe('')
  })

  test('status: acumula no CSV na ordem do clique e desmarca só o clicado', () => {
    const um = toggleFilterValue(neutros, 'status', 'IN_PROGRESS')
    const dois = toggleFilterValue(um, 'status', 'DONE')
    expect(dois.status).toBe('IN_PROGRESS,DONE')
    expect(toggleFilterValue(dois, 'status', 'IN_PROGRESS').status).toBe('DONE')
    expect(toggleFilterValue(toggleFilterValue(dois, 'status', 'DONE'), 'status', 'IN_PROGRESS').status).toBe('')
  })

  test('tipos e tags: acumulam na ordem do clique e desmarcam só o clicado', () => {
    const tipos = toggleFilterValue(toggleFilterValue(neutros, 'types', 'BUG'), 'types', 'TASK')
    expect(tipos.types).toEqual(['BUG', 'TASK'])
    expect(toggleFilterValue(tipos, 'types', 'BUG').types).toEqual(['TASK'])
    const tags = toggleFilterValue(toggleFilterValue(neutros, 'tagIds', 't1'), 'tagIds', 't2')
    expect(tags.tagIds).toEqual(['t1', 't2'])
    expect(toggleFilterValue(tags, 'tagIds', 't2').tagIds).toEqual(['t1'])
  })

  test('alternar um campo não toca nos outros campos nem nas preferências de exibição', () => {
    const inicial: BoardFilterState = { ...neutros, priority: 'HIGH', showSubtasks: true, storyDisplay: 'cards', hideEmptyEpics: true }
    const proximo = toggleFilterValue(inicial, 'status', 'DONE')
    expect(proximo).toEqual({ ...inicial, status: 'DONE' })
    // Não muta o estado recebido.
    expect(inicial.status).toBe('')
  })
})

describe('P6 — remover e restaurar um campo inteiro (chip × e Desfazer)', () => {
  const cheio: BoardFilterState = {
    ...neutros, status: 'IN_PROGRESS,DONE', types: ['TASK'], tagIds: ['t1', 't2'], priority: 'HIGH', sprintId: EMPTY_FILTER_VALUE,
    showSubtasks: true, moduleViewMode: 'tabs',
  }

  test('limpar um campo zera só ele: listas viram [], escalares e status viram ""', () => {
    expect(clearFilterField(cheio, 'status')).toEqual({ ...cheio, status: '' })
    expect(clearFilterField(cheio, 'tagIds')).toEqual({ ...cheio, tagIds: [] })
    expect(clearFilterField(cheio, 'types')).toEqual({ ...cheio, types: [] })
    expect(clearFilterField(cheio, 'sprintId')).toEqual({ ...cheio, sprintId: '' })
  })

  test('restaurar devolve só aquele campo, por cima do estado atual', () => {
    const removido = clearFilterField(cheio, 'tagIds')
    const mexeuDepois = { ...removido, priority: 'LOW' }
    expect(restoreFilterField(mexeuDepois, 'tagIds', cheio)).toEqual({ ...mexeuDepois, tagIds: ['t1', 't2'] })
  })

  test('restaurar todos os filtros de população não desfaz preferências mudadas depois', () => {
    const limpo = { ...neutros, showSubtasks: false, storyDisplay: 'cards' as const }
    const restaurado = restorePopulationFilters(limpo, cheio)
    expect(restaurado.status).toBe('IN_PROGRESS,DONE')
    expect(restaurado.tagIds).toEqual(['t1', 't2'])
    expect(restaurado.sprintId).toBe(EMPTY_FILTER_VALUE)
    expect(restaurado.showSubtasks).toBe(false)
    expect(restaurado.storyDisplay).toBe('cards')
  })

  test('campos ativos seguem a ordem do popover e batem com o contador do botão Filtros', () => {
    expect(activeFilterFields(cheio)).toEqual(['sprintId', 'priority', 'status', 'types', 'tagIds'])
    expect(activeFilterFields(cheio).length).toBe(countActiveBoardFilters(cheio))
    expect(activeFilterFields(neutros)).toEqual([])
  })
})

describe('P6 — estado usado para contar os cards de cada valor', () => {
  const atual: BoardFilterState = { ...neutros, status: 'IN_PROGRESS,DONE', priority: 'HIGH', types: ['TASK', 'BUG'] }

  test('um valor: o valor no lugar do atual, demais campos como estão', () => {
    expect(filtersWithOnlyValue(atual, 'priority', 'LOW')).toEqual({ ...atual, priority: 'LOW' })
    expect(filtersWithOnlyValue(atual, 'sprintId', EMPTY_FILTER_VALUE)).toEqual({ ...atual, sprintId: EMPTY_FILTER_VALUE })
  })

  test('vários valores: só aquele valor no campo (não soma aos já marcados)', () => {
    expect(filtersWithOnlyValue(atual, 'status', 'BLOCKED')).toEqual({ ...atual, status: 'BLOCKED' })
    expect(filtersWithOnlyValue(atual, 'status', 'DONE')).toEqual({ ...atual, status: 'DONE' })
    expect(filtersWithOnlyValue(atual, 'types', 'BUG')).toEqual({ ...atual, types: ['BUG'] })
    expect(filtersWithOnlyValue(atual, 'tagIds', 't9')).toEqual({ ...atual, tagIds: ['t9'] })
  })
})

describe('P6 — campos oferecidos (mesmas regras do painel antigo)', () => {
  test('com catálogos completos: todos os campos, na ordem do painel antigo, com as opções e os sentinelas', () => {
    const campos = buildFilterFields(catalogos, labels)
    expect(campos.map(campo => campo.key)).toEqual(FILTER_FIELD_ORDER)
    const opcoes = (key: string) => campos.find(campo => campo.key === key)!.options
    expect(opcoes('sprintId')).toEqual([{ value: EMPTY_FILTER_VALUE, label: 'Sem sprint' }, { value: 'sprint-1', label: 'Sprint 1' }])
    expect(opcoes('assigneeId')).toEqual([{ value: EMPTY_FILTER_VALUE, label: 'Não atribuído' }, { value: 'user-1', label: 'Ana Maria Souza' }])
    expect(opcoes('authorId')).toEqual([{ value: EMPTY_FILTER_VALUE, label: 'Sem autor' }, { value: 'user-1', label: 'Ana Maria Souza' }])
    expect(opcoes('versionId')).toEqual([{ value: EMPTY_FILTER_VALUE, label: 'Sem versão' }, { value: 'version-1', label: 'v1' }])
    expect(opcoes('costCenterId')).toEqual([
      { value: EMPTY_FILTER_VALUE, label: 'Sem centro de custo' },
      { value: 'cc-1', label: 'CC1 - Operações' },
      { value: 'cc-2', label: 'CC2' },
    ])
    expect(opcoes('priority').map(option => option.value)).toEqual(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'])
    expect(opcoes('updatedWithin').map(option => option.value)).toEqual(['1d', '2d', '3d', '5d', '1w', 'current-sprint', '1m'])
    expect(opcoes('status').map(option => option.value)).toEqual(['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IN_HOMOLOGATION', 'BLOCKED', 'DONE', 'CANCELLED'])
    expect(opcoes('types')).toEqual([{ value: 'TASK', label: 'Task' }, { value: 'BUG', label: 'Bug' }])
    expect(opcoes('tagIds')).toEqual([{ value: 'tag-1', label: 'Urgente', color: '#f00' }])
    // Nenhum campo não anulável oferece o sentinela de vazio.
    for (const key of ['priority', 'status', 'types', 'updatedWithin', 'squadId', 'moduleId', 'tagIds']) {
      expect({ key, vazio: opcoes(key).some(option => option.value === EMPTY_FILTER_VALUE) }).toEqual({ key, vazio: false })
    }
  })

  test('sem catálogos: some squad, módulo, responsável, autor e tags; sprint, versão e centro ficam com o sentinela e o aviso neutro', () => {
    const campos = buildFilterFields({ modules: [], sprints: [], versions: [], squads: [], members: [], tags: [], costCenters: [] }, labels)
    expect(campos.map(campo => campo.key)).toEqual(['sprintId', 'versionId', 'priority', 'costCenterId', 'updatedWithin', 'status', 'types'])
    const campo = (key: string) => campos.find(item => item.key === key)!
    expect(campo('sprintId').options).toEqual([{ value: EMPTY_FILTER_VALUE, label: 'Sem sprint' }])
    expect(campo('sprintId').noCatalogHint).toBe('Nenhuma sprint')
    expect(campo('versionId').noCatalogHint).toBe('Nenhuma versão')
    expect(campo('costCenterId').options).toEqual([{ value: EMPTY_FILTER_VALUE, label: 'Sem centro de custo' }])
    // Refutação do P6: o nome do teste promete o aviso neutro também no centro de
    // custo (o select antigo tinha uma opção desabilitada quando não havia centros).
    expect(campo('costCenterId').noCatalogHint).toBe('Nenhum centro de custo cadastrado')
  })

  test('com catálogo, sprint, versão e centro de custo não mostram o aviso de catálogo vazio', () => {
    const campos = buildFilterFields(catalogos, labels)
    for (const key of ['sprintId', 'versionId', 'costCenterId']) {
      expect({ key, aviso: campos.find(item => item.key === key)!.noCatalogHint }).toEqual({ key, aviso: undefined })
    }
  })

  test('descrever um campo fora da lista oferecida ainda dá nome legível ao valor (chip de filtro antigo)', () => {
    const squad = describeFilterField('squadId', catalogos, labels)
    expect(squad.label).toBe('Squad')
    expect(squad.multi).toBe(false)
    expect(describeFilterField('status', catalogos, labels).multi).toBe(true)
  })
})
