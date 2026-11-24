import type { ItemType } from '@azy-board/domain'

/**
 * Estado de filtros e preferências de exibição do board, persistido por projeto
 * em `board-filters:{projectId}`. P6: o painel de selects deste arquivo foi
 * substituído pelo popover em dois níveis (`BoardFilterPopover`); aqui ficam o
 * tipo do estado e as regras de contagem e limpeza, usadas por barra, chips,
 * Árvore e assistente.
 */
export interface BoardFilterState {
  moduleId: string
  sprintId: string
  assigneeId: string
  types: ItemType[]
  tagIds: string[]
  versionId: string
  priority: string
  status: string
  authorId: string
  costCenterId: string
  updatedWithin: string
  hideEmptyEpics: boolean
  hideEmptyStories: boolean
  squadId: string
  showSubtasks: boolean
  storyDisplay: 'lanes' | 'cards'
  moduleViewMode: 'hierarchy' | 'tabs'
}

/**
 * Filtros que restringem a população exibida. As preferências de exibição
 * (`showSubtasks`, `storyDisplay`, `moduleViewMode` e, desde o P5, ocultar
 * épicos/histórias vazios, que vivem no menu Exibir) não entram na contagem nem
 * no "Limpar": limpar filtros não deve desfazer a forma de visualização.
 */
export function countActiveBoardFilters(filters: BoardFilterState): number {
  return [
    filters.moduleId,
    filters.sprintId,
    filters.assigneeId,
    filters.squadId,
    filters.types.length > 0,
    filters.tagIds.length > 0,
    filters.versionId,
    filters.priority,
    filters.status,
    filters.authorId,
    filters.costCenterId,
    filters.updatedWithin,
  ].filter(Boolean).length
}

/** Zera os filtros de população preservando as preferências de exibição. */
export function clearBoardFilters(filters: BoardFilterState): BoardFilterState {
  return {
    ...filters,
    moduleId: '',
    sprintId: '',
    assigneeId: '',
    squadId: '',
    types: [],
    tagIds: [],
    versionId: '',
    priority: '',
    status: '',
    authorId: '',
    costCenterId: '',
    updatedWithin: '',
  }
}
