// P6 — PARIDADE DE RESULTADO entre o painel de filtros antigo e o popover em
// dois níveis. Para cada campo e cada valor (inclusive os sentinelas de vazio,
// status múltiplo, tipos, tags, squad e janela de alteração), aplicar pelo
// popover novo tem de produzir exatamente o mesmo `BoardFilterState` que o
// painel antigo produzia, partindo do mesmo estado:
//   A) campo neutro → escolher o valor;
//   B) campo com outro valor → escolher o valor (substitui; nos múltiplos, soma);
//   C) campo com o valor → desmarcar (no antigo, voltar o select ao neutro);
//   D) sequência de alternâncias nos campos múltiplos;
//   E) "Limpar" do campo no nível 2 = desmarcar tudo no painel antigo.
// O painel antigo é a cópia congelada em `test/fixtures/BoardFiltersLegado.tsx`.
import { screen } from '../test/setup'
import { beforeEach, describe, expect, test } from 'bun:test'
import * as bunTest from 'bun:test'
import { fireEvent, render, within } from '@testing-library/react'
import { useState } from 'react'
import i18n from '../i18n'
import type { BoardFilterState } from './BoardFilters'
import { BoardCommandBar } from './BoardCommandBar'
import { BoardFiltersLegado } from '../test/fixtures/BoardFiltersLegado'
import { EMPTY_FILTER_VALUE } from '../features/board/model/types'

const t = (key: string) => i18n.t(key, { ns: 'board' })

// Cada teste percorre todos os valores de um campo montando os dois painéis
// dezenas de vezes: com a máquina carregada (carga > 14 na refutação) alguns
// passam dos 5 s padrão sem nada de errado. Mesmo limite das ligações do BoardScreen.
const { setDefaultTimeout } = bunTest as unknown as { setDefaultTimeout: (ms: number) => void }
setDefaultTimeout(20000)

const neutros: BoardFilterState = {
  moduleId: '', sprintId: '', assigneeId: '', types: [], tagIds: [], versionId: '', priority: '', status: '',
  authorId: '', costCenterId: '', updatedWithin: '', hideEmptyEpics: false, hideEmptyStories: false, squadId: '',
  showSubtasks: false, storyDisplay: 'lanes', moduleViewMode: 'hierarchy',
}

const CATALOGOS = {
  modules: [{ id: 'module-1', name: 'Pagamentos' }, { id: 'module-2', name: 'Cadastro' }],
  sprints: [{ id: 'sprint-1', name: 'Sprint 1', status: 'OPEN' as const }, { id: 'sprint-2', name: 'Sprint 2', status: 'CLOSED' as const }],
  members: [{ userId: 'user-1', name: 'Ana' }, { userId: 'user-2', name: 'Bruno' }],
  tags: [{ id: 'tag-1', name: 'Urgente', color: '#f00' }, { id: 'tag-2', name: 'Débito técnico', color: '#00f' }],
  versions: [{ id: 'version-1', name: 'v1' }, { id: 'version-2', name: 'v2' }],
  costCenters: [{ id: 'cc-1', code: 'CC1', description: 'Operações', sortOrder: 0 }, { id: 'cc-2', code: 'CC2', description: null, sortOrder: 1 }],
  squads: [{ id: 'squad-1', name: 'Squad A' }, { id: 'squad-2', name: 'Squad B' }],
}

type Escalar = 'squadId' | 'moduleId' | 'sprintId' | 'assigneeId' | 'versionId' | 'priority' | 'authorId' | 'costCenterId' | 'updatedWithin'
type Multiplo = 'status' | 'types' | 'tagIds'

// Todos os valores que o painel antigo oferecia, campo a campo.
const ESCALARES: Array<[Escalar, string, string[]]> = [
  ['squadId', 'filterSquad', ['squad-1', 'squad-2']],
  ['moduleId', 'filterModule', ['module-1', 'module-2']],
  ['sprintId', 'filterSprint', [EMPTY_FILTER_VALUE, 'sprint-1', 'sprint-2']],
  ['assigneeId', 'filterAssignee', [EMPTY_FILTER_VALUE, 'user-1', 'user-2']],
  ['versionId', 'filterVersion', [EMPTY_FILTER_VALUE, 'version-1', 'version-2']],
  ['priority', 'filterPriority', ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']],
  ['authorId', 'filterAuthor', [EMPTY_FILTER_VALUE, 'user-1', 'user-2']],
  ['costCenterId', 'filterCostCenter', [EMPTY_FILTER_VALUE, 'cc-1', 'cc-2']],
  ['updatedWithin', 'filterUpdated', ['1d', '2d', '3d', '5d', '1w', 'current-sprint', '1m']],
]
const MULTIPLOS: Array<[Multiplo, string, string[]]> = [
  ['status', 'filterStatus', ['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IN_HOMOLOGATION', 'BLOCKED', 'DONE', 'CANCELLED']],
  ['types', 'filterType', ['TASK', 'BUG']],
  ['tagIds', 'filterTags', ['tag-1', 'tag-2']],
]

// Estado de partida com preferências fora do padrão e outro filtro de conteúdo
// ligado: nada disso pode ser tocado por nenhum dos dois caminhos.
function partida(campo: string): BoardFilterState {
  return {
    ...neutros, showSubtasks: true, storyDisplay: 'cards', hideEmptyEpics: true, hideEmptyStories: true, moduleViewMode: 'tabs',
    ...(campo === 'priority' ? { versionId: 'version-2' } : { priority: 'CRITICAL' }),
  }
}

// ── caminho antigo ──────────────────────────────────────────────────────────
function Legado({ inicial, mudancas }: { inicial: BoardFilterState; mudancas: BoardFilterState[] }) {
  const [filters, setFilters] = useState(inicial)
  return <BoardFiltersLegado {...CATALOGOS} filters={filters} onChange={next => { mudancas.push(next); setFilters(next) }} />
}

const ROTULO_STATUS: Record<string, string> = {
  NOT_STARTED: 'statusNotStarted', PLANNED: 'statusPlanned', IN_PROGRESS: 'statusInProgress', IN_HOMOLOGATION: 'statusInHomologation',
  BLOCKED: 'statusBlocked', DONE: 'statusDone', CANCELLED: 'statusCancelled',
}

function acaoLegada(campo: string, rotuloDoCampo: string, valor: string) {
  if (campo === 'status') return fireEvent.click(screen.getByRole('checkbox', { name: t(ROTULO_STATUS[valor]!) }))
  if (campo === 'types') return fireEvent.click(screen.getByRole('button', { name: t(valor === 'TASK' ? 'typeTask' : 'typeBug') }))
  if (campo === 'tagIds') return fireEvent.click(screen.getByRole('button', { name: CATALOGOS.tags.find(tag => tag.id === valor)!.name }))
  const select = screen.getByRole('combobox', { name: t(rotuloDoCampo) }) as HTMLSelectElement
  // Sanidade: o valor existe como opção habilitada no select antigo.
  expect(Array.from(select.options).some(option => option.value === valor && !option.disabled)).toBe(true)
  fireEvent.change(select, { target: { value: valor } })
}

function viaLegado(inicial: BoardFilterState, passos: Array<[string, string, string]>): BoardFilterState[] {
  const mudancas: BoardFilterState[] = []
  const { unmount } = render(<Legado inicial={inicial} mudancas={mudancas} />)
  for (const [campo, rotulo, valor] of passos) acaoLegada(campo, rotulo, valor)
  unmount()
  return mudancas
}

// ── caminho novo ────────────────────────────────────────────────────────────
function Novo({ inicial, mudancas }: { inicial: BoardFilterState; mudancas: BoardFilterState[] }) {
  const [filters, setFilters] = useState(inicial)
  return (
    <BoardCommandBar
      view="kanban" onViewChange={() => {}} density="comfortable" onDensityChange={() => {}}
      boardMode="HIERARCHICAL" {...CATALOGOS}
      filters={filters} onFiltersChange={next => { mudancas.push(next); setFilters(next) }}
      onExpandAll={() => {}} onCollapseAll={() => {}} onOpenArchived={() => {}} onCreate={() => {}}
    />
  )
}

const noPopover = () => within(screen.getByTestId('board-filter-popover'))
const ultimo = <T,>(lista: T[]): T | undefined => lista[lista.length - 1]

function abrirCampo(campo: string) {
  if (!screen.queryByTestId('board-filter-popover')) fireEvent.click(screen.getByRole('button', { name: /^Filtros/ }))
  const volta = noPopover().queryByRole('button', { name: t('filterBack') })
  if (volta) fireEvent.click(volta)
  const linha = noPopover().getAllByRole('option').find(option => option.getAttribute('data-field') === campo)
  expect({ campo, achou: Boolean(linha) }).toEqual({ campo, achou: true })
  fireEvent.click(linha!)
}

function acaoNova(campo: string, valor: string) {
  abrirCampo(campo)
  const linha = noPopover().getAllByRole('option').find(option => option.getAttribute('data-value') === valor)
  expect({ campo, valor, achou: Boolean(linha) }).toEqual({ campo, valor, achou: true })
  fireEvent.click(linha!)
}

function viaNovo(inicial: BoardFilterState, passos: Array<[string, string]>): BoardFilterState[] {
  const mudancas: BoardFilterState[] = []
  const { unmount } = render(<Novo inicial={inicial} mudancas={mudancas} />)
  for (const [campo, valor] of passos) acaoNova(campo, valor)
  unmount()
  return mudancas
}

function limparCampoNovo(inicial: BoardFilterState, campo: string): BoardFilterState | undefined {
  const mudancas: BoardFilterState[] = []
  const { unmount } = render(<Novo inicial={inicial} mudancas={mudancas} />)
  abrirCampo(campo)
  fireEvent.click(noPopover().getByRole('button', { name: t('clear') }))
  unmount()
  return mudancas[mudancas.length - 1]
}

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
})

describe('P6 — paridade: campos de um valor', () => {
  for (const [campo, rotulo, valores] of ESCALARES) {
    test(`${campo}: escolher, substituir, desmarcar e Limpar produzem o mesmo estado do painel antigo`, () => {
      for (const valor of valores) {
        // A) neutro → valor.
        const inicialA = partida(campo)
        const antigoA = viaLegado(inicialA, [[campo, rotulo, valor]])
        const novoA = viaNovo(inicialA, [[campo, valor]])
        expect({ caso: 'A', campo, valor, estado: ultimo(novoA) }).toEqual({ caso: 'A', campo, valor, estado: ultimo(antigoA) })
        expect(ultimo(novoA)?.[campo]).toBe(valor)

        // B) outro valor → valor (substitui).
        const outro = valores.find(item => item !== valor)!
        const inicialB = { ...partida(campo), [campo]: outro }
        const antigoB = viaLegado(inicialB, [[campo, rotulo, valor]])
        const novoB = viaNovo(inicialB, [[campo, valor]])
        expect({ caso: 'B', campo, valor, estado: ultimo(novoB) }).toEqual({ caso: 'B', campo, valor, estado: ultimo(antigoB) })

        // C) valor → desmarcar (no antigo, voltar o select à opção neutra "").
        const inicialC = { ...partida(campo), [campo]: valor }
        const antigoC = viaLegado(inicialC, [[campo, rotulo, '']])
        const novoC = viaNovo(inicialC, [[campo, valor]])
        expect({ caso: 'C', campo, valor, estado: ultimo(novoC) }).toEqual({ caso: 'C', campo, valor, estado: ultimo(antigoC) })
        expect(ultimo(novoC)?.[campo]).toBe('')

        // E) Limpar do campo = opção neutra do antigo.
        expect({ caso: 'E', campo, valor, estado: limparCampoNovo(inicialC, campo) }).toEqual({ caso: 'E', campo, valor, estado: ultimo(antigoC) })
      }
    })
  }
})

describe('P6 — paridade: campos de vários valores', () => {
  for (const [campo, rotulo, valores] of MULTIPLOS) {
    test(`${campo}: cada alternância e o Limpar produzem o mesmo estado do painel antigo`, () => {
      // A) neutro → cada valor, isolado.
      for (const valor of valores) {
        const inicial = partida(campo)
        const antigo = viaLegado(inicial, [[campo, rotulo, valor]])
        const novo = viaNovo(inicial, [[campo, valor]])
        expect({ caso: 'A', campo, valor, estado: ultimo(novo) }).toEqual({ caso: 'A', campo, valor, estado: ultimo(antigo) })
      }

      // D) sequência: marca todos na ordem, desmarca o primeiro, remarca-o e
      // desmarca o último — cada passo intermediário igual ao antigo.
      const sequencia = [...valores, valores[0]!, valores[0]!, valores[valores.length - 1]!]
      const inicial = partida(campo)
      const antigo = viaLegado(inicial, sequencia.map(valor => [campo, rotulo, valor] as [string, string, string]))
      const novo = viaNovo(inicial, sequencia.map(valor => [campo, valor] as [string, string]))
      expect(novo).toHaveLength(sequencia.length)
      expect(novo).toEqual(antigo)

      // B) com outros valores já marcados, marcar mais um soma ao final.
      const ja = ultimo(viaLegado(inicial, [[campo, rotulo, valores[1]!]]))!
      expect(ultimo(viaNovo(ja, [[campo, valores[0]!]]))).toEqual(ultimo(viaLegado(ja, [[campo, rotulo, valores[0]!]])))

      // E) Limpar do campo = desmarcar tudo no antigo.
      const cheio = antigo[valores.length - 1]!
      const antigoTudoDesmarcado = ultimo(viaLegado(cheio, valores.map(valor => [campo, rotulo, valor] as [string, string, string])))
      expect(limparCampoNovo(cheio, campo)).toEqual(antigoTudoDesmarcado)
    })
  }
})

describe('P6 — paridade: os rápidos são atalhos dos mesmos valores', () => {
  function rapido(inicial: BoardFilterState, quick: string, currentUserId?: string) {
    const mudancas: BoardFilterState[] = []
    function ComUsuario() {
      const [filters, setFilters] = useState(inicial)
      return (
        <BoardCommandBar
          view="kanban" onViewChange={() => {}} density="comfortable" onDensityChange={() => {}}
          boardMode="HIERARCHICAL" {...CATALOGOS} currentUserId={currentUserId}
          filters={filters} onFiltersChange={next => { mudancas.push(next); setFilters(next) }}
          onExpandAll={() => {}} onCollapseAll={() => {}} onOpenArchived={() => {}} onCreate={() => {}}
        />
      )
    }
    const { unmount } = render(<ComUsuario />)
    fireEvent.click(screen.getByRole('button', { name: /^Filtros/ }))
    fireEvent.click(noPopover().getAllByRole('option').find(option => option.getAttribute('data-quick') === quick)!)
    unmount()
    return ultimo(mudancas)
  }

  test('Atribuídos a mim = Responsável = usuário logado', () => {
    const inicial = partida('assigneeId')
    expect(rapido(inicial, 'mine', 'user-2')).toEqual(ultimo(viaLegado(inicial, [['assigneeId', 'filterAssignee', 'user-2']])))
  })

  test('Atualizados no último dia = Alterados: último dia (substitui outra janela)', () => {
    const inicial = { ...partida('updatedWithin'), updatedWithin: '1w' }
    expect(rapido(inicial, 'updated')).toEqual(ultimo(viaLegado(inicial, [['updatedWithin', 'filterUpdated', '1d']])))
  })

  test('Bloqueados = marcar o status Bloqueada (soma aos já marcados)', () => {
    const inicial = { ...partida('status'), status: 'DONE' }
    expect(rapido(inicial, 'blocked')).toEqual(ultimo(viaLegado(inicial, [['status', 'filterStatus', 'BLOCKED']])))
  })
})

// Refutação do P6 (M02): paridade de RÓTULO + valor. O rótulo visível de cada
// opção no popover novo tem de ser o mesmo do controle que, no painel antigo,
// gravava aquele valor — campo a campo, na mesma ordem. O par (valor, rótulo) do
// painel antigo é descoberto pelo comportamento: aciona-se cada controle a
// partir do estado neutro e lê-se qual campo/valor foi gravado.
describe('P6 — paridade: rótulo de cada valor igual ao do painel antigo', () => {
  type Par = [valor: string, rotulo: string]
  const CHAVES = [...ESCALARES.map(([campo]) => campo), ...MULTIPLOS.map(([campo]) => campo)] as Array<keyof BoardFilterState>

  function valorGravado(estado: BoardFilterState): { campo: string; valor: string } {
    const mudou = CHAVES.filter(chave => JSON.stringify(estado[chave]) !== JSON.stringify(neutros[chave]))
    expect(mudou).toHaveLength(1)
    const campo = mudou[0]!
    const bruto = estado[campo]
    return { campo, valor: Array.isArray(bruto) ? String(bruto[0]) : String(bruto) }
  }

  function paresDoLegado(): Record<string, Par[]> {
    const pares: Record<string, Par[]> = {}
    const anotar = (estado: BoardFilterState | undefined, rotulo: string) => {
      const { campo, valor } = valorGravado(estado!)
      ;(pares[campo] ??= []).push([valor, rotulo.trim()])
    }
    const mudancas: BoardFilterState[] = []
    // Estado fixo no neutro: cada acionamento parte do neutro.
    const { unmount } = render(<BoardFiltersLegado {...CATALOGOS} filters={neutros} onChange={next => mudancas.push(next)} />)
    for (const select of screen.getAllByRole('combobox') as HTMLSelectElement[]) {
      for (const option of Array.from(select.options)) {
        if (option.value === '' || option.disabled) continue
        fireEvent.change(select, { target: { value: option.value } })
        anotar(ultimo(mudancas), option.textContent ?? '')
      }
    }
    for (const caixa of screen.getAllByRole('checkbox')) {
      fireEvent.click(caixa)
      anotar(ultimo(mudancas), caixa.closest('label')?.textContent ?? '')
    }
    for (const botao of screen.getAllByRole('button').filter((item: HTMLElement) => item.hasAttribute('aria-pressed'))) {
      fireEvent.click(botao)
      anotar(ultimo(mudancas), botao.textContent ?? '')
    }
    unmount()
    return pares
  }

  function paresDoNovo(): Record<string, Par[]> {
    const pares: Record<string, Par[]> = {}
    const { unmount } = render(<Novo inicial={neutros} mudancas={[]} />)
    for (const campo of CHAVES) {
      abrirCampo(campo)
      pares[campo] = noPopover().getAllByRole('option').map(option => [option.getAttribute('data-value') ?? '', (option.textContent ?? '').trim()] as Par)
    }
    unmount()
    return pares
  }

  test('todo campo: mesmos valores, mesma ordem e mesmo rótulo visível', () => {
    const antigo = paresDoLegado()
    const novo = paresDoNovo()
    expect(Object.keys(antigo).sort()).toEqual([...CHAVES].sort())
    for (const campo of CHAVES) {
      expect({ campo, pares: novo[campo] }).toEqual({ campo, pares: antigo[campo] })
    }
  })
})
