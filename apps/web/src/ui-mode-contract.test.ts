// [CONTRATO-ESTRUTURAL] wiring dos modos de board e da Tree View.
// A cobertura comportamental equivalente deve migrar para testes de componente/E2E.
import { describe, expect, test } from 'bun:test'

// O workspace não possui DOM, jsdom ou React Testing Library. Estes testes de
// contrato exercitam a presença dos caminhos de UI no código compilável sem
// adicionar uma infraestrutura de browser fora do escopo da mudança.
async function source(path: string) {
  return fetch(new URL(path, import.meta.url)).then(response => response.text())
}

function contains(text: string, expected: string) {
  expect(text.includes(expected)).toBe(true)
}

describe('contratos de UI dos modos de board', () => {
  test('seletor de criação oferece os dois modos e mantém hierárquico como padrão', async () => {
    const text = await source('./pages/ProjectsPage.tsx')
    contains(text, "useState<BoardMode>('HIERARCHICAL')")
    contains(text, 'id="new-project-board-mode"')
    contains(text, 'value="HIERARCHICAL"')
    contains(text, 'value="SIMPLE"')
  })

  test('configurações confirmam ou cancelam a conversão antes do PATCH', async () => {
    const text = await source('./features/project-settings/components/GeneralSettingsSections.tsx')
    contains(text, 'pendingBoardMode === \'SIMPLE\'')
     contains(text, "t('settings:simpleBoardConversionDescription')")
    contains(text, 'onClick={onCancelBoardMode}')
    contains(text, 'onClick={onConfirmBoardMode}')
  })

  test('board simples usa uma lane única, mantém filtros úteis e remove controles hierárquicos', async () => {
    const board = await source('./features/board/BoardScreen.tsx')
    const lanes = await source('./features/board/components/BoardLanes.tsx')
    const _preferences = await source('./features/board/hooks/useBoardPreferences.ts')
    // P6: os campos do popover de filtros (que substituiu o painel de selects do
    // BoardFilters.tsx) ganham os rótulos em useBoardFilterLabels.ts, e os
    // controles hierárquicos de exibição vivem no menu Exibir desde o P5.
    const displayMenu = await source('./components/BoardDisplayMenu.tsx')
    const filters = await source('./components/useBoardFilterLabels.ts')
    const itemModal = await source('./components/ItemModal.tsx')
    contains(board, 'simpleBoard={isSimpleBoard}')
    contains(lanes, '{simpleBoard && simpleStory && <Swimlane')
    contains(lanes, '{!simpleBoard && !hideModules && visibleModuleGroups.map')
    contains(displayMenu, 'const hierarchical = boardMode === \'HIERARCHICAL\'')
    contains(displayMenu, 'const showExpandCollapse = hierarchical && view === \'kanban\'')
    contains(displayMenu, 'const showModuleMode = hierarchical && view === \'kanban\' && !hideModules')
     contains(filters, "t('filterSprint')")
     contains(filters, "t('filterAssignee')")
     contains(filters, "t('filterType')")
     contains(filters, "t('filterTags')")
     contains(filters, "t('filterVersion')")
     contains(filters, "t('noVersions')")
     contains(filters, "t('filterPriority')")
     contains(filters, "t('filterStatus')")
     contains(filters, "t('filterAuthor')")
     contains(itemModal, "t('filterSprint')")
    contains(itemModal, "projectSprints.filter(sprint => sprint.status !== 'CLOSED')")
  })

  test('board persiste filtros novos e invalida versão removida', async () => {
    const board = await source('./features/board/BoardScreen.tsx')
    const preferences = await source('./features/board/hooks/useBoardPreferences.ts')
    const filterValidation = await source('./features/board/hooks/useBoardFilterValidation.ts')
    contains(board, 'filters.versionId')
    contains(filterValidation, 'projectVersions.some(version => version.id === filters.versionId)')
     contains(preferences, 'localStorage.setItem(`board-filters:${projectId}`')
  })

  test('board oferece filtro de centro de custo e invalida seleções removidas', async () => {
    const _board = await source('./features/board/BoardScreen.tsx')
    const boardView = await source('./features/board/model/boardView.ts')
    const filterValidation = await source('./features/board/hooks/useBoardFilterValidation.ts')
    const preferences = await source('./features/board/hooks/useBoardPreferences.ts')
    const commandBar = await source('./components/BoardCommandBar.tsx')
    const filters = await source('./components/BoardFilters.tsx')
    // P6: rótulos e opções do campo vivem em useBoardFilterLabels.ts e
    // boardFilterFields.ts; a barra repassa os centros ao catálogo do popover.
    const filterLabels = await source('./components/useBoardFilterLabels.ts')
    const filterFields = await source('./components/boardFilterFields.ts')
    contains(filters, 'costCenterId: string')
    contains(filterLabels, "t('filterCostCenter')")
    contains(filterLabels, "t('noCostCenter')")
    contains(filterFields, "withEmpty('costCenterId'")
    contains(commandBar, 'sprints, versions, squads, members, tags, costCenters,')
    contains(boardView, 'matchesScalarFilter(story.costCenterId, filters.costCenterId)')
    contains(filterValidation, 'center.id === filters.costCenterId')
    contains(filterValidation, 'costCenterId: \'\'')
     contains(preferences, 'localStorage.setItem(`board-filters:${projectId}`')
  })

  test('filtro de centro combina com outros filtros nos dois modos do board', async () => {
    const board = await source('./features/board/BoardScreen.tsx')
    const boardView = await source('./features/board/model/boardView.ts')
    const lanes = await source('./features/board/components/BoardLanes.tsx')
    // Card T18 — os cards usam o avaliador compartilhado no controller de população.
    contains(boardView, 'populationFilterReasons')
    contains(boardView, 'costCenterId: filters.costCenterId')
    contains(boardView, 'if (filters.costCenterId) leafStories = leafStories.filter')
    contains(boardView, 'filters.sprintId')
    contains(boardView, 'filters.tagIds')
    contains(board, 'simpleBoard={isSimpleBoard}')
    contains(lanes, 'simpleBoard && simpleStory')
    contains(board, "const isSimpleBoard = boardMode === 'SIMPLE'")
  })

  test('board oferece filtro por valor vazio distinto do estado neutro', async () => {
    // P6: o painel de selects virou o popover em dois níveis. O "estado neutro"
    // deixou de ser a opção `<option value="">` e passou a ser o campo sem valor
    // (desmarcar o valor ou "Limpar" o campo grava ''), distinto do sentinela.
    const filters = await source('./components/useBoardFilterLabels.ts')
    const filterFields = await source('./components/boardFilterFields.ts')
    const _board = await source('./features/board/BoardScreen.tsx')
    const boardView = await source('./features/board/model/boardView.ts')
    const filterValidation = await source('./features/board/hooks/useBoardFilterValidation.ts')
    const chips = await source('./components/ActiveFilterChips.tsx')
    contains(filterFields, 'EMPTY_FILTER_VALUE')
    contains(filterFields, "return { ...filters, [key]: filters[key] === value ? '' : value }")
    contains(filterFields, "return { ...filters, [key]: '' }")
    contains(filters, "t('noSprint')")
    contains(filters, "t('noVersion')")
    contains(filters, "t('unassigned')")
    contains(filters, "t('noAuthor')")
    contains(filters, "t('noCostCenter')")
    contains(boardView, 'matchesSprintFilter')
    contains(boardView, 'matchesScalarFilter')
    contains(boardView, 'matchesMemberFilter')
    contains(filterValidation, 'isEmptyFilterValue(filters.versionId)')
    contains(chips, 'isEmptyFilterValue')
  })

  test('regressão hierárquica conserva árvore, breadcrumbs e drag-and-drop', async () => {
    const board = await source('./features/board/BoardScreen.tsx')
    const boardView = await source('./features/board/model/boardView.ts')
    contains(board, '<TreeViewPage')
    contains(board, '<DndContext')
    // Modo mapeado: a soltura também leva a zona de status sob o ponteiro.
    contains(board, 'handleDragEnd(e, effectiveOver, dropStatus)')
    contains(boardView, 'getEpicIdFromPath')
    contains(boardView, 'getStoryIdFromPath')
  })

  test('Tree View renderiza progresso limitado e acessível', async () => {
    const tree = await source('./pages/TreeViewPage.tsx')
    const filterQuery = await source('./features/board/model/treeFilterQuery.ts')
    contains(tree, 'role="progressbar"')
    contains(tree, 'aria-valuemin={0}')
    contains(tree, 'aria-valuemax={100}')
    contains(tree, 'Math.max(0, Math.min(100')
    contains(tree, 'buildTreeFilterQuery(filters)')
    contains(filterQuery, "params.set('tagIds'")
    contains(tree, 'setExpanded(previous =>')
  })

  test('controles de coluna da árvore não vazam sobre os popovers do shell', async () => {
    const tree = await source('./pages/TreeViewPage.tsx')
    const shell = await source('./components/AppShell.tsx')
    // O slot `commandBar` (filtros/opções/criação) usa z-20; os controles da
    // grade precisam ficar abaixo para o painel aberto cobri-los por inteiro.
    contains(shell, 'relative z-20')
    expect(tree.includes('absolute right-0 top-0 z-20')).toBe(false)
    contains(tree, 'absolute right-0 top-0 z-10')
    expect(tree.includes('absolute top-11 z-30')).toBe(false)
    contains(tree, 'absolute top-11 z-10')
  })

  test('Tree View oferece criação contextual e edição por linha', async () => {
    const tree = await source('./pages/TreeViewPage.tsx')
    const board = await source('./features/board/BoardScreen.tsx')
    contains(tree, "['MODULE', 'EPIC', 'STORY', 'TASK', 'BUG']")
     contains(tree, "t('tree.edit'")
    contains(tree, 'stopPropagation()')
    contains(tree, 'queryKeys.tree(')
    contains(board, 'onCreate={openCreation}')
    contains(board, 'onEdit={handleOpenDetail}')
    contains(board, 'newItem={newItemCreation}')
    contains(board, 'invalidateTree(queryClient, user?.id, projectId)')
  })

  test('editores ricos cobrem épico, história, task e subtask com expansão transacional', async () => {
    const richText = await source('./components/RichTextEditorImpl.tsx')
    const epic = await source('./components/EpicModal.tsx')
    const story = await source('./components/StoryModal.tsx')
    const item = await source('./components/ItemModal.tsx')
    contains(epic, '<RichTextEditor')
    contains(story, 'acceptanceCriteria')
    contains(story, '<RichTextEditor')
    contains(item, '<RichTextEditor')
    contains(richText, 'Maximize2')
    contains(richText, "t('richText.expand')")
    contains(richText, "onChange(expandedContent)")
    contains(richText, 'setExpanded(false)')
    contains(richText, 'role="dialog"')
    contains(richText, 'showExpand={false}')
  })
})
