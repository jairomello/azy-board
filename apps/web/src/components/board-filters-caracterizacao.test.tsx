// Testes de caracterização (P0 do redesenho da barra do board).
// Prendem o comportamento atual dos filtros de dados do popover "Filtros" e a
// regra de contagem do badge. Devem continuar passando após o redesenho.
// Inventário: A3-04 (selects no DOM), A3-07 (tags múltiplas), A3-10 (contagem),
// A3-11 (limpar).
// P6: mudou de propósito — o painel de selects e botões (BoardFilters) virou o
// popover em dois níveis da BoardCommandBar: escolher o campo e marcar o valor.
// As asserções de efeito (campo gravado, sentinelas de vazio, outros campos
// intocados, campos ausentes sem catálogo, tags acumulando) são as mesmas; o
// "voltar ao neutro" do select (opção "") virou desmarcar o valor escolhido.
// A3-10 e A3-11 (regras puras) não mudaram.
import { screen } from '../test/setup'
import { beforeEach, describe, expect, test } from 'bun:test'
import { fireEvent, render, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type ComponentProps } from 'react'
import i18n from '../i18n'
import { clearBoardFilters, countActiveBoardFilters, type BoardFilterState } from './BoardFilters'
import { BoardCommandBar } from './BoardCommandBar'
import { EMPTY_FILTER_VALUE } from '../features/board/model/types'

const t = (key: string) => i18n.t(key, { ns: 'board' })

const baseFilters: BoardFilterState = {
  moduleId: '', sprintId: '', assigneeId: '', types: [], tagIds: [], versionId: '', priority: '', status: '',
  authorId: '', costCenterId: '', updatedWithin: '', hideEmptyEpics: false, hideEmptyStories: false, squadId: '',
  showSubtasks: false, storyDisplay: 'lanes', moduleViewMode: 'hierarchy',
}

type BarProps = ComponentProps<typeof BoardCommandBar>
const noop = () => {}

const CATALOGOS = {
  modules: [{ id: 'module-1', name: 'Pagamentos' }],
  sprints: [{ id: 'sprint-1', name: 'Sprint 1', status: 'OPEN' as const }],
  members: [{ userId: 'user-1', name: 'Ana' }, { userId: 'user-2', name: 'Bruno' }],
  tags: [
    { id: 'tag-1', name: 'Urgente', color: '#f00' },
    { id: 'tag-2', name: 'Débito técnico', color: '#00f' },
  ],
  versions: [{ id: 'version-1', name: 'v1' }],
  costCenters: [{ id: 'cc-1', code: 'CC1', description: 'Operações', sortOrder: 0 }],
  squads: [{ id: 'squad-1', name: 'Squad A' }, { id: 'squad-2', name: 'Squad B' }],
}

// Wrapper com estado: o componente é controlado, então guardamos o estado e
// registramos cada mudança para inspecionar o último valor emitido.
function FiltrosComEstado({ inicial, mudancas, catalogos }: { inicial: BoardFilterState; mudancas: BoardFilterState[]; catalogos: Partial<BarProps> }) {
  const [filters, setFilters] = useState(inicial)
  return (
    <BoardCommandBar
      view="kanban" onViewChange={noop} density="comfortable" onDensityChange={noop} boardMode="HIERARCHICAL"
      {...CATALOGOS} {...catalogos}
      filters={filters}
      onFiltersChange={next => { mudancas.push(next); setFilters(next) }}
      onExpandAll={noop} onCollapseAll={noop} onOpenArchived={noop} onCreate={noop}
    />
  )
}

function renderFiltros(inicial: Partial<BoardFilterState> = {}, catalogos: Partial<BarProps> = {}) {
  const mudancas: BoardFilterState[] = []
  render(<FiltrosComEstado inicial={{ ...baseFilters, ...inicial }} mudancas={mudancas} catalogos={catalogos} />)
  return { mudancas, ultima: () => mudancas[mudancas.length - 1] }
}

const popover = () => within(screen.getByTestId('board-filter-popover'))
const camposOferecidos = () => popover().getAllByRole('option').map(option => option.getAttribute('data-field')).filter(Boolean)

// Abre o popover (se preciso) no nível 2 do campo.
function abrirCampo(campo: string) {
  if (!screen.queryByTestId('board-filter-popover')) fireEvent.click(screen.getByRole('button', { name: /^Filtros/ }))
  const voltar = popover().queryByRole('button', { name: t('filterBack') })
  if (voltar) fireEvent.click(voltar)
  fireEvent.click(popover().getAllByRole('option').find(option => option.getAttribute('data-field') === campo)!)
}
// Linha do valor pelo rótulo visível (a contagem, quando há, vem depois de ", ").
const valor = (rotulo: string) => popover().getByRole('option', { name: (nome: string) => nome === rotulo || nome.startsWith(`${rotulo}, `) })

describe('caracterização A3-04 — selects de filtro alteram o campo esperado', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('pt-BR')
  })

  test('responsável: escolhe um membro e depois o sentinela "não atribuído"', async () => {
    const user = userEvent.setup()
    const { ultima } = renderFiltros()
    abrirCampo('assigneeId')

    await user.click(valor('Bruno'))
    expect(ultima()?.assigneeId).toBe('user-2')

    await user.click(valor(t('unassigned')))
    expect(ultima()?.assigneeId).toBe(EMPTY_FILTER_VALUE)
    // Nenhum outro campo de população é tocado.
    expect(ultima()?.authorId).toBe('')
  })

  test('versão: escolhe uma versão e depois o sentinela "Sem versão"', async () => {
    const user = userEvent.setup()
    const { ultima } = renderFiltros()
    abrirCampo('versionId')

    await user.click(valor('v1'))
    expect(ultima()?.versionId).toBe('version-1')

    await user.click(valor(t('noVersion')))
    expect(ultima()?.versionId).toBe(EMPTY_FILTER_VALUE)
  })

  test('prioridade: grava o código da prioridade escolhida', async () => {
    const user = userEvent.setup()
    const { ultima } = renderFiltros()
    abrirCampo('priority')

    await user.click(valor(t('priorityHigh')))
    expect(ultima()?.priority).toBe('HIGH')

    await user.click(valor(t('priorityCritical')))
    expect(ultima()?.priority).toBe('CRITICAL')
  })

  test('autor: escolhe um membro e depois o sentinela "Sem autor"', async () => {
    const user = userEvent.setup()
    const { ultima } = renderFiltros()
    abrirCampo('authorId')

    await user.click(valor('Ana'))
    expect(ultima()?.authorId).toBe('user-1')
    expect(ultima()?.assigneeId).toBe('')

    await user.click(valor(t('noAuthor')))
    expect(ultima()?.authorId).toBe(EMPTY_FILTER_VALUE)
  })

  test('centro de custo: escolhe um centro (código - descrição) e depois "Sem centro de custo"', async () => {
    const user = userEvent.setup()
    const { ultima } = renderFiltros()
    abrirCampo('costCenterId')

    await user.click(valor('CC1 - Operações'))
    expect(ultima()?.costCenterId).toBe('cc-1')

    await user.click(valor(t('noCostCenter')))
    expect(ultima()?.costCenterId).toBe(EMPTY_FILTER_VALUE)
  })

  test('squad: escolhe um squad e volta para "todos" (valor vazio)', async () => {
    const user = userEvent.setup()
    const { ultima } = renderFiltros()
    abrirCampo('squadId')

    await user.click(valor('Squad B'))
    expect(ultima()?.squadId).toBe('squad-2')

    // P6: voltar ao neutro = desmarcar o valor escolhido (antes, a opção "" do select).
    await user.click(valor('Squad B'))
    expect(ultima()?.squadId).toBe('')
  })

  test('sem membros, os selects de responsável e autor não são oferecidos; sem squads, o de squad também não', () => {
    renderFiltros({}, { modules: [], sprints: [], members: [], tags: [], squads: [] })
    fireEvent.click(screen.getByRole('button', { name: /^Filtros/ }))
    const campos = camposOferecidos()
    expect(campos).not.toContain('assigneeId')
    expect(campos).not.toContain('authorId')
    expect(campos).not.toContain('squadId')
    // Versão, prioridade e centro de custo existem mesmo sem dados do projeto.
    expect(campos).toContain('versionId')
    expect(campos).toContain('priority')
    expect(campos).toContain('costCenterId')
  })
})

describe('caracterização A3-07 — tags múltiplas', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('pt-BR')
  })

  test('marca duas tags (acumula) e desmarca só a clicada', async () => {
    const user = userEvent.setup()
    const { ultima } = renderFiltros()
    abrirCampo('tagIds')

    // P6: o estado marcado é aria-selected na linha (antes, aria-pressed no botão).
    expect(valor('Urgente')).toHaveAttribute('aria-selected', 'false')

    await user.click(valor('Urgente'))
    expect(ultima()?.tagIds).toEqual(['tag-1'])
    expect(valor('Urgente')).toHaveAttribute('aria-selected', 'true')

    await user.click(valor('Débito técnico'))
    expect(ultima()?.tagIds).toEqual(['tag-1', 'tag-2'])

    await user.click(valor('Urgente'))
    expect(ultima()?.tagIds).toEqual(['tag-2'])
    expect(valor('Urgente')).toHaveAttribute('aria-selected', 'false')
  })

  test('sem tags no projeto, o grupo de tags não aparece', () => {
    renderFiltros({}, { modules: [], sprints: [], members: [], tags: [] })
    fireEvent.click(screen.getByRole('button', { name: /^Filtros/ }))
    expect(camposOferecidos()).not.toContain('tagIds')
    expect(screen.queryByText(t('filterTags'))).toBeNull()
  })
})

describe('caracterização A3-10 — regra completa de countActiveBoardFilters', () => {
  test('sem nada aplicado, conta zero', () => {
    expect(countActiveBoardFilters(baseFilters)).toBe(0)
  })

  const camposQueContamUm: Array<[string, Partial<BoardFilterState>]> = [
    ['módulo', { moduleId: 'module-1' }],
    ['sprint', { sprintId: 'sprint-1' }],
    ['sprint vazia (sentinela)', { sprintId: EMPTY_FILTER_VALUE }],
    ['responsável', { assigneeId: 'user-1' }],
    ['squad', { squadId: 'squad-1' }],
    ['tipos (um)', { types: ['TASK'] }],
    ['tipos (dois contam 1)', { types: ['TASK', 'BUG'] }],
    ['tags (um)', { tagIds: ['tag-1'] }],
    ['tags (duas contam 1)', { tagIds: ['tag-1', 'tag-2'] }],
    ['versão', { versionId: 'version-1' }],
    ['prioridade', { priority: 'HIGH' }],
    ['status (um)', { status: 'DONE' }],
    ['status (vários contam 1)', { status: 'IN_PROGRESS,DONE,BLOCKED' }],
    ['autor', { authorId: 'user-1' }],
    ['centro de custo', { costCenterId: 'cc-1' }],
    ['última alteração', { updatedWithin: '1w' }],
  ]

  for (const [nome, parcial] of camposQueContamUm) {
    test(`${nome} conta exatamente 1`, () => {
      expect(countActiveBoardFilters({ ...baseFilters, ...parcial })).toBe(1)
    })
  }

  // P5: mudou de propósito — ocultar épicos/histórias vazios virou preferência do
  // menu Exibir e saiu da contagem (antes cada um contava 1; histórias só em lanes).
  test('ocultar épicos vazios e ocultar histórias vazias (lanes) não contam', () => {
    expect(countActiveBoardFilters({ ...baseFilters, hideEmptyEpics: true })).toBe(0)
    expect(countActiveBoardFilters({ ...baseFilters, hideEmptyStories: true, storyDisplay: 'lanes' })).toBe(0)
    expect(countActiveBoardFilters({ ...baseFilters, hideEmptyEpics: true, hideEmptyStories: true, storyDisplay: 'lanes' })).toBe(0)
    // Somados a um filtro de população, só o filtro conta.
    expect(countActiveBoardFilters({ ...baseFilters, priority: 'HIGH', hideEmptyEpics: true, hideEmptyStories: true })).toBe(1)
  })

  test('ocultar histórias vazias NÃO conta quando as histórias estão como cards', () => {
    expect(countActiveBoardFilters({ ...baseFilters, hideEmptyStories: true, storyDisplay: 'cards' })).toBe(0)
  })

  test('preferências de exibição (subtasks, histórias como cards, módulos como abas) não contam', () => {
    expect(countActiveBoardFilters({ ...baseFilters, showSubtasks: true })).toBe(0)
    expect(countActiveBoardFilters({ ...baseFilters, storyDisplay: 'cards' })).toBe(0)
    expect(countActiveBoardFilters({ ...baseFilters, moduleViewMode: 'tabs' })).toBe(0)
    expect(countActiveBoardFilters({ ...baseFilters, showSubtasks: true, storyDisplay: 'cards', moduleViewMode: 'tabs' })).toBe(0)
  })

  // P5: mudou de propósito — eram 14 critérios com os dois "ocultar vazios";
  // sem eles a conta é 12, com histórias em lanes ou como cards.
  test('com todos os 12 critérios de população aplicados (e vazios ocultos, lanes), conta 12', () => {
    const tudo: BoardFilterState = {
      ...baseFilters,
      moduleId: 'module-1', sprintId: 'sprint-1', assigneeId: 'user-1', squadId: 'squad-1',
      types: ['TASK', 'BUG'], tagIds: ['tag-1', 'tag-2'], versionId: 'version-1', priority: 'HIGH',
      status: 'IN_PROGRESS,DONE', authorId: 'user-2', costCenterId: 'cc-1', updatedWithin: '1d',
      hideEmptyEpics: true, hideEmptyStories: true, storyDisplay: 'lanes',
      showSubtasks: true, moduleViewMode: 'tabs',
    }
    expect(countActiveBoardFilters(tudo)).toBe(12)
    // Mesma combinação com histórias como cards: a conta não muda.
    expect(countActiveBoardFilters({ ...tudo, storyDisplay: 'cards' })).toBe(12)
    // Desligar os vazios também não muda a conta.
    expect(countActiveBoardFilters({ ...tudo, hideEmptyEpics: false, hideEmptyStories: false })).toBe(12)
  })
})

describe('caracterização A3-11 — clearBoardFilters', () => {
  const tudo: BoardFilterState = {
    ...baseFilters,
    moduleId: 'module-1', sprintId: 'sprint-1', assigneeId: 'user-1', squadId: 'squad-1',
    types: ['TASK', 'BUG'], tagIds: ['tag-1'], versionId: 'version-1', priority: 'HIGH',
    status: 'IN_PROGRESS,DONE', authorId: 'user-2', costCenterId: 'cc-1', updatedWithin: '1d',
    hideEmptyEpics: true, hideEmptyStories: true, storyDisplay: 'cards',
    showSubtasks: true, moduleViewMode: 'tabs',
  }

  test('zera todos os filtros de população', () => {
    const limpo = clearBoardFilters(tudo)
    expect(countActiveBoardFilters(limpo)).toBe(0)
    expect(limpo).toMatchObject({
      moduleId: '', sprintId: '', assigneeId: '', squadId: '', types: [], tagIds: [], versionId: '',
      priority: '', status: '', authorId: '', costCenterId: '', updatedWithin: '',
    })
  })

  // P5: mudou de propósito — ocultar vazios agora é preferência do Exibir e o
  // "Limpar" não a desliga (antes voltava hideEmptyEpics/hideEmptyStories para false).
  test('preserva as preferências de exibição, inclusive ocultar épicos/histórias vazios', () => {
    const limpo = clearBoardFilters(tudo)
    expect(limpo.hideEmptyEpics).toBe(true)
    expect(limpo.hideEmptyStories).toBe(true)
    expect(limpo.showSubtasks).toBe(true)
    expect(limpo.storyDisplay).toBe('cards')
    expect(limpo.moduleViewMode).toBe('tabs')
    // Não muta o estado recebido.
    expect(tudo.priority).toBe('HIGH')
  })
})
