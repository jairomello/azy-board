// P6 — popover Filtros em dois níveis (protótipo aprovado em 2026-11-24).
// Nível 1: busca "Filtrar por campo ou valor…" com foco, seções Em uso, Rápidos
// e Campos; digitar filtra campos e valores ("Campo › Valor" alterna direto).
// Nível 2: cabeçalho com Voltar, nome do campo, "vários valores"/"um valor" e
// Limpar; busca interna com mais de 6 opções; caixa (vários) ou rádio (um) e a
// contagem de cards que o valor traria com os demais filtros aplicados.
// Teclado: ↑/↓, Enter, Backspace (busca vazia volta) e Esc (fecha e devolve o
// foco ao botão). O popover é desenhado num portal no <body>, com posição fixa.
import { screen } from '../test/setup'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { fireEvent, render, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type ComponentProps } from 'react'
import i18n from '../i18n'
import { BoardCommandBar, type FilterMenuState } from './BoardCommandBar'
import { HOVER_OPEN_DELAY } from './BoardFilterPopover'
import type { BoardFilterState } from './BoardFilters'
import { EMPTY_FILTER_VALUE } from '../features/board/model/types'

const t = (key: string, options?: Record<string, unknown>) => i18n.t(key, { ns: 'board', ...options })

const baseFilters: BoardFilterState = {
  moduleId: '', sprintId: '', assigneeId: '', types: [], tagIds: [], versionId: '', priority: '', status: '',
  authorId: '', costCenterId: '', updatedWithin: '', hideEmptyEpics: false, hideEmptyStories: false, squadId: '',
  showSubtasks: false, storyDisplay: 'lanes', moduleViewMode: 'hierarchy',
}

// População de mentira para a contagem: cada card tem status, prioridade,
// tipo e responsável; os demais campos não recortam nada aqui.
interface CardFalso { status: string; priority: string; type: 'TASK' | 'BUG'; assigneeId: string | null; updated: boolean }
const CARDS: CardFalso[] = [
  { status: 'IN_PROGRESS', priority: 'HIGH', type: 'TASK', assigneeId: 'user-1', updated: true },
  { status: 'IN_PROGRESS', priority: 'LOW', type: 'BUG', assigneeId: 'user-2', updated: false },
  { status: 'DONE', priority: 'HIGH', type: 'TASK', assigneeId: null, updated: true },
  { status: 'BLOCKED', priority: 'HIGH', type: 'BUG', assigneeId: 'user-1', updated: false },
  { status: 'NOT_STARTED', priority: 'MEDIUM', type: 'TASK', assigneeId: 'user-1', updated: false },
]
function contarCards(filters: BoardFilterState): number {
  const status = filters.status.split(',').filter(Boolean)
  return CARDS.filter(card =>
    (!status.length || status.includes(card.status))
    && (!filters.priority || filters.priority === card.priority)
    && (!filters.types.length || filters.types.includes(card.type))
    && (!filters.assigneeId || (filters.assigneeId === EMPTY_FILTER_VALUE ? card.assigneeId === null : filters.assigneeId === card.assigneeId))
    && (!filters.updatedWithin || card.updated),
  ).length
}

type BarProps = ComponentProps<typeof BoardCommandBar>
const noop = () => {}

const MEMBROS = [
  { userId: 'user-1', name: 'Ana Souza' }, { userId: 'user-2', name: 'Bruno Lima' }, { userId: 'user-3', name: 'Carla Dias' },
  { userId: 'user-4', name: 'Diego Reis' }, { userId: 'user-5', name: 'Elisa Prado' }, { userId: 'user-6', name: 'Fábio Nunes' },
]

function propsPadrao(overrides: Partial<BarProps> = {}): BarProps {
  return {
    view: 'kanban', onViewChange: noop, density: 'comfortable', onDensityChange: noop,
    modules: [{ id: 'module-1', name: 'Pagamentos' }], boardMode: 'HIERARCHICAL',
    sprints: [{ id: 'sprint-1', name: 'Sprint 1', status: 'OPEN' }],
    members: MEMBROS,
    squads: [{ id: 'squad-1', name: 'Squad A' }, { id: 'squad-2', name: 'Squad B' }],
    tags: [{ id: 'tag-1', name: 'Urgente', color: '#f00' }, { id: 'tag-2', name: 'Débito técnico', color: '#00f' }],
    versions: [{ id: 'version-1', name: 'v1' }],
    costCenters: [{ id: 'cc-1', code: 'CC1', description: 'Operações', sortOrder: 0 }],
    filters: baseFilters, onFiltersChange: noop,
    onExpandAll: noop, onCollapseAll: noop, onOpenArchived: noop, onCreate: noop,
    currentUserId: 'user-1',
    countCardsForFilters: contarCards,
    ...overrides,
  }
}

function BarraComEstado({ overrides, mudancas }: { overrides: Partial<BarProps>; mudancas: BoardFilterState[] }) {
  const [filters, setFilters] = useState(overrides.filters ?? baseFilters)
  return (
    <BoardCommandBar
      {...propsPadrao(overrides)}
      filters={filters}
      onFiltersChange={next => { mudancas.push(next); setFilters(next) }}
    />
  )
}

function renderBarra(overrides: Partial<BarProps> = {}) {
  const mudancas: BoardFilterState[] = []
  const resultado = render(<BarraComEstado overrides={overrides} mudancas={mudancas} />)
  return { ...resultado, mudancas, ultima: () => mudancas[mudancas.length - 1] }
}

const botaoFiltros = () => screen.getByRole('button', { name: /^Filtros/ })
const popover = () => screen.getByTestId('board-filter-popover')
const noPopover = () => within(popover())
const busca = () => noPopover().getByRole('searchbox')
// Linha pelo rótulo exato; a contagem, quando existe, vem depois de ", ".
const linha = (rotulo: string) => noPopover().getByRole('option', { name: (nome: string) => nome === rotulo || nome.startsWith(`${rotulo}, `) })
const consultaLinha = (rotulo: string) => noPopover().queryByRole('option', { name: (nome: string) => nome === rotulo || nome.startsWith(`${rotulo}, `) })
const grupo = (nome: string) => within(noPopover().getByRole('group', { name: nome }))
// Linha de um campo pela chave (o nome acessível inclui o resumo quando o campo está em uso).
const campo = (chave: string) => noPopover().getAllByRole('option').find(option => option.getAttribute('data-field') === chave)!
const linhaAtiva = () => noPopover().getAllByRole('option').find(option => option.getAttribute('data-active') === 'true')

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
})

describe('P6 — nível 1: busca, Em uso, Rápidos e Campos', () => {
  test('abre com foco na busca "Filtrar por campo ou valor…" e lista os campos do painel antigo', async () => {
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoFiltros())
    expect(botaoFiltros()).toHaveAttribute('aria-expanded', 'true')
    expect(busca()).toHaveFocus()
    expect(busca()).toHaveAttribute('placeholder', t('filterSearchPlaceholder'))
    expect(t('filterSearchPlaceholder')).toBe('Filtrar por campo ou valor…')
    const campos = grupo(t('filterGroupFields')).getAllByRole('option').map(option => option.getAttribute('data-field'))
    expect(campos).toEqual(['squadId', 'moduleId', 'sprintId', 'assigneeId', 'versionId', 'priority', 'authorId', 'costCenterId', 'updatedWithin', 'status', 'types', 'tagIds'])
    // Sem filtro: não há "Em uso" nem "Limpar tudo".
    expect(noPopover().queryByRole('group', { name: t('filterGroupInUse') })).toBeNull()
    expect(noPopover().queryByRole('button', { name: t('filterClearAll') })).toBeNull()
    // Rodapé com a dica de teclado.
    expect(popover().textContent).toContain(t('filterKeysLevel1'))
  })

  test('campos com valor vão para "Em uso" com o resumo do valor e saem de "Campos"', async () => {
    const user = userEvent.setup()
    renderBarra({ filters: { ...baseFilters, priority: 'HIGH', status: 'IN_PROGRESS,BLOCKED' } })
    await user.click(botaoFiltros())
    const emUso = grupo(t('filterGroupInUse'))
    const linhas = emUso.getAllByRole('option')
    expect(linhas.map(option => option.getAttribute('data-field'))).toEqual(['priority', 'status'])
    expect(linhas[0]!.textContent).toContain(t('priorityHigh'))
    expect(linhas[1]!.textContent).toContain(t('filterNValues', { count: 2 }))
    const campos = grupo(t('filterGroupFields')).getAllByRole('option').map(option => option.getAttribute('data-field'))
    expect(campos).not.toContain('priority')
    expect(campos).not.toContain('status')
    expect(noPopover().getByRole('button', { name: t('filterClearAll') })).toBeInTheDocument()
  })

  test('projeto sem squads, módulos, membros e tags: esses campos não aparecem (regra do painel antigo)', async () => {
    const user = userEvent.setup()
    renderBarra({ squads: [], modules: [], members: [], tags: [] })
    await user.click(botaoFiltros())
    const campos = grupo(t('filterGroupFields')).getAllByRole('option').map(option => option.getAttribute('data-field'))
    expect(campos).toEqual(['sprintId', 'versionId', 'priority', 'costCenterId', 'updatedWithin', 'status', 'types'])
    // Sem membros também não há "Atribuídos a mim".
    expect(consultaLinha(t('filterQuickMine'))).toBeNull()
  })

  test('módulos ocultos no projeto: o campo Módulo não aparece', async () => {
    const user = userEvent.setup()
    renderBarra({ hideModules: true })
    await user.click(botaoFiltros())
    expect(noPopover().queryAllByRole('option').some(option => option.getAttribute('data-field') === 'moduleId')).toBe(false)
  })

  test('Rápidos: Atribuídos a mim, Atualizados no último dia e Bloqueados alternam o valor correspondente', async () => {
    const user = userEvent.setup()
    const { ultima } = renderBarra({ filters: { ...baseFilters, status: 'DONE' } })
    await user.click(botaoFiltros())
    const rapidos = grupo(t('filterGroupQuick')).getAllByRole('option')
    expect(rapidos.map(option => option.getAttribute('data-quick'))).toEqual(['mine', 'updated', 'blocked'])

    await user.click(linha(t('filterQuickMine')))
    expect(ultima()?.assigneeId).toBe('user-1')
    expect(linha(t('filterQuickMine'))).toHaveAttribute('aria-selected', 'true')
    await user.click(linha(t('filterQuickMine')))
    expect(ultima()?.assigneeId).toBe('')

    await user.click(linha(t('filterQuickUpdated')))
    expect(ultima()?.updatedWithin).toBe('1d')

    // Bloqueados soma ao status múltiplo (não substitui) e desmarca só ele.
    await user.click(linha(t('filterQuickBlocked')))
    expect(ultima()?.status).toBe('DONE,BLOCKED')
    await user.click(linha(t('filterQuickBlocked')))
    expect(ultima()?.status).toBe('DONE')
    // O popover segue aberto no nível 1.
    expect(botaoFiltros()).toHaveAttribute('aria-expanded', 'true')
  })

  test('Atribuídos a mim só aparece quando há usuário logado que é membro do projeto', async () => {
    const user = userEvent.setup()
    renderBarra({ currentUserId: null })
    await user.click(botaoFiltros())
    expect(consultaLinha(t('filterQuickMine'))).toBeNull()
    expect(linha(t('filterQuickUpdated'))).toBeInTheDocument()
  })

  test('usuário logado que não é membro do projeto: sem "Atribuídos a mim" (não grava um responsável desconhecido)', async () => {
    const user = userEvent.setup()
    renderBarra({ currentUserId: 'user-de-fora' })
    await user.click(botaoFiltros())
    expect(consultaLinha(t('filterQuickMine'))).toBeNull()
    expect(grupo(t('filterGroupQuick')).getAllByRole('option').map(option => option.getAttribute('data-quick'))).toEqual(['updated', 'blocked'])
  })

  test('os rápidos mostram a contagem de cards que trariam', async () => {
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoFiltros())
    // Ana (user-1) tem 3 cards; 2 atualizados; 1 bloqueado.
    expect(linha(t('filterQuickMine'))).toHaveAccessibleName(`${t('filterQuickMine')}, ${t('filterCardCount', { count: 3 })}`)
    expect(linha(t('filterQuickUpdated'))).toHaveAccessibleName(`${t('filterQuickUpdated')}, ${t('filterCardCount', { count: 2 })}`)
    expect(linha(t('filterQuickBlocked'))).toHaveAccessibleName(`${t('filterQuickBlocked')}, ${t('filterCardCount', { count: 1 })}`)
  })

  test('digitar filtra campos e valores; "Campo › Valor" alterna o valor sem trocar de nível', async () => {
    const user = userEvent.setup()
    const { ultima } = renderBarra()
    await user.click(botaoFiltros())
    await user.type(busca(), 'bloq')
    // Sem acento também casa ("bloq" → "Bloqueada").
    const valores = grupo(t('filterGroupValues')).getAllByRole('option')
    expect(valores.map(option => option.textContent)).toContain(`${t('filterStatus')} › ${t('statusBlocked')}${1}`)
    await user.click(valores.find(option => option.getAttribute('data-value') === 'BLOCKED')!)
    expect(ultima()?.status).toBe('BLOCKED')
    // Continua no nível 1, com a busca preservada.
    expect(busca()).toHaveValue('bloq')
    expect(noPopover().queryByRole('button', { name: t('filterBack') })).toBeNull()

    await user.clear(busca())
    await user.type(busca(), 'priori')
    expect(grupo(t('filterGroupFields')).getAllByRole('option').map(option => option.getAttribute('data-field'))).toEqual(['priority'])
  })

  test('a busca ignora maiúsculas e acentos e avisa quando nada casa', async () => {
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoFiltros())
    await user.type(busca(), 'FABIO')
    const valores = grupo(t('filterGroupValues')).getAllByRole('option').map(option => option.getAttribute('data-value'))
    // Fábio aparece como Responsável e como Autor.
    expect(valores).toEqual(['user-6', 'user-6'])
    await user.clear(busca())
    await user.type(busca(), 'zzz')
    expect(popover().textContent).toContain(t('filterNoMatch', { query: 'zzz' }))
  })

  test('Limpar tudo zera os filtros de conteúdo e preserva as preferências de exibição', async () => {
    const user = userEvent.setup()
    const { ultima } = renderBarra({ filters: { ...baseFilters, priority: 'HIGH', tagIds: ['tag-1'], showSubtasks: true, storyDisplay: 'cards' } })
    await user.click(botaoFiltros())
    await user.click(noPopover().getByRole('button', { name: t('filterClearAll') }))
    expect(ultima()).toEqual({ ...baseFilters, showSubtasks: true, storyDisplay: 'cards' })
  })
})

describe('P6 — nível 2: valores do campo', () => {
  test('escolher um campo abre o nível 2 com Voltar, nome do campo e "um valor"; Voltar retorna ao nível 1', async () => {
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoFiltros())
    await user.click(linha(t('filterPriority')))
    expect(screen.getByRole('dialog', { name: t('filterFieldDialog', { field: t('filterPriority') }) })).toBeInTheDocument()
    expect(popover().textContent).toContain(t('filterSingleHint'))
    // 4 opções: sem busca interna; o foco fica na própria lista.
    expect(noPopover().queryByRole('searchbox')).toBeNull()
    expect(noPopover().getByRole('listbox')).toHaveFocus()
    expect(noPopover().getAllByRole('option').map(option => option.getAttribute('data-value'))).toEqual(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'])
    // Sem valor no campo: sem "Limpar" do campo.
    expect(noPopover().queryByRole('button', { name: t('clear') })).toBeNull()

    await user.click(noPopover().getByRole('button', { name: t('filterBack') }))
    expect(busca()).toHaveFocus()
  })

  test('um valor: rádio; escolher outro substitui e escolher o mesmo desmarca', async () => {
    const user = userEvent.setup()
    const { ultima } = renderBarra()
    await user.click(botaoFiltros())
    await user.click(linha(t('filterPriority')))
    expect(noPopover().getByRole('listbox')).not.toHaveAttribute('aria-multiselectable', 'true')
    await user.click(linha(t('priorityHigh')))
    expect(ultima()?.priority).toBe('HIGH')
    expect(linha(t('priorityHigh'))).toHaveAttribute('aria-selected', 'true')
    expect(linha(t('priorityHigh')).querySelector('[data-indicator="radio"]')).not.toBeNull()
    await user.click(linha(t('priorityLow')))
    expect(ultima()?.priority).toBe('LOW')
    expect(linha(t('priorityHigh'))).toHaveAttribute('aria-selected', 'false')
    await user.click(linha(t('priorityLow')))
    expect(ultima()?.priority).toBe('')
  })

  test('vários valores: caixa; "vários valores", acumula e desmarca só o clicado; Limpar do campo zera só ele', async () => {
    const user = userEvent.setup()
    const { ultima } = renderBarra({ filters: { ...baseFilters, priority: 'HIGH' } })
    await user.click(botaoFiltros())
    await user.click(linha(t('filterStatus')))
    expect(popover().textContent).toContain(t('filterMultiHint'))
    expect(noPopover().getByRole('listbox')).toHaveAttribute('aria-multiselectable', 'true')
    await user.click(linha(t('statusInProgress')))
    await user.click(linha(t('statusBlocked')))
    expect(ultima()?.status).toBe('IN_PROGRESS,BLOCKED')
    expect(linha(t('statusInProgress')).querySelector('[data-indicator="checkbox"]')).not.toBeNull()
    await user.click(linha(t('statusInProgress')))
    expect(ultima()?.status).toBe('BLOCKED')

    await user.click(noPopover().getByRole('button', { name: t('clear') }))
    expect(ultima()?.status).toBe('')
    expect(ultima()?.priority).toBe('HIGH')
  })

  test('cada valor mostra a contagem com os demais filtros aplicados; valor com 0 fica esmaecido mas clicável', async () => {
    const user = userEvent.setup()
    const { ultima } = renderBarra({ filters: { ...baseFilters, priority: 'HIGH', status: 'DONE' } })
    await user.click(botaoFiltros())
    // Status está em uso: o nome da linha traz o resumo ("Status: Concluída").
    expect(campo('status')).toHaveAccessibleName(`${t('filterStatus')}: ${t('statusDone')}`)
    await user.click(campo('status'))
    // Com prioridade HIGH: 1 em andamento, 1 concluída, 1 bloqueada, 0 não iniciada
    // (sem a prioridade seriam 2 em andamento e 1 não iniciada).
    expect(linha(t('statusInProgress'))).toHaveAccessibleName(`${t('statusInProgress')}, ${t('filterCardCount', { count: 1 })}`)
    expect(linha(t('statusDone'))).toHaveAccessibleName(`${t('statusDone')}, ${t('filterCardCount', { count: 1 })}`)
    expect(linha(t('statusBlocked'))).toHaveAccessibleName(`${t('statusBlocked')}, ${t('filterCardCount', { count: 1 })}`)
    expect(linha(t('statusNotStarted'))).toHaveAccessibleName(`${t('statusNotStarted')}, ${t('filterCardCount', { count: 0 })}`)
    expect(linha(t('statusNotStarted'))).toHaveAttribute('data-zero', 'true')
    expect(linha(t('statusNotStarted')).className).toContain('opacity-50')
    expect(linha(t('statusDone'))).not.toHaveAttribute('data-zero')
    expect(linha(t('statusDone')).className).not.toContain('opacity-50')
    // O valor com 0 continua clicável; marcar não muda a contagem de outro status
    // (a conta é "só esse valor no campo", somado aos demais campos).
    await user.click(linha(t('statusNotStarted')))
    expect(ultima()?.status).toBe('DONE,NOT_STARTED')
    expect(linha(t('statusBlocked'))).toHaveAccessibleName(`${t('statusBlocked')}, ${t('filterCardCount', { count: 1 })}`)
  })

  test('a contagem é memoizada por abertura de nível: alternar valores do campo não reconta', async () => {
    const user = userEvent.setup()
    const chamadas: BoardFilterState[] = []
    renderBarra({ countCardsForFilters: filters => { chamadas.push(filters); return contarCards(filters) } })
    await user.click(botaoFiltros())
    chamadas.length = 0
    await user.click(linha(t('filterStatus')))
    // O cache da abertura é compartilhado com o nível 1: "Bloqueados" (Rápidos)
    // já contou status=BLOCKED, então abrir Status conta só os outros 6.
    expect(chamadas).toHaveLength(6)
    expect(chamadas.map(filters => filters.status)).toEqual(['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IN_HOMOLOGATION', 'DONE', 'CANCELLED'])
    await user.click(linha(t('statusDone')))
    await user.click(linha(t('statusBlocked')))
    // O nível 1 segue aberto ao lado e os Rápidos dele (Atribuídos a mim e
    // Atualizados) recontam com o novo status; os valores do campo, não.
    expect(chamadas.filter(filters => filters.assigneeId === '' && filters.updatedWithin === '')).toHaveLength(6)
    // Mudar outro campo muda a população: aí sim reconta.
    await user.click(noPopover().getByRole('button', { name: t('filterBack') }))
    chamadas.length = 0
    await user.click(linha(t('filterQuickMine')))
    await user.click(campo('status'))
    expect(chamadas.length).toBeGreaterThanOrEqual(7)
    expect(chamadas.every(filters => filters.assigneeId === 'user-1')).toBe(true)
  })

  test('sem função de contagem, as linhas não mostram número', async () => {
    const user = userEvent.setup()
    renderBarra({ countCardsForFilters: undefined })
    await user.click(botaoFiltros())
    await user.click(linha(t('filterPriority')))
    expect(linha(t('priorityHigh'))).toHaveAccessibleName(t('priorityHigh'))
  })

  test('mais de 6 opções: busca interna "Buscar em …" com foco, filtrando os valores', async () => {
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoFiltros())
    await user.click(linha(t('filterAssignee')))
    // Não atribuído + 6 membros = 7 opções.
    expect(busca()).toHaveFocus()
    expect(busca()).toHaveAttribute('placeholder', t('filterValueSearchPlaceholder', { field: t('filterAssignee').toLocaleLowerCase() }))
    await user.type(busca(), 'nao')
    expect(noPopover().getAllByRole('option').map(option => option.getAttribute('data-value'))).toEqual([EMPTY_FILTER_VALUE])
    await user.clear(busca())
    await user.type(busca(), 'xyz')
    expect(popover().textContent).toContain(t('filterNoValueMatch', { query: 'xyz' }))
  })

  test('sentinelas de vazio no topo dos campos anuláveis; sem catálogo, o aviso neutro aparece sem ser clicável', async () => {
    const user = userEvent.setup()
    const { ultima } = renderBarra({ sprints: [], versions: [] })
    await user.click(botaoFiltros())
    await user.click(linha(t('filterSprint')))
    expect(noPopover().getAllByRole('option').map(option => option.getAttribute('data-value'))).toEqual([EMPTY_FILTER_VALUE])
    expect(popover().textContent).toContain(t('noSprints'))
    await user.click(linha(t('noSprint')))
    expect(ultima()?.sprintId).toBe(EMPTY_FILTER_VALUE)
    await user.click(noPopover().getByRole('button', { name: t('filterBack') }))
    await user.click(linha(t('filterVersion')))
    expect(popover().textContent).toContain(t('noVersions'))
  })
})

describe('P6 — teclado', () => {
  test('↑/↓ movem a linha ativa (com volta), Enter abre o campo e marca o valor', async () => {
    const user = userEvent.setup()
    const { ultima } = renderBarra()
    await user.click(botaoFiltros())
    // A primeira linha começa ativa: o primeiro rápido.
    expect(linhaAtiva()?.getAttribute('data-quick')).toBe('mine')
    expect(busca()).toHaveAttribute('aria-activedescendant', linhaAtiva()!.id)
    await user.keyboard('{ArrowDown}')
    expect(linhaAtiva()?.getAttribute('data-quick')).toBe('updated')
    await user.keyboard('{ArrowUp}{ArrowUp}')
    // Volta para a última linha (último campo: Tags).
    expect(linhaAtiva()?.getAttribute('data-field')).toBe('tagIds')
    await user.keyboard('{ArrowDown}')
    expect(linhaAtiva()?.getAttribute('data-quick')).toBe('mine')

    // Busca "prio" + Enter abre Prioridade; ↓↓ + Enter marca Alta.
    await user.type(busca(), 'prio')
    await user.keyboard('{Enter}')
    expect(screen.getByRole('dialog', { name: t('filterFieldDialog', { field: t('filterPriority') }) })).toBeInTheDocument()
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    expect(ultima()?.priority).toBe('HIGH')
  })

  test('Backspace com a busca vazia volta ao nível 1; com texto apaga o texto', async () => {
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoFiltros())
    await user.click(linha(t('filterStatus')))
    await user.type(busca(), 'b')
    await user.keyboard('{Backspace}')
    expect(busca()).toHaveValue('')
    expect(noPopover().getByRole('button', { name: t('filterBack') })).toBeInTheDocument()
    await user.keyboard('{Backspace}')
    expect(noPopover().queryByRole('button', { name: t('filterBack') })).toBeNull()
    expect(busca()).toHaveFocus()
    // No nível 1, Backspace com busca vazia não fecha o popover.
    await user.keyboard('{Backspace}')
    expect(botaoFiltros()).toHaveAttribute('aria-expanded', 'true')
  })

  test('Backspace no nível 2 sem busca interna (foco na lista) também volta', async () => {
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoFiltros())
    await user.click(linha(t('filterPriority')))
    await user.keyboard('{Backspace}')
    expect(busca()).toHaveFocus()
  })

  test('Esc fecha o popover e devolve o foco ao botão Filtros (nos dois níveis)', async () => {
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoFiltros())
    await user.keyboard('{Escape}')
    expect(screen.queryByTestId('board-filter-popover')).toBeNull()
    expect(botaoFiltros()).toHaveAttribute('aria-expanded', 'false')
    expect(botaoFiltros()).toHaveFocus()

    await user.click(botaoFiltros())
    await user.click(linha(t('filterPriority')))
    await user.keyboard('{Escape}')
    expect(screen.queryByTestId('board-filter-popover')).toBeNull()
    expect(botaoFiltros()).toHaveFocus()
  })

  test('reabrir começa no nível 1 com a busca vazia', async () => {
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoFiltros())
    await user.type(busca(), 'sta')
    await user.click(botaoFiltros())
    await user.click(botaoFiltros())
    expect(busca()).toHaveValue('')
  })
})

describe('P6 — popover aberto por fora (chip) e controlado', () => {
  function BarraControlada({ inicial }: { inicial: FilterMenuState }) {
    const [menu, setMenu] = useState<FilterMenuState>(inicial)
    const [filters, setFilters] = useState<BoardFilterState>({ ...baseFilters, status: 'DONE' })
    return (
      <div>
        {/* Como o chip do BoardScreen: abre o campo e, se ele já está aberto, fecha. */}
        <button type="button" data-board-filter-trigger onClick={() => setMenu(atual => atual?.field === 'status' ? null : { field: 'status' })}>chip</button>
        <span data-testid="estado">{menu === null ? 'fechado' : menu.field ?? 'nivel-1'}</span>
        <BoardCommandBar {...propsPadrao()} filters={filters} onFiltersChange={setFilters} filterMenu={menu} onFilterMenuChange={setMenu} />
      </div>
    )
  }

  test('abre direto no nível 2 do campo pedido e informa a troca de nível', async () => {
    const user = userEvent.setup()
    render(<BarraControlada inicial={{ field: 'status' }} />)
    expect(screen.getByRole('dialog', { name: t('filterFieldDialog', { field: t('filterStatus') }) })).toBeInTheDocument()
    expect(linha(t('statusDone'))).toHaveAttribute('aria-selected', 'true')
    await user.click(noPopover().getByRole('button', { name: t('filterBack') }))
    expect(screen.getByTestId('estado').textContent).toBe('nivel-1')
    await user.keyboard('{Escape}')
    expect(screen.getByTestId('estado').textContent).toBe('fechado')
  })

  test('clicar num gatilho marcado (chip) não conta como clique fora: o chip do campo aberto fecha o popover', async () => {
    const user = userEvent.setup()
    render(<BarraControlada inicial={null} />)
    await user.click(screen.getByRole('button', { name: 'chip' }))
    expect(screen.getByTestId('estado').textContent).toBe('status')
    expect(botaoFiltros()).toHaveAttribute('aria-expanded', 'true')
    // Se o mousedown no chip fechasse o popover, o clique o reabriria.
    await user.click(screen.getByRole('button', { name: 'chip' }))
    expect(screen.getByTestId('estado').textContent).toBe('fechado')
    expect(botaoFiltros()).toHaveAttribute('aria-expanded', 'false')
  })

  test('abrir os Filtros por fora fecha o Exibir (mesmo sem clique fora, como pelo teclado)', async () => {
    const user = userEvent.setup()
    render(<BarraControlada inicial={null} />)
    await user.click(screen.getByRole('button', { name: t('displayMenu') }))
    expect(screen.getByTestId('board-display-menu')).toBeInTheDocument()
    screen.getByRole('button', { name: 'chip' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.queryByTestId('board-display-menu')).toBeNull()
    expect(popover()).toBeInTheDocument()
  })
})

describe('P6 — popover em portal com posição fixa, dentro da tela', () => {
  const larguraOriginal = window.innerWidth
  const alturaOriginal = window.innerHeight
  const rectOriginal = HTMLElement.prototype.getBoundingClientRect
  function viewport(largura: number, altura: number) {
    Object.defineProperty(window, 'innerWidth', { value: largura, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: altura, configurable: true })
  }
  function retanguloDoBotaoFiltros(rect: { left: number; top: number; width: number; height: number }) {
    HTMLElement.prototype.getBoundingClientRect = function getBoundingClientRect(this: HTMLElement) {
      if (this.querySelector?.('button[aria-expanded]')?.textContent?.startsWith(t('filtersMenu'))) {
        return { x: rect.left, y: rect.top, left: rect.left, top: rect.top, width: rect.width, height: rect.height, right: rect.left + rect.width, bottom: rect.top + rect.height, toJSON: () => ({}) } as DOMRect
      }
      return rectOriginal.call(this)
    }
  }
  afterEach(() => {
    HTMLElement.prototype.getBoundingClientRect = rectOriginal
    viewport(larguraOriginal, alturaOriginal)
  })

  test('é desenhado fora da barra, direto no body, acima do Azy Agent (z-40)', async () => {
    const user = userEvent.setup()
    const { container } = renderBarra()
    await user.click(botaoFiltros())
    expect(container.contains(popover())).toBe(false)
    expect(popover().parentElement).toBe(document.body)
    expect(popover().style.position).toBe('fixed')
    expect(Number(popover().style.zIndex)).toBeGreaterThan(40)
  })

  test('em celular ocupa a largura com 16 px de margem e cabe na altura, com rolagem só na lista', async () => {
    viewport(390, 667)
    retanguloDoBotaoFiltros({ left: 120, top: 100, width: 90, height: 36 })
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoFiltros())
    expect(popover().style.left).toBe('16px')
    expect(popover().style.right).toBe('16px')
    expect(popover().style.top).toBe('144px')
    expect(popover().style.maxHeight).toBe('507px')
    expect(noPopover().getByRole('listbox').className).toContain('overflow-y-auto')
  })

  test('no desktop alinha ao botão e não passa da borda direita', async () => {
    viewport(1024, 768)
    retanguloDoBotaoFiltros({ left: 900, top: 10, width: 90, height: 36 })
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoFiltros())
    // 1024 − 360 − 16 = 648.
    expect(popover().style.left).toBe('648px')
    expect(popover().style.width).toBe('360px')
    expect(popover().style.top).toBe('54px')
  })

  test('clique dentro não fecha; clique fora fecha', async () => {
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoFiltros())
    fireEvent.mouseDown(linha(t('filterPriority')))
    expect(botaoFiltros()).toHaveAttribute('aria-expanded', 'true')
    fireEvent.mouseDown(document.body)
    expect(botaoFiltros()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByTestId('board-filter-popover')).toBeNull()
  })
})

// Correções da refutação do P6.
// D1: o botão focado que some ("Limpar" do nível 2, "Limpar tudo" do rodapé)
// não pode levar o foco para o <body> — senão Esc, ↑/↓ e Enter param, porque o
// teclado é tratado no próprio popover. O foco volta à busca (ou à lista).
// M06: o Esc do popover não pode vazar para quem escuta Esc na janela (modal,
// lightbox ou drawer aberto atrás), senão fecharia os dois de uma vez.
describe('P6 — refutação: o teclado continua valendo depois de qualquer ação dentro do popover (D1)', () => {
  test('nível 2 com busca: "Limpar" pelo teclado devolve o foco à busca; ↓ anda e Esc fecha e foca o botão Filtros', async () => {
    const user = userEvent.setup()
    const { ultima } = renderBarra({ filters: { ...baseFilters, status: 'DONE,BLOCKED' } })
    await user.click(botaoFiltros())
    await user.click(campo('status'))
    const limpar = noPopover().getByRole('button', { name: t('clear') })
    limpar.focus()
    await user.keyboard('{Enter}')
    expect(ultima()?.status).toBe('')
    expect(noPopover().queryByRole('button', { name: t('clear') })).toBeNull()
    expect(document.activeElement).not.toBe(document.body)
    expect(busca()).toHaveFocus()
    const antes = linhaAtiva()?.getAttribute('data-value')
    await user.keyboard('{ArrowDown}')
    expect(linhaAtiva()?.getAttribute('data-value')).not.toBe(antes)
    await user.keyboard('{Escape}')
    expect(screen.queryByTestId('board-filter-popover')).toBeNull()
    expect(botaoFiltros()).toHaveFocus()
  })

  test('nível 2 sem busca: "Limpar" pelo teclado devolve o foco à lista; ↓ + Enter marcam e Esc fecha', async () => {
    const user = userEvent.setup()
    const { ultima } = renderBarra({ filters: { ...baseFilters, priority: 'HIGH' } })
    await user.click(botaoFiltros())
    await user.click(campo('priority'))
    const limpar = noPopover().getByRole('button', { name: t('clear') })
    limpar.focus()
    await user.keyboard('{Enter}')
    expect(ultima()?.priority).toBe('')
    expect(noPopover().getByRole('listbox')).toHaveFocus()
    await user.keyboard('{ArrowDown}{Enter}')
    expect(ultima()?.priority).toBe('MEDIUM')
    await user.keyboard('{Escape}')
    expect(screen.queryByTestId('board-filter-popover')).toBeNull()
    expect(botaoFiltros()).toHaveFocus()
  })

  test('nível 1: "Limpar tudo" do rodapé pelo teclado devolve o foco à busca; Esc fecha e foca o botão Filtros', async () => {
    const user = userEvent.setup()
    const { ultima } = renderBarra({ filters: { ...baseFilters, priority: 'HIGH' } })
    await user.click(botaoFiltros())
    const limparTudo = noPopover().getByRole('button', { name: t('filterClearAll') })
    limparTudo.focus()
    await user.keyboard('{Enter}')
    expect(ultima()?.priority).toBe('')
    expect(noPopover().queryByRole('button', { name: t('filterClearAll') })).toBeNull()
    expect(busca()).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByTestId('board-filter-popover')).toBeNull()
    expect(botaoFiltros()).toHaveFocus()
  })

  test('clicar numa área sem foco dentro do popover (dica do rodapé) não tira o teclado do popover', async () => {
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoFiltros())
    await user.click(noPopover().getByText(t('filterKeysLevel1')))
    expect(botaoFiltros()).toHaveAttribute('aria-expanded', 'true')
    expect(document.activeElement).not.toBe(document.body)
    await user.keyboard('{Escape}')
    expect(screen.queryByTestId('board-filter-popover')).toBeNull()
    expect(botaoFiltros()).toHaveFocus()
  })
})

describe('P6 — refutação: Esc fecha só o popover (M06)', () => {
  test('o Esc do popover não chega a quem escuta Esc na janela (modal, lightbox ou drawer aberto atrás)', async () => {
    const fechados: string[] = []
    // Mesmo padrão do ItemModal/StoryModal/EpicModal: ouvinte de keydown na janela.
    const modalAtras = (event: KeyboardEvent) => { if (event.key === 'Escape') fechados.push('modal') }
    window.addEventListener('keydown', modalAtras)
    try {
      const user = userEvent.setup()
      renderBarra()
      await user.click(botaoFiltros())
      await user.click(campo('priority'))
      await user.keyboard('{Escape}')
      expect(screen.queryByTestId('board-filter-popover')).toBeNull()
      expect(fechados).toEqual([])
      // Sanidade: sem o popover, o mesmo Esc chega ao modal.
      await user.keyboard('{Escape}')
      expect(fechados).toEqual(['modal'])
    } finally {
      window.removeEventListener('keydown', modalAtras)
    }
  })
})

// D3: um campo que não é oferecido em "Campos" (módulos ocultos no projeto,
// catálogo vazio) pode ter valor gravado — por exemplo, vindo do Azy Agent
// (set_filters). O chip dele existe, então o popover abre no nível 2 do campo,
// com o valor marcado e o "Limpar"; o campo também aparece em "Em uso".
describe('P6 — refutação: campo com valor fora da lista de Campos (D3)', () => {
  function BarraComMenu({ inicial, filtros, mudancas }: { inicial: FilterMenuState; filtros: BoardFilterState; mudancas: BoardFilterState[] }) {
    const [menu, setMenu] = useState<FilterMenuState>(inicial)
    const [filters, setFilters] = useState<BoardFilterState>(filtros)
    return (
      <BoardCommandBar
        {...propsPadrao({ hideModules: true })}
        filters={filters} onFiltersChange={next => { mudancas.push(next); setFilters(next) }}
        filterMenu={menu} onFilterMenuChange={setMenu}
      />
    )
  }

  test('módulos ocultos com módulo gravado: o chip abre o nível 2 de Módulo, com o valor marcado, e o Limpar remove', async () => {
    const user = userEvent.setup()
    const mudancas: BoardFilterState[] = []
    render(<BarraComMenu inicial={{ field: 'moduleId' }} filtros={{ ...baseFilters, moduleId: 'module-1' }} mudancas={mudancas} />)
    expect(screen.getByRole('dialog', { name: t('filterFieldDialog', { field: t('filterModule') }) })).toBeInTheDocument()
    expect(linha('Pagamentos')).toHaveAttribute('aria-selected', 'true')
    await user.click(noPopover().getByRole('button', { name: t('clear') }))
    expect(mudancas[mudancas.length - 1]?.moduleId).toBe('')
    // Continua no nível 2 do campo (agora sem valor) até o usuário sair dele.
    expect(screen.getByRole('dialog', { name: t('filterFieldDialog', { field: t('filterModule') }) })).toBeInTheDocument()
    expect(linha('Pagamentos')).toHaveAttribute('aria-selected', 'false')
  })

  test('no nível 1, o campo oculto com valor aparece em "Em uso" (como o chip e o contador) e não em "Campos"', async () => {
    const user = userEvent.setup()
    render(<BarraComMenu inicial={{ field: null }} filtros={{ ...baseFilters, moduleId: 'module-1' }} mudancas={[]} />)
    expect(grupo(t('filterGroupInUse')).getAllByRole('option').map(option => option.getAttribute('data-field'))).toEqual(['moduleId'])
    expect(grupo(t('filterGroupFields')).getAllByRole('option').some(option => option.getAttribute('data-field') === 'moduleId')).toBe(false)
    await user.click(campo('moduleId'))
    expect(screen.getByRole('dialog', { name: t('filterFieldDialog', { field: t('filterModule') }) })).toBeInTheDocument()
  })

  test('campo oculto SEM valor não abre o nível 2 (não há chip para ele)', () => {
    render(<BarraComMenu inicial={{ field: 'moduleId' }} filtros={baseFilters} mudancas={[]} />)
    expect(screen.getByRole('dialog', { name: t('filtersMenu') })).toBeInTheDocument()
  })
})

// Bônus da refutação: sem centros de custo cadastrados, o nível 2 de Centro de
// custo mostra o aviso neutro (equivalente à opção desabilitada do select antigo),
// sem ser clicável, e o sentinela "Sem centro de custo" continua escolhível.
describe('P6 — refutação: Centro de custo sem cadastro', () => {
  test('mostra "Nenhum centro de custo cadastrado" sem linha clicável e mantém o sentinela', async () => {
    const user = userEvent.setup()
    const { ultima } = renderBarra({ costCenters: [] })
    await user.click(botaoFiltros())
    await user.click(linha(t('filterCostCenter')))
    expect(noPopover().getAllByRole('option').map(option => option.getAttribute('data-value'))).toEqual([EMPTY_FILTER_VALUE])
    expect(noPopover().getByText(t('noCostCenters'))).toBeInTheDocument()
    expect(noPopover().getByText(t('noCostCenters')).closest('[role="option"], button')).toBeNull()
    await user.click(linha(t('noCostCenter')))
    expect(ultima()?.costCenterId).toBe(EMPTY_FILTER_VALUE)
  })
})

// Refutação no navegador (P6), item 5: num campo de vários valores com valor já
// marcado, cada valor mostra a contagem POR FACETA — quantos cards têm aquele
// valor considerando os OUTROS campos (não a união com o que já está marcado).
// O rótulo acessível diz isso.
describe('P6 — refutação: contagem por faceta nos campos de vários valores', () => {
  test('com Em andamento marcado, Concluída mostra só os cards concluídos (1), não a união (3); o rótulo explica', async () => {
    const user = userEvent.setup()
    renderBarra({ filters: { ...baseFilters, status: 'IN_PROGRESS' } })
    await user.click(botaoFiltros())
    await user.click(campo('status'))
    expect(linha(t('statusDone'))).toHaveAccessibleName(`${t('statusDone')}, ${t('filterCardCount', { count: 1 })}`)
    expect(linha(t('statusInProgress'))).toHaveAccessibleName(`${t('statusInProgress')}, ${t('filterCardCount', { count: 2 })}`)
    // Texto em pt-BR preso aqui: a contagem é "com este valor, considerando os outros filtros".
    expect(t('filterCardCount', { count: 1 })).toBe('1 card com este valor, considerando os outros filtros')
    expect(t('filterCardCount', { count: 3 })).toBe('3 cards com este valor, considerando os outros filtros')
    // O rápido "Bloqueados" segue a mesma regra: 1 card bloqueado.
    await user.click(noPopover().getByRole('button', { name: t('filterBack') }))
    expect(linha(t('filterQuickBlocked'))).toHaveAccessibleName(`${t('filterQuickBlocked')}, ${t('filterCardCount', { count: 1 })}`)
  })
})

// Submenu lateral (2026-12-11): o nível 2 abre ao lado do nível 1, que continua
// aberto com o campo destacado; o painel ativo (onde está o foco) é o
// `board-filter-popover` e o nível 1, enquanto o submenu está aberto, é o
// `board-filter-fields`.
describe('Filtros — nível 2 em submenu ao lado do nível 1', () => {
  const nivel1 = () => within(screen.getByTestId('board-filter-fields'))
  const campoNoNivel1 = (chave: string) => nivel1().getAllByRole('option').find(option => option.getAttribute('data-field') === chave)!

  test('abrir um campo mantém o nível 1 visível, com o campo destacado; outro campo troca o submenu; clicar no aberto o mantém', async () => {
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoFiltros())
    await user.click(linha(t('filterPriority')))
    expect(screen.getByRole('dialog', { name: t('filterFieldDialog', { field: t('filterPriority') }) })).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: t('filtersMenu') })).toBeInTheDocument()
    expect(campoNoNivel1('priority')).toHaveAttribute('data-open', 'true')
    expect(campoNoNivel1('priority')).toHaveAttribute('aria-expanded', 'true')

    await user.click(campoNoNivel1('status'))
    expect(screen.getByRole('dialog', { name: t('filterFieldDialog', { field: t('filterStatus') }) })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: t('filterFieldDialog', { field: t('filterPriority') }) })).toBeNull()
    expect(campoNoNivel1('status')).toHaveAttribute('data-open', 'true')
    expect(campoNoNivel1('priority')).not.toHaveAttribute('data-open')

    // Clicar de novo no campo aberto (como depois de abri-lo pelo hover) não fecha.
    await user.click(campoNoNivel1('status'))
    expect(screen.getByRole('dialog', { name: t('filterFieldDialog', { field: t('filterStatus') }) })).toBeInTheDocument()
  })

  test('passar o mouse num campo abre o submenu após um instante; sair antes cancela', async () => {
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoFiltros())
    // Cruzar a linha rapidamente não abre nada.
    fireEvent.mouseEnter(linha(t('filterSprint')))
    fireEvent.mouseLeave(linha(t('filterSprint')))
    await new Promise(resolve => setTimeout(resolve, HOVER_OPEN_DELAY + 50))
    expect(screen.queryByTestId('board-filter-fields')).toBeNull()

    await user.hover(linha(t('filterPriority')))
    await waitFor(() => expect(screen.getByRole('dialog', { name: t('filterFieldDialog', { field: t('filterPriority') }) })).toBeInTheDocument())
    expect(campoNoNivel1('priority')).toHaveAttribute('data-open', 'true')
    // Hover em outro campo troca o submenu.
    await user.hover(campoNoNivel1('status'))
    await waitFor(() => expect(screen.getByRole('dialog', { name: t('filterFieldDialog', { field: t('filterStatus') }) })).toBeInTheDocument())
    // O clique depois do hover mantém o submenu aberto.
    await user.click(campoNoNivel1('status'))
    expect(campoNoNivel1('status')).toHaveAttribute('data-open', 'true')
  })

  test('marcar no submenu atualiza o resumo do campo e os Rápidos do nível 1 ao lado', async () => {
    const user = userEvent.setup()
    const { ultima } = renderBarra()
    await user.click(botaoFiltros())
    await user.click(linha(t('filterStatus')))
    await user.click(linha(t('statusBlocked')))
    expect(ultima()?.status).toBe('BLOCKED')
    expect(nivel1().getByRole('option', { name: (nome: string) => nome.startsWith(t('filterQuickBlocked')) })).toHaveAttribute('aria-selected', 'true')
    expect(campoNoNivel1('status')).toHaveAccessibleName(`${t('filterStatus')}: ${t('statusBlocked')}`)
  })

  test('a busca do nível 1 é preservada ao abrir um campo', async () => {
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoFiltros())
    await user.type(busca(), 'priori')
    await user.keyboard('{Enter}')
    expect(screen.getByRole('dialog', { name: t('filterFieldDialog', { field: t('filterPriority') }) })).toBeInTheDocument()
    expect(nivel1().getByRole('searchbox')).toHaveValue('priori')
  })

  test('teclado: → abre o campo da linha ativa e ← volta ao nível 1 com foco na busca', async () => {
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoFiltros())
    // Rápidos (3 linhas) e depois o primeiro campo, Squad.
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}')
    expect(linhaAtiva()?.getAttribute('data-field')).toBe('squadId')
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('dialog', { name: t('filterFieldDialog', { field: t('filterSquad') }) })).toBeInTheDocument()
    expect(noPopover().getByRole('listbox')).toHaveFocus()
    await user.keyboard('{ArrowLeft}')
    expect(screen.queryByTestId('board-filter-fields')).toBeNull()
    expect(busca()).toHaveFocus()
  })

  test('voltar a um campo já aberto nesta abertura não reconta; reabrir o popover reconta', async () => {
    const user = userEvent.setup()
    const chamadas: BoardFilterState[] = []
    renderBarra({ countCardsForFilters: filters => { chamadas.push(filters); return contarCards(filters) } })
    await user.click(botaoFiltros())
    await user.click(linha(t('filterStatus')))
    await user.click(campoNoNivel1('priority'))
    chamadas.length = 0
    await user.click(campoNoNivel1('status'))
    expect(linha(t('statusDone'))).toHaveAccessibleName(`${t('statusDone')}, ${t('filterCardCount', { count: 1 })}`)
    expect(chamadas).toHaveLength(0)
    // Fechar e reabrir: população pode ter mudado, então conta de novo.
    await user.keyboard('{Escape}')
    await user.click(botaoFiltros())
    await user.click(linha(t('filterStatus')))
    expect(chamadas.filter(filters => filters.status !== '' && filters.assigneeId === '' && filters.updatedWithin === '').length).toBeGreaterThanOrEqual(7)
  })

  test('mudar outro campo com o submenu aberto reconta os valores (a população mudou)', async () => {
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoFiltros())
    await user.click(linha(t('filterStatus')))
    expect(linha(t('statusInProgress'))).toHaveAccessibleName(`${t('statusInProgress')}, ${t('filterCardCount', { count: 2 })}`)
    // Atribuídos a mim (Ana) no nível 1 ao lado: só 1 card em andamento é dela.
    await user.click(nivel1().getByRole('option', { name: (nome: string) => nome.startsWith(t('filterQuickMine')) }))
    expect(linha(t('statusInProgress'))).toHaveAccessibleName(`${t('statusInProgress')}, ${t('filterCardCount', { count: 1 })}`)
  })

  test('clique no nível 1 com o submenu aberto não fecha o popover', async () => {
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoFiltros())
    await user.click(linha(t('filterPriority')))
    fireEvent.mouseDown(nivel1().getByRole('searchbox'))
    expect(botaoFiltros()).toHaveAttribute('aria-expanded', 'true')
    fireEvent.mouseDown(document.body)
    expect(botaoFiltros()).toHaveAttribute('aria-expanded', 'false')
  })
})
