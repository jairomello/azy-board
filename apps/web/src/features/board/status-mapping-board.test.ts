import '../../test/setup'
import { describe, expect, test } from 'bun:test'
import { createBoardInteractionHandler } from './hooks/useBoardInteraction'
import { isMappedBoard, statusColumnMismatch, statusWithoutColumn } from './model/cardAdvance'
import { dragEndPoint, findStatusZoneAt } from './model/interaction'
import type { Column, ItemData } from './model/types'

// Change mapeamento-status-colunas — arrasto com zonas por status (modo mapeado).
const mappedColumns: Column[] = [
  { id: 'backlog', name: 'Backlog', baseStatus: 'NOT_STARTED', position: 0, statuses: ['NOT_STARTED'] },
  { id: 'doing', name: 'Fazendo', baseStatus: 'IN_PROGRESS', position: 1, statuses: ['IN_PROGRESS', 'BLOCKED'] },
  { id: 'empty', name: 'Vazia', baseStatus: 'IN_HOMOLOGATION', position: 2, statuses: [] },
  { id: 'done', name: 'Concluídas', baseStatus: 'DONE', position: 3, statuses: ['DONE'] },
]
const legacyColumns: Column[] = [
  { id: 'todo', name: 'A Fazer', baseStatus: 'NOT_STARTED', position: 0 },
  { id: 'doing', name: 'Fazendo', baseStatus: 'IN_PROGRESS', position: 1 },
]
const card = { id: 'task-1', title: 'Tarefa', type: 'TASK', columnId: 'backlog', isLeaf: true, status: 'NOT_STARTED', position: 0 } as ItemData

function handlerFor(items: ItemData[], columns = mappedColumns) {
  let state = items.map(item => ({ ...item }))
  const patches: Array<[string, unknown]> = []
  const errors: string[] = []
  const handler = createBoardInteractionHandler({
    projectId: 'p1', columns, items, displayedItems: items,
    setColumns: () => undefined,
    setItems: update => { state = typeof update === 'function' ? update(state) : update },
    onError: message => errors.push(message),
    emptyColumnMessage: 'coluna sem status',
  }, async <T,>(path: string, body: unknown) => { patches.push([path, body]); return undefined as T })
  return { handler, patches, errors, state: () => state }
}

describe('arrasto no modo mapeado', () => {
  test('a zona de status escolhe o status enviado ao servidor', async () => {
    const { handler, patches, state } = handlerFor([card])
    await handler({ active: { id: card.id }, over: { id: 'doing' } } as never, 'lane:drop:doing', 'BLOCKED')
    expect(patches[0]).toEqual(['/projects/p1/items/task-1/move', { columnId: 'doing', status: 'BLOCKED' }])
    expect(state().find(item => item.id === card.id)?.status).toBe('BLOCKED')
  })

  test('sem zona, aplica o status padrão da coluna', async () => {
    const { handler, patches } = handlerFor([card])
    await handler({ active: { id: card.id }, over: { id: 'doing' } } as never, 'lane:drop:doing')
    expect(patches[0]).toEqual(['/projects/p1/items/task-1/move', { columnId: 'doing', status: 'IN_PROGRESS' }])
  })

  test('coluna sem status recusa o card sem chamar o servidor', async () => {
    const { handler, patches, errors } = handlerFor([card])
    await handler({ active: { id: card.id }, over: { id: 'empty' } } as never, 'lane:drop:empty')
    expect(patches).toEqual([])
    expect(errors).toEqual(['coluna sem status'])
  })

  test('trocar de zona dentro da mesma coluna muda o status', async () => {
    const doing = { ...card, columnId: 'doing', status: 'IN_PROGRESS' } as ItemData
    const { handler, patches } = handlerFor([doing])
    await handler({ active: { id: doing.id }, over: { id: 'doing' } } as never, 'lane:drop:doing', 'BLOCKED')
    expect(patches[0]).toEqual(['/projects/p1/items/task-1/move', { columnId: 'doing', status: 'BLOCKED' }])
  })

  test('no modo clássico o move continua sem status', async () => {
    const todo = { ...card, columnId: 'todo' } as ItemData
    const { handler, patches } = handlerFor([todo], legacyColumns)
    await handler({ active: { id: todo.id }, over: { id: 'doing' } } as never, 'lane:drop:doing', 'BLOCKED')
    expect(patches[0]).toEqual(['/projects/p1/items/task-1/move', { columnId: 'doing' }])
  })
})

describe('alerta de status no card', () => {
  test('modo mapeado: status de outra coluna e status sem coluna', () => {
    expect(isMappedBoard(mappedColumns)).toBe(true)
    expect(isMappedBoard(legacyColumns)).toBe(false)
    expect(statusColumnMismatch({ status: 'DONE', columnId: 'backlog' }, mappedColumns)?.name).toBe('Backlog')
    expect(statusColumnMismatch({ status: 'BLOCKED', columnId: 'doing' }, mappedColumns)).toBeNull()
    expect(statusWithoutColumn({ status: 'IN_HOMOLOGATION', columnId: 'backlog' }, mappedColumns)).toBe(true)
    expect(statusWithoutColumn({ status: 'DONE', columnId: 'backlog' }, mappedColumns)).toBe(false)
  })

  test('modo clássico mantém a regra B19', () => {
    expect(statusColumnMismatch({ status: 'IN_PROGRESS', columnId: 'todo' }, legacyColumns)?.name).toBe('A Fazer')
    expect(statusColumnMismatch({ status: 'BLOCKED', columnId: 'todo' }, legacyColumns)).toBeNull()
    expect(statusWithoutColumn({ status: 'BLOCKED', columnId: 'todo' }, legacyColumns)).toBe(false)
  })
})

describe('leitura da zona na soltura', () => {
  test('ponto final do ponteiro soma o deslocamento', () => {
    expect(dragEndPoint({ activatorEvent: { clientX: 10, clientY: 20 } as unknown as Event, delta: { x: 5, y: -3 } })).toEqual({ x: 15, y: 17 })
    expect(dragEndPoint({ activatorEvent: null as unknown as Event, delta: { x: 0, y: 0 } })).toBeNull()
  })

  test('encontra a zona que contém o ponto', () => {
    const root = document.createElement('div')
    const zones = ['IN_PROGRESS', 'BLOCKED'].map((status, index) => {
      const zone = document.createElement('div')
      zone.dataset.statusZoneLane = 'lane'
      zone.dataset.statusZoneColumn = 'doing'
      zone.dataset.statusZoneStatus = status
      zone.getBoundingClientRect = () => ({ left: 0, right: 100, top: index * 50, bottom: index * 50 + 50, width: 100, height: 50, x: 0, y: index * 50, toJSON: () => ({}) })
      root.appendChild(zone)
      return zone
    })
    expect(zones).toHaveLength(2)
    expect(findStatusZoneAt({ x: 50, y: 70 }, root)).toEqual({ laneId: 'lane', columnId: 'doing', status: 'BLOCKED' })
    expect(findStatusZoneAt({ x: 50, y: 200 }, root)).toBeNull()
  })
})
