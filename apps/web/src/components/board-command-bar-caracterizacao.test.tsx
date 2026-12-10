// Testes de caracterização (P0 do redesenho da barra do board).
// Prendem o comportamento atual da barra de comando: badge de filtros,
// abertura/fechamento dos popovers, squad duplicado na barra e as ações do
// menu Opções e da barra (cronograma, exportar, expandir/recolher, densidade,
// arquivados e menu Criar). Devem continuar passando após o redesenho.
// P5: o menu "Opções" virou "Exibir" (BoardDisplayMenu): os testes abrem o
// Exibir, os controles de exibição são switches (role="switch" + aria-checked)
// ou controles segmentados, e a densidade saiu da barra para dentro do Exibir.
// P6: o popover Filtros virou dois níveis (campos → valores) num portal no
// <body>: os testes abrem o campo e marcam o valor (antes: selects e botões no
// próprio contêiner do botão) e o "Limpar N" do cabeçalho virou "Limpar tudo"
// no rodapé. As asserções de efeito (campo gravado, preferências preservadas,
// exclusão mútua, clique dentro/fora) são as mesmas.
// Inventário: A3-01, A3-02, A3-03, A3-12, A5-02, A5-03, A5-04, A5-08, A5-12,
// A5-13, A5-14, A5-15.
import { screen } from '../test/setup'
import { beforeEach, describe, expect, test } from 'bun:test'
import { fireEvent, render, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type ComponentProps } from 'react'
import i18n from '../i18n'
import { BoardCommandBar } from './BoardCommandBar'
import type { BoardFilterState } from './BoardFilters'

const t = (key: string) => i18n.t(key, { ns: 'board' })

const baseFilters: BoardFilterState = {
  moduleId: '', sprintId: '', assigneeId: '', types: [], tagIds: [], versionId: '', priority: '', status: '',
  authorId: '', costCenterId: '', updatedWithin: '', hideEmptyEpics: false, hideEmptyStories: false, squadId: '',
  showSubtasks: false, storyDisplay: 'lanes', moduleViewMode: 'hierarchy',
}

type BarProps = ComponentProps<typeof BoardCommandBar>

const noop = () => {}

function propsPadrao(overrides: Partial<BarProps> = {}): BarProps {
  return {
    view: 'kanban',
    onViewChange: noop,
    density: 'comfortable',
    onDensityChange: noop,
    modules: [],
    boardMode: 'HIERARCHICAL',
    sprints: [],
    members: [],
    squads: [],
    tags: [],
    versions: [],
    costCenters: [],
    filters: baseFilters,
    onFiltersChange: noop,
    onExpandAll: noop,
    onCollapseAll: noop,
    onOpenArchived: noop,
    onCreate: noop,
    ...overrides,
  }
}

// Barra com filtros em estado: o componente é controlado pelo BoardScreen.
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
  render(<BarraComEstado overrides={overrides} mudancas={mudancas} />)
  return { mudancas, ultima: () => mudancas[mudancas.length - 1] }
}

const botaoFiltros = () => screen.getByRole('button', { name: /^Filtros/ })
const botaoExibir = () => screen.getByRole('button', { name: t('displayMenu') })
const botaoCriar = () => screen.getByRole('button', { name: t('create') })

// P6 — o popover Filtros também é desenhado num portal no <body>.
const popoverFiltros = () => within(screen.getByTestId('board-filter-popover'))
// Abre (se preciso) o popover Filtros no nível 2 do campo e devolve a linha do valor.
function linhaDoValor(campo: string, valor: string) {
  if (!screen.queryByTestId('board-filter-popover')) fireEvent.click(botaoFiltros())
  const voltar = popoverFiltros().queryByRole('button', { name: t('filterBack') })
  if (voltar) fireEvent.click(voltar)
  fireEvent.click(popoverFiltros().getAllByRole('option').find(option => option.getAttribute('data-field') === campo)!)
  return popoverFiltros().getAllByRole('option').find(option => option.getAttribute('data-value') === valor)!
}

// O popover do Exibir é renderizado dentro do contêiner do próprio botão.
// P5 — o menu Exibir é desenhado num portal no <body>, fora do contêiner do botão.
const popoverExibir = () => within(screen.getByTestId('board-display-menu'))
// Controle segmentado do Exibir (role="group" com aria-label) e a opção dentro dele.
const opcaoSegmentada = (grupo: string, opcao: string) =>
  within(screen.getByRole('group', { name: grupo })).getByRole('button', { name: opcao })

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
})

describe('caracterização A3-01 — badge do botão Filtros', () => {
  test('sem filtro ativo, o botão não mostra contador', () => {
    renderBarra()
    expect(botaoFiltros().textContent).toBe(t('filtersMenu'))
  })

  test('o badge mostra countActiveBoardFilters: status múltiplo conta 1 e preferências de exibição não contam', () => {
    renderBarra({ filters: { ...baseFilters, status: 'IN_PROGRESS,DONE', priority: 'HIGH', showSubtasks: true, moduleViewMode: 'tabs' } })
    expect(botaoFiltros().textContent).toBe(`${t('filtersMenu')}2`)
  })

  // P5: mudou de propósito — ocultar épicos/histórias vazios virou preferência do
  // Exibir e não entra mais no badge (antes contava com histórias em lanes).
  test('ocultar épicos e histórias vazios não entram no badge (lanes ou cards)', () => {
    renderBarra({ filters: { ...baseFilters, hideEmptyEpics: true, hideEmptyStories: true, storyDisplay: 'lanes' } })
    expect(botaoFiltros().textContent).toBe(t('filtersMenu'))
    expect(screen.queryByRole('button', { name: t('clearAllFilters') })).toBeNull()
  })

  test('ocultar histórias vazias com histórias como cards também não entra no badge', () => {
    renderBarra({ filters: { ...baseFilters, hideEmptyStories: true, storyDisplay: 'cards' } })
    expect(botaoFiltros().textContent).toBe(t('filtersMenu'))
  })

  // P6: mudou de propósito — a prioridade e o tipo são marcados no nível 2 do
  // popover (antes: select e botão de tipo no painel).
  test('o badge acompanha a mudança feita dentro do popover', async () => {
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoFiltros())
    await user.click(linhaDoValor('priority', 'HIGH'))
    await user.click(linhaDoValor('types', 'BUG'))
    expect(botaoFiltros().textContent).toBe(`${t('filtersMenu')}2`)
  })
})

describe('caracterização A3-03 — popover Filtros', () => {
  // P6: mudou de propósito — o "Limpar N" do cabeçalho virou "Limpar tudo" no
  // rodapé do nível 1 (o número continua no badge do botão).
  test('mostra "Limpar tudo" no rodapé e não traz os controles de exibição', async () => {
    const user = userEvent.setup()
    const { ultima } = renderBarra({ filters: { ...baseFilters, priority: 'HIGH', squadId: 'squad-1', showSubtasks: true } })

    await user.click(botaoFiltros())
    expect(botaoFiltros()).toHaveAttribute('aria-expanded', 'true')
    expect(botaoFiltros().textContent).toBe(`${t('filtersMenu')}2`)

    const limparCabecalho = popoverFiltros().getByRole('button', { name: t('filterClearAll') })
    // P6: o rótulo antigo "Ocultar subtasks" saiu do i18n junto com o painel que
    // o usava; a ausência é verificada pelo rótulo atual do switch de subtasks.
    expect(screen.queryByRole('button', { name: t('showSubtasks') })).toBeNull()
    expect(screen.queryByRole('button', { name: t('moduleViewTabs') })).toBeNull()
    expect(screen.queryByRole('button', { name: t('expandAll') })).toBeNull()
    // P5: os controles de exibição agora são switches e só existem no Exibir.
    expect(screen.queryByRole('switch')).toBeNull()

    await user.click(limparCabecalho)
    expect(ultima()?.priority).toBe('')
    expect(ultima()?.squadId).toBe('')
    expect(ultima()?.showSubtasks).toBe(true)
  })

  // P5 — reforço do teste acima, que procura rótulos antigos (hideSubtasks,
  // moduleViewTabs) que nem existem mais no Exibir. Aqui a busca é pelos
  // controles atuais: switches e os segmentados de Módulos, Histórias e
  // Densidade (role="group" com rótulo), além dos botões de exibição, antigos e novos.
  const cenarios: Array<[string, Partial<BarProps>]> = [
    ['Board + HIERARCHICAL', { view: 'kanban', boardMode: 'HIERARCHICAL' }],
    ['Unificado + HIERARCHICAL', { view: 'unified', boardMode: 'HIERARCHICAL' }],
    ['Árvore + HIERARCHICAL', { view: 'tree', boardMode: 'HIERARCHICAL' }],
    ['Board + SIMPLE', { view: 'kanban', boardMode: 'SIMPLE' }],
  ]
  for (const [cenario, overrides] of cenarios) {
    test(`não contém nenhum controle de exibição (${cenario})`, async () => {
      const user = userEvent.setup()
      renderBarra({
        ...overrides,
        filters: { ...baseFilters, status: 'DONE', showSubtasks: true, hideEmptyEpics: true, hideEmptyStories: true, storyDisplay: 'cards', moduleViewMode: 'tabs' },
        onRecalculate: noop,
        onToggleCriticalPath: noop,
        criticalPathAvailable: true,
      })
      await user.click(botaoFiltros())
      // P6: o popover Filtros é desenhado num portal no <body> (antes, dentro do
      // contêiner do botão); a busca é por todo o popover, nos dois níveis.
      const popover = popoverFiltros()
      // Sanidade: o popover está aberto e com os filtros de conteúdo.
      expect(popover.getAllByRole('option').some(option => option.getAttribute('data-field') === 'priority')).toBe(true)

      expect(popover.queryAllByRole('switch')).toHaveLength(0)
      expect(popover.queryByRole('group', { name: t('moduleModeLabel') })).toBeNull()
      expect(popover.queryByRole('group', { name: t('displayStories') })).toBeNull()
      expect(popover.queryByRole('group', { name: t('density') })).toBeNull()
      expect(popover.queryByTestId('board-display-menu')).toBeNull()
      // P6: 'hideSubtasks', 'showStoriesAsCards' e 'showStoriesAsLanes' saíram da
      // lista porque os rótulos foram removidos do i18n com o painel antigo
      // (t() devolveria a própria chave e a ausência seria trivial).
      for (const rotulo of [
        'showSubtasks', 'hideEmptyEpics', 'hideEmptyBranches',
        'hideEmptyStories', 'moduleViewHierarchy', 'moduleViewTabs', 'displayModulesTabs', 'displayStoriesLanes',
        'displayStoriesCards', 'comfortable', 'compact', 'expandAll', 'collapseAll', 'scheduleRecalculate',
        'scheduleCriticalPath', 'displayRestoreDefaults',
      ]) {
        expect({ rotulo, achou: popover.queryByRole('button', { name: t(rotulo) }) !== null }).toEqual({ rotulo, achou: false })
      }
      // P6 — e no nível 2 (campo Status) também não há controle de exibição.
      fireEvent.click(popover.getAllByRole('option').find(option => option.getAttribute('data-field') === 'status')!)
      expect(popoverFiltros().queryAllByRole('switch')).toHaveLength(0)
      expect(popoverFiltros().queryByTestId('board-display-menu')).toBeNull()
      // E o Exibir continua fechado: nada disso vazou da barra para cá.
      expect(botaoExibir()).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryAllByRole('switch')).toHaveLength(0)
    })
  }
})

describe('caracterização A3-01/A5-01 — Filtros e Exibir são mutuamente exclusivos', () => {
  test('abrir Filtros fecha Exibir e abrir Exibir fecha Filtros', async () => {
    const user = userEvent.setup()
    renderBarra()

    await user.click(botaoExibir())
    expect(botaoExibir()).toHaveAttribute('aria-expanded', 'true')

    await user.click(botaoFiltros())
    expect(botaoFiltros()).toHaveAttribute('aria-expanded', 'true')
    expect(botaoExibir()).toHaveAttribute('aria-expanded', 'false')

    await user.click(botaoExibir())
    expect(botaoExibir()).toHaveAttribute('aria-expanded', 'true')
    expect(botaoFiltros()).toHaveAttribute('aria-expanded', 'false')
  })

  // Pelo teclado não há mousedown: a exclusão vem do próprio botão, não do
  // "clique fora". No mouse os dois mecanismos se sobrepõem.
  test('pelo teclado (Enter, sem mousedown) a exclusão também vale nos dois sentidos', async () => {
    const user = userEvent.setup()
    renderBarra()

    botaoExibir().focus()
    await user.keyboard('{Enter}')
    expect(botaoExibir()).toHaveAttribute('aria-expanded', 'true')

    botaoFiltros().focus()
    await user.keyboard('{Enter}')
    expect(botaoFiltros()).toHaveAttribute('aria-expanded', 'true')
    expect(botaoExibir()).toHaveAttribute('aria-expanded', 'false')

    botaoExibir().focus()
    await user.keyboard('{Enter}')
    expect(botaoExibir()).toHaveAttribute('aria-expanded', 'true')
    expect(botaoFiltros()).toHaveAttribute('aria-expanded', 'false')
  })

  test('clicar de novo no mesmo botão fecha o popover', async () => {
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoFiltros())
    await user.click(botaoFiltros())
    expect(botaoFiltros()).toHaveAttribute('aria-expanded', 'false')
  })
})

describe('caracterização A3-02 — clique fora fecha os popovers', () => {
  // P6: o alvo do mousedown "dentro" passou a ser a linha do campo Prioridade
  // no popover em portal (antes, o select de prioridade).
  test('mousedown fora fecha Filtros; mousedown dentro do popover o mantém aberto', async () => {
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoFiltros())

    fireEvent.mouseDown(popoverFiltros().getAllByRole('option').find(option => option.getAttribute('data-field') === 'priority')!)
    expect(botaoFiltros()).toHaveAttribute('aria-expanded', 'true')
    fireEvent.mouseDown(popoverFiltros().getByRole('searchbox'))
    expect(botaoFiltros()).toHaveAttribute('aria-expanded', 'true')

    fireEvent.mouseDown(document.body)
    expect(botaoFiltros()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByTestId('board-filter-popover')).toBeNull()
  })

  test('mousedown fora fecha Exibir', async () => {
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoExibir())
    expect(botaoExibir()).toHaveAttribute('aria-expanded', 'true')
    // mousedown dentro do menu Exibir o mantém aberto.
    fireEvent.mouseDown(screen.getByTestId('board-display-menu'))
    expect(botaoExibir()).toHaveAttribute('aria-expanded', 'true')

    fireEvent.mouseDown(document.body)
    expect(botaoExibir()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByTestId('board-display-menu')).toBeNull()
  })

  test('mousedown fora fecha o menu Criar', async () => {
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoCriar())
    expect(botaoCriar()).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: t('typeTask') })).toBeInTheDocument()

    fireEvent.mouseDown(document.body)
    expect(botaoCriar()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: t('typeTask') })).toBeNull()
  })
})

describe('caracterização A3-12 — squad da barra e do popover são o mesmo campo', () => {
  const squads = [{ id: 'squad-1', name: 'Squad A' }, { id: 'squad-2', name: 'Squad B' }]

  test('mudar na barra reflete no popover e vice-versa (campo squadId)', async () => {
    const user = userEvent.setup()
    const { ultima } = renderBarra({ squads })

    // Fora do popover existe só o select da barra, com "Todos os squads".
    const daBarra = screen.getByRole('combobox', { name: t('filterSquad') })
    expect(within(daBarra).getByRole('option', { name: t('allSquads') })).toBeInTheDocument()

    await user.selectOptions(daBarra, 'squad-1')
    expect(ultima()?.squadId).toBe('squad-1')
    expect(botaoFiltros().textContent).toBe(`${t('filtersMenu')}1`)

    // P6: mudou de propósito — no popover o squad é o campo Squad do nível 2
    // (rádio), não mais um segundo select; continua sendo o mesmo `squadId`.
    await user.click(botaoFiltros())
    expect(screen.getAllByRole('combobox', { name: t('filterSquad') })).toHaveLength(1)
    expect(linhaDoValor('squadId', 'squad-1')).toHaveAttribute('aria-selected', 'true')
    expect(linhaDoValor('squadId', 'squad-2')).toHaveAttribute('aria-selected', 'false')

    await user.click(linhaDoValor('squadId', 'squad-2'))
    expect(ultima()?.squadId).toBe('squad-2')
    expect((daBarra as HTMLSelectElement).value).toBe('squad-2')
    expect(linhaDoValor('squadId', 'squad-2')).toHaveAttribute('aria-selected', 'true')
    expect(linhaDoValor('squadId', 'squad-1')).toHaveAttribute('aria-selected', 'false')
  })

  test('sem squads no projeto, a barra não mostra o select de squad', () => {
    renderBarra({ squads: [] })
    expect(screen.queryByRole('combobox', { name: t('filterSquad') })).toBeNull()
  })
})

describe('caracterização A5-02 — Recalcular datas', () => {
  test('o botão chama a ação de recálculo', async () => {
    const user = userEvent.setup()
    let chamadas = 0
    renderBarra({ onRecalculate: () => { chamadas++ } })
    await user.click(botaoExibir())
    // P5: os grupos "Cronograma" e "Dados" viraram a seção "Cronograma e dados".
    expect(screen.getByText(t('displayScheduleData'))).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: t('scheduleRecalculate') }))
    expect(chamadas).toBe(1)
  })

  test('durante o recálculo fica desabilitado e com spinner', async () => {
    const user = userEvent.setup()
    renderBarra({ onRecalculate: noop, recalculating: true })
    await user.click(botaoExibir())

    const botao = screen.getByRole('button', { name: t('scheduleRecalculate') })
    expect(botao).toBeDisabled()
    expect(botao.querySelector('.animate-spin')).not.toBeNull()
  })

  test('fora do recálculo fica habilitado e sem spinner', async () => {
    const user = userEvent.setup()
    renderBarra({ onRecalculate: noop, recalculating: false })
    await user.click(botaoExibir())

    const botao = screen.getByRole('button', { name: t('scheduleRecalculate') })
    expect(botao).toBeEnabled()
    expect(botao.querySelector('.animate-spin')).toBeNull()
  })

  test('sem ações de cronograma, o grupo Cronograma não aparece', async () => {
    const user = userEvent.setup()
    renderBarra()
    await user.click(botaoExibir())
    // P5: com Cronograma e Dados numa seção só, ela some quando não há nenhuma das ações.
    expect(screen.queryByText(t('displayScheduleData'))).toBeNull()
    expect(screen.queryByRole('button', { name: t('scheduleRecalculate') })).toBeNull()
  })
})

describe('caracterização A5-03 — Caminho crítico', () => {
  test('é um switch com aria-checked refletindo o estado e chama o toggle', async () => {
    const user = userEvent.setup()
    let chamadas = 0
    renderBarra({ onToggleCriticalPath: () => { chamadas++ }, criticalPathAvailable: true, criticalPathActive: false })
    await user.click(botaoExibir())

    const chave = screen.getByRole('switch', { name: t('scheduleCriticalPath') })
    expect(chave).toHaveAttribute('aria-checked', 'false')
    expect(chave).toBeEnabled()
    await user.click(chave)
    expect(chamadas).toBe(1)
  })

  test('ativo: aria-checked true', async () => {
    const user = userEvent.setup()
    renderBarra({ onToggleCriticalPath: noop, criticalPathAvailable: true, criticalPathActive: true })
    await user.click(botaoExibir())
    expect(screen.getByRole('switch', { name: t('scheduleCriticalPath') })).toHaveAttribute('aria-checked', 'true')
  })

  test('sem dependências nos cards exibidos fica desabilitado', async () => {
    const user = userEvent.setup()
    let chamadas = 0
    renderBarra({ onToggleCriticalPath: () => { chamadas++ }, criticalPathAvailable: false, criticalPathActive: false })
    await user.click(botaoExibir())

    const chave = screen.getByRole('switch', { name: t('scheduleCriticalPath') })
    expect(chave).toBeDisabled()
    await user.click(chave)
    expect(chamadas).toBe(0)
  })

  test('já ativo continua habilitado (para desligar) mesmo sem dependências disponíveis', async () => {
    const user = userEvent.setup()
    renderBarra({ onToggleCriticalPath: noop, criticalPathAvailable: false, criticalPathActive: true })
    await user.click(botaoExibir())
    expect(screen.getByRole('switch', { name: t('scheduleCriticalPath') })).toBeEnabled()
  })

  test('sem o callback (como na árvore), o switch não aparece', async () => {
    const user = userEvent.setup()
    renderBarra({ view: 'tree', onRecalculate: noop })
    await user.click(botaoExibir())
    expect(screen.queryByRole('switch', { name: t('scheduleCriticalPath') })).toBeNull()
    expect(screen.getByRole('button', { name: t('scheduleRecalculate') })).toBeInTheDocument()
  })
})

describe('caracterização A5-04 — Exportar dados', () => {
  test('em Exibir → Cronograma e dados, exportar fecha o popover e chama onOpenExport', async () => {
    const user = userEvent.setup()
    let chamadas = 0
    renderBarra({ onOpenExport: () => { chamadas++ } })
    await user.click(botaoExibir())
    expect(popoverExibir().getByText(t('displayScheduleData'))).toBeInTheDocument()

    await user.click(popoverExibir().getByRole('button', { name: t('exportData') }))
    expect(chamadas).toBe(1)
    expect(botaoExibir()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByTestId('board-display-menu')).toBeNull()
  })

  test('o ícone de exportar na barra também chama onOpenExport', async () => {
    const user = userEvent.setup()
    let chamadas = 0
    renderBarra({ onOpenExport: () => { chamadas++ } })
    await user.click(screen.getByRole('button', { name: t('exportData') }))
    expect(chamadas).toBe(1)
  })

  test('sem onOpenExport, não há exportar na barra nem em Exibir', async () => {
    const user = userEvent.setup()
    renderBarra()
    expect(screen.queryByRole('button', { name: t('exportData') })).toBeNull()
    await user.click(botaoExibir())
    expect(screen.queryByRole('button', { name: t('exportData') })).toBeNull()
    expect(screen.queryByText(t('displayScheduleData'))).toBeNull()
  })
})

describe('caracterização A5-08 — Expandir/Recolher tudo', () => {
  test('em Exibir (Board + HIERARCHICAL) chamam os callbacks correspondentes', async () => {
    const user = userEvent.setup()
    const chamadas: string[] = []
    renderBarra({ onExpandAll: () => chamadas.push('expandir'), onCollapseAll: () => chamadas.push('recolher') })
    await user.click(botaoExibir())

    await user.click(screen.getByRole('button', { name: t('collapseAll') }))
    await user.click(screen.getByRole('button', { name: t('expandAll') }))
    expect(chamadas).toEqual(['recolher', 'expandir'])
  })

  for (const [cenario, overrides] of [
    ['Unificado', { view: 'unified' }],
    ['Árvore', { view: 'tree' }],
    ['projeto SIMPLE', { boardMode: 'SIMPLE' }],
  ] as Array<[string, Partial<BarProps>]>) {
    test(`não aparecem em Exibir no cenário ${cenario}`, async () => {
      const user = userEvent.setup()
      renderBarra(overrides)
      await user.click(botaoExibir())
      expect(screen.queryByRole('button', { name: t('expandAll') })).toBeNull()
      expect(screen.queryByRole('button', { name: t('collapseAll') })).toBeNull()
    })
  }
})

describe('caracterização A5-12 — controles de exibição em Exibir dependem só de HIERARCHICAL', () => {
  // P5: os botões de ícone viraram controles segmentados (Módulos: Hierarquia/Abas;
  // Histórias: Raias/Cards) e switches com rótulo (role="switch" + aria-checked).
  test('Board + HIERARCHICAL: módulos como abas, histórias como cards e vazios', async () => {
    const user = userEvent.setup()
    renderBarra({ view: 'kanban', boardMode: 'HIERARCHICAL' })
    await user.click(botaoExibir())
    expect(opcaoSegmentada(t('moduleModeLabel'), t('displayModulesTabs'))).toBeInTheDocument()
    expect(opcaoSegmentada(t('displayStories'), t('displayStoriesCards'))).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: t('hideEmptyEpics') })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('switch', { name: t('hideEmptyStories') })).toHaveAttribute('aria-checked', 'false')
  })

  test('Unificado + HIERARCHICAL: mantém histórias como cards (fora do Board)', async () => {
    const user = userEvent.setup()
    renderBarra({ view: 'unified', boardMode: 'HIERARCHICAL' })
    await user.click(botaoExibir())
    expect(opcaoSegmentada(t('displayStories'), t('displayStoriesCards'))).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: t('showSubtasks') })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: t('moduleModeLabel') })).toBeNull()
  })

  test('Árvore + HIERARCHICAL: mostra ramos vazios e histórias vazias', async () => {
    const user = userEvent.setup()
    renderBarra({ view: 'tree', boardMode: 'HIERARCHICAL' })
    await user.click(botaoExibir())
    expect(screen.getByRole('switch', { name: t('hideEmptyBranches') })).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: t('hideEmptyStories') })).toBeInTheDocument()
  })

  for (const view of ['kanban', 'unified', 'tree'] as const) {
    test(`projeto SIMPLE na visão ${view}: nenhum controle dependente de hierarquia`, async () => {
      const user = userEvent.setup()
      renderBarra({ view, boardMode: 'SIMPLE' })
      await user.click(botaoExibir())
      expect(screen.queryByRole('group', { name: t('moduleModeLabel') })).toBeNull()
      expect(screen.queryByRole('group', { name: t('displayStories') })).toBeNull()
      expect(screen.queryByRole('switch', { name: t('hideEmptyEpics') })).toBeNull()
      expect(screen.queryByRole('switch', { name: t('hideEmptyBranches') })).toBeNull()
      expect(screen.queryByRole('switch', { name: t('hideEmptyStories') })).toBeNull()
    })
  }
})

describe('caracterização A5-13 — densidade', () => {
  // P5: mudou de propósito — o botão de densidade (Gauge) saiu da barra; a
  // densidade agora é o controle segmentado Confortável/Compacta dentro do Exibir.
  test('a barra não tem mais o botão de alternar densidade', () => {
    renderBarra({ density: 'comfortable' })
    expect(screen.queryByRole('button', { name: t('toggleDensity') })).toBeNull()
    expect(screen.queryByRole('group', { name: t('density') })).toBeNull()
  })

  test('confortável → pede compacta (pelo Exibir)', async () => {
    const user = userEvent.setup()
    const pedidos: string[] = []
    renderBarra({ density: 'comfortable', onDensityChange: d => pedidos.push(d) })
    await user.click(botaoExibir())
    expect(opcaoSegmentada(t('density'), t('comfortable'))).toHaveAttribute('aria-pressed', 'true')
    expect(opcaoSegmentada(t('density'), t('compact'))).toHaveAttribute('aria-pressed', 'false')
    await user.click(opcaoSegmentada(t('density'), t('compact')))
    expect(pedidos).toEqual(['compact'])
  })

  test('compacta → pede confortável (pelo Exibir)', async () => {
    const user = userEvent.setup()
    const pedidos: string[] = []
    renderBarra({ density: 'compact', onDensityChange: d => pedidos.push(d) })
    await user.click(botaoExibir())
    expect(opcaoSegmentada(t('density'), t('compact'))).toHaveAttribute('aria-pressed', 'true')
    expect(opcaoSegmentada(t('density'), t('comfortable'))).toHaveAttribute('aria-pressed', 'false')
    await user.click(opcaoSegmentada(t('density'), t('comfortable')))
    expect(pedidos).toEqual(['comfortable'])
  })

  test('no compacto, a barra mostra o % de progresso e o resumo de filtros recebido', () => {
    renderBarra({
      density: 'compact',
      progress: { completed: 3, total: 4 },
      compactFilters: <span data-testid="resumo-compacto">resumo</span>,
    })
    expect(screen.getByTitle(t('generalProgress')).textContent).toContain('75%')
    expect(screen.getByTitle(t('generalProgress')).textContent).toContain('3/4')
    expect(screen.getByTestId('resumo-compacto')).toBeInTheDocument()
  })

  test('no confortável, o % de progresso não aparece', () => {
    renderBarra({ density: 'comfortable', progress: { completed: 3, total: 4 } })
    expect(screen.queryByTitle(t('generalProgress'))).toBeNull()
  })
})

describe('caracterização A5-14 — arquivados', () => {
  test('o ícone de arquivados chama onOpenArchived', async () => {
    const user = userEvent.setup()
    let chamadas = 0
    renderBarra({ onOpenArchived: () => { chamadas++ } })
    await user.click(screen.getByRole('button', { name: t('archivedItems') }))
    expect(chamadas).toBe(1)
  })
})

describe('caracterização A5-15 — menu Criar', () => {
  const nomesDoMenu = () => {
    const menu = botaoCriar().parentElement as HTMLElement
    return within(menu).getAllByRole('button').filter(botao => botao !== botaoCriar()).map(botao => botao.textContent)
  }

  test('HIERARCHICAL oferece os seis tipos, nesta ordem', async () => {
    const user = userEvent.setup()
    renderBarra({ boardMode: 'HIERARCHICAL' })
    await user.click(botaoCriar())
    expect(nomesDoMenu()).toEqual([t('moduleLabel'), t('typeEpic'), t('typeStory'), t('typeTask'), t('typeBug'), t('typeExternal')])
  })

  test('SIMPLE oferece só tarefa, bug e dependência externa', async () => {
    const user = userEvent.setup()
    renderBarra({ boardMode: 'SIMPLE' })
    await user.click(botaoCriar())
    expect(nomesDoMenu()).toEqual([t('typeTask'), t('typeBug'), t('typeExternal')])
  })

  test('níveis ocultos (módulo/épico) saem do menu', async () => {
    const user = userEvent.setup()
    renderBarra({ boardMode: 'HIERARCHICAL', hideModules: true, hideEpics: true })
    await user.click(botaoCriar())
    expect(nomesDoMenu()).toEqual([t('typeStory'), t('typeTask'), t('typeBug'), t('typeExternal')])
  })

  test('escolher um tipo fecha o menu e chama onCreate com o tipo', async () => {
    const user = userEvent.setup()
    const criados: string[] = []
    renderBarra({ onCreate: tipo => criados.push(tipo) })
    await user.click(botaoCriar())
    await user.click(screen.getByRole('button', { name: t('typeStory') }))
    expect(criados).toEqual(['STORY'])
    expect(botaoCriar()).toHaveAttribute('aria-expanded', 'false')

    await user.click(botaoCriar())
    await user.click(screen.getByRole('button', { name: t('moduleLabel') }))
    expect(criados).toEqual(['STORY', 'MODULE'])
  })

  test('na Árvore o menu Criar não existe', () => {
    renderBarra({ view: 'tree' })
    expect(screen.queryByRole('button', { name: t('create') })).toBeNull()
  })
})
