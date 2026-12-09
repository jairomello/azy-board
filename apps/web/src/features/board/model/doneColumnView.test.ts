import { describe, expect, test } from 'bun:test'
import {
  applyDoneColumnView,
  completedAtAfterStatus,
  completionMoment,
  DEFAULT_DONE_COLUMN_VIEW,
  isDoneColumn,
  parseDoneColumnView,
} from './doneColumnView'
import type { ItemData } from './types'

// Referência fixa: 09/12/2026 15:00 em São Paulo (18:00 UTC).
const reference = new Date('2026-12-09T18:00:00.000Z')
const card = (id: string, completedAt: string | null, extra: Partial<ItemData> = {}) =>
  ({ id, title: id, type: 'TASK', status: 'DONE', columnId: 'done', isLeaf: true, ancestryPath: '[]', priority: 'MEDIUM', completedAt, ...extra }) as ItemData

describe('visão da coluna de concluídas', () => {
  test('padrão: mais recentes no topo e todo o período', () => {
    expect(DEFAULT_DONE_COLUMN_VIEW).toEqual({ order: 'recent', period: 'all' })
  })

  test('só a coluna de status base DONE recebe a visão', () => {
    expect(isDoneColumn({ baseStatus: 'DONE' })).toBe(true)
    expect(isDoneColumn({ baseStatus: 'IN_HOMOLOGATION' })).toBe(false)
  })

  test('ordena pela data de conclusão, mais recente primeiro', () => {
    const items = [card('antiga', '2026-11-01T10:00:00.000Z'), card('recente', '2026-12-08T10:00:00.000Z'), card('meio', '2026-11-20T10:00:00.000Z')]
    const { visible, total } = applyDoneColumnView(items, DEFAULT_DONE_COLUMN_VIEW, reference)
    expect(visible.map(item => item.id)).toEqual(['recente', 'meio', 'antiga'])
    expect(total).toBe(3)
  })

  test('ordem manual mantém a ordem recebida (posição)', () => {
    const items = [card('a', '2026-11-01T10:00:00.000Z'), card('b', '2026-12-08T10:00:00.000Z')]
    expect(applyDoneColumnView(items, { order: 'manual', period: 'all' }, reference).visible.map(item => item.id)).toEqual(['a', 'b'])
  })

  test('empate na data preserva a ordem manual entre os cards', () => {
    const same = '2026-12-01T10:00:00.000Z'
    const items = [card('primeiro', same), card('segundo', same), card('terceiro', same)]
    expect(applyDoneColumnView(items, DEFAULT_DONE_COLUMN_VIEW, reference).visible.map(item => item.id)).toEqual(['primeiro', 'segundo', 'terceiro'])
  })

  test('período de 2 semanas conta dias-calendário no fuso do projeto', () => {
    // Início da janela: 25/11 00:00 em São Paulo = 25/11 03:00 UTC.
    const items = [
      card('dentro', '2026-11-25T03:00:00.000Z'),
      card('fora', '2026-11-25T02:59:59.999Z'),
      card('hoje', '2026-12-09T17:00:00.000Z'),
    ]
    const { visible, total } = applyDoneColumnView(items, { order: 'recent', period: '14d' }, reference)
    expect(visible.map(item => item.id)).toEqual(['hoje', 'dentro'])
    expect(total).toBe(3)
  })

  test('card em DONE sem data (movimento otimista) conta como concluído agora', () => {
    const items = [card('antiga', '2026-11-01T10:00:00.000Z'), card('acabou-de-entrar', null)]
    const { visible } = applyDoneColumnView(items, { order: 'recent', period: '7d' }, reference)
    expect(visible.map(item => item.id)).toEqual(['acabou-de-entrar'])
  })

  test('card de outro status na coluna usa a última alteração', () => {
    expect(completionMoment(card('cancelada', null, { status: 'CANCELLED', updatedAt: '2026-12-02T10:00:00.000Z' }), reference.toISOString()))
      .toBe('2026-12-02T10:00:00.000Z')
  })

  test('preferência salva inválida volta ao padrão campo a campo', () => {
    expect(parseDoneColumnView({ order: 'manual', period: 'semestre' })).toEqual({ order: 'manual', period: 'all' })
    expect(parseDoneColumnView('lixo')).toEqual(DEFAULT_DONE_COLUMN_VIEW)
    expect(parseDoneColumnView({ order: 'recent', period: '30d' })).toEqual({ order: 'recent', period: '30d' })
  })
})

describe('data de conclusão no cliente espelha o trigger do banco', () => {
  const now = '2026-12-09T18:00:00.000Z'
  test('entrar em DONE grava agora', () => {
    expect(completedAtAfterStatus({ status: 'IN_PROGRESS', completedAt: null }, 'DONE', now)).toBe(now)
  })
  test('sair de DONE limpa', () => {
    expect(completedAtAfterStatus({ status: 'DONE', completedAt: '2026-12-01T00:00:00.000Z' }, 'IN_PROGRESS', now)).toBeNull()
  })
  test('arquivar preserva e restaurar para DONE devolve a data', () => {
    const stamped = '2026-12-01T00:00:00.000Z'
    expect(completedAtAfterStatus({ status: 'DONE', completedAt: stamped }, 'ARCHIVED', now)).toBe(stamped)
    expect(completedAtAfterStatus({ status: 'ARCHIVED', completedAt: stamped }, 'DONE', now)).toBe(stamped)
  })
  test('mesmo status não altera a data', () => {
    const stamped = '2026-12-01T00:00:00.000Z'
    expect(completedAtAfterStatus({ status: 'DONE', completedAt: stamped }, 'DONE', now)).toBe(stamped)
  })
})
