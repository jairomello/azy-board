import { describe, expect, test } from 'bun:test'
import type { DragEndEvent } from '@dnd-kit/core'
import { createBoardInteractionHandler } from './hooks/useBoardInteraction'
import { applyBoardEvent, type BoardData } from './hooks/useBoardData'
import type { Column, ItemData } from './model/types'
import type { WsEvent } from '@azy-board/realtime-contracts'

const columns: Column[] = [
  { id: 'doing', name: 'Fazendo', baseStatus: 'IN_PROGRESS', position: 0 },
  { id: 'done', name: 'Concluídas', baseStatus: 'DONE', position: 1 },
] as Column[]
const make = (id: string, columnId: string, status: ItemData['status'], position: number, completedAt: string | null = null) =>
  ({ id, title: id, type: 'TASK', columnId, status, isLeaf: true, position, ancestryPath: '[]', priority: 'MEDIUM', completedAt }) as ItemData

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
const drag = (activeId: string, overId: string) => ({ active: { id: activeId }, over: { id: overId } }) as unknown as DragEndEvent

describe('arraste com a coluna de concluídas ordenada por data', () => {
  test('reordenar dentro da coluna ordenada por data não grava posição', async () => {
    const items = [make('a', 'done', 'DONE', 0, '2026-12-01T00:00:00.000Z'), make('b', 'done', 'DONE', 1, '2026-12-02T00:00:00.000Z')]
    const calls: string[] = []
    const handler = createBoardInteractionHandler({
      projectId: 'p', columns, items, displayedItems: items, setColumns: () => {}, setItems: () => {}, onError: () => {},
      dateOrderedColumnIds: new Set(['done']),
    }, async (path: string) => { calls.push(path); return {} as never })
    await handler(drag('b', 'a'))
    expect(calls).toEqual([])
  })

  test('com ordem manual a reordenação continua gravando posição', async () => {
    const items = [make('a', 'done', 'DONE', 0), make('b', 'done', 'DONE', 1)]
    const calls: string[] = []
    const handler = createBoardInteractionHandler({
      projectId: 'p', columns, items, displayedItems: items, setColumns: () => {}, setItems: () => {}, onError: () => {},
    }, async (path: string) => { calls.push(path); return {} as never })
    await handler(drag('b', 'a'))
    expect(calls).toEqual(['/projects/p/items/reorder'])
  })

  test('soltar em concluídas grava a data de conclusão no estado otimista', async () => {
    let items = [make('a', 'doing', 'IN_PROGRESS', 0)]
    const handler = createBoardInteractionHandler({
      projectId: 'p', columns, items, displayedItems: items, setColumns: () => {},
      setItems: value => { items = typeof value === 'function' ? value(items) : value },
      onError: () => {}, dateOrderedColumnIds: new Set(['done']),
    }, async () => ({}) as never)
    await handler(drag('a', 'unified:drop:done'))
    expect(items[0]?.status).toBe('DONE')
    expect(ISO.test(items[0]?.completedAt ?? '')).toBe(true)
  })
})

describe('eventos em tempo real mantêm a data de conclusão coerente', () => {
  const board = (allItems: ItemData[]) => ({ allItems }) as unknown as BoardData
  const event = (type: string, payload: unknown) => ({ type, payload }) as unknown as WsEvent

  test('CARD_MOVED para DONE grava a data; para fora de DONE limpa', () => {
    const moved = applyBoardEvent(board([make('a', 'doing', 'IN_PROGRESS', 0)]), event('CARD_MOVED', { itemId: 'a', columnId: 'done', status: 'DONE' }))
    expect(ISO.test(moved.allItems[0]?.completedAt ?? '')).toBe(true)
    const back = applyBoardEvent(moved, event('CARD_MOVED', { itemId: 'a', columnId: 'doing', status: 'IN_PROGRESS' }))
    expect(back.allItems[0]?.completedAt).toBeNull()
  })

  test('ITEM_UPDATED sem status não mexe na data', () => {
    const stamped = '2026-12-01T00:00:00.000Z'
    const next = applyBoardEvent(board([make('a', 'done', 'DONE', 0, stamped)]), event('ITEM_UPDATED', { itemId: 'a', title: 'Novo título' }))
    expect(next.allItems[0]?.completedAt).toBe(stamped)
  })
})
