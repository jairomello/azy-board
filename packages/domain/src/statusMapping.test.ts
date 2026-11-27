import { describe, expect, test } from 'bun:test'
import {
  applyMapping,
  columnForStatus,
  columnStatuses,
  DEFAULT_MAPPED_COLUMNS,
  diagnoseMapping,
  mappedStatusColumnAlert,
  planRelocations,
  reconcileMappedStatusAndColumn,
  resolveDropStatus,
  STATUS_CATEGORY,
  validateMapping,
  type MappableColumn,
} from './statusMapping'
import { createAdvanceResolver } from './progress'
import type { ColumnBaseStatus } from './index'

const col = (id: string, position: number, statuses: ColumnBaseStatus[] | null, baseStatus?: ColumnBaseStatus): MappableColumn =>
  ({ id, position, statuses, baseStatus: baseStatus ?? statuses?.[0] ?? 'NOT_STARTED' })

const mapped = (): MappableColumn[] => DEFAULT_MAPPED_COLUMNS.map((column, position) =>
  col(column.name, position, [...column.statuses]))

describe('categorias de status', () => {
  test('cada um dos 7 status tem categoria fixa', () => {
    expect(STATUS_CATEGORY.NOT_STARTED).toBe('TODO')
    expect(STATUS_CATEGORY.PLANNED).toBe('TODO')
    expect(STATUS_CATEGORY.IN_PROGRESS).toBe('IN_PROGRESS')
    expect(STATUS_CATEGORY.IN_HOMOLOGATION).toBe('IN_PROGRESS')
    expect(STATUS_CATEGORY.BLOCKED).toBe('IN_PROGRESS')
    expect(STATUS_CATEGORY.DONE).toBe('DONE')
    expect(STATUS_CATEGORY.CANCELLED).toBe('DONE')
  })

  test('coluna clássica aceita só o baseStatus', () => {
    expect(columnStatuses({ id: 'a', baseStatus: 'IN_PROGRESS' })).toEqual(['IN_PROGRESS'])
    expect(columnStatuses({ id: 'a', baseStatus: 'IN_PROGRESS', statuses: [] })).toEqual([])
  })
})

describe('colunas padrão do modo mapeado', () => {
  test('mapeiam os 7 status sem repetição e sem alertas', () => {
    const columns = mapped()
    const all = columns.flatMap(columnStatuses)
    expect(new Set(all).size).toBe(7)
    expect(all).toHaveLength(7)
    expect(diagnoseMapping(columns)).toEqual([])
  })
})

describe('diagnóstico do mapeamento', () => {
  test('Backlog com Em homologação gera MIXED_CATEGORY', () => {
    const columns = [
      col('backlog', 0, ['NOT_STARTED', 'IN_HOMOLOGATION']),
      col('fazendo', 1, ['IN_PROGRESS', 'BLOCKED', 'PLANNED']),
      col('done', 2, ['DONE', 'CANCELLED']),
    ]
    const issues = diagnoseMapping(columns)
    expect(issues).toContainEqual({ code: 'MIXED_CATEGORY', columnId: 'backlog', categories: ['TODO', 'IN_PROGRESS'] })
    expect(issues).toContainEqual({ code: 'MIXED_CATEGORY', columnId: 'fazendo', categories: ['TODO', 'IN_PROGRESS'] })
  })

  test('coluna A fazer à direita de Em andamento gera CATEGORY_ORDER', () => {
    const columns = [
      col('fazendo', 0, ['IN_PROGRESS']),
      col('backlog', 1, ['NOT_STARTED', 'PLANNED']),
      col('done', 2, ['DONE', 'CANCELLED', 'IN_HOMOLOGATION', 'BLOCKED']),
    ]
    const codes = diagnoseMapping(columns).map(issue => `${issue.code}:${issue.columnId ?? issue.status}`)
    expect(codes).toContain('CATEGORY_ORDER:backlog')
    expect(codes).toContain('MIXED_CATEGORY:done')
  })

  test('status sem coluna e coluna sem status geram alertas', () => {
    const columns = [col('backlog', 0, ['NOT_STARTED']), col('vazia', 1, []), col('done', 2, ['DONE'])]
    const issues = diagnoseMapping(columns)
    expect(issues).toContainEqual({ code: 'EMPTY_COLUMN', columnId: 'vazia' })
    expect(issues.filter(issue => issue.code === 'UNMAPPED_STATUS').map(issue => issue.status))
      .toEqual(['PLANNED', 'IN_PROGRESS', 'IN_HOMOLOGATION', 'BLOCKED', 'CANCELLED'])
  })
})

describe('validação do mapeamento', () => {
  const columns = [{ id: 'a' }, { id: 'b' }]
  test('status em duas colunas é erro', () => {
    expect(validateMapping(columns, [{ columnId: 'a', statuses: ['DONE'] }, { columnId: 'b', statuses: ['DONE'] }]))
      .toEqual([{ code: 'DUPLICATED_STATUS', columnId: 'b', relatedColumnId: 'a', status: 'DONE' }])
  })
  test('status fora do catálogo, coluna desconhecida e coluna ausente são erros', () => {
    const codes = validateMapping(columns, [{ columnId: 'a', statuses: ['ARCHIVED'] }, { columnId: 'x', statuses: [] }])
      .map(issue => issue.code)
    expect(codes).toEqual(['INVALID_STATUS', 'UNKNOWN_COLUMN', 'MISSING_COLUMN'])
  })
  test('mapeamento coerente não tem erros', () => {
    expect(validateMapping(columns, [{ columnId: 'a', statuses: ['NOT_STARTED'] }, { columnId: 'b', statuses: [] }])).toEqual([])
  })
})

describe('arrasto e reconciliação', () => {
  const fazendo = col('fazendo', 2, ['IN_PROGRESS', 'BLOCKED'])
  test('zona de status escolhe o status; status de fora da coluna é recusado', () => {
    expect(resolveDropStatus(fazendo, 'NOT_STARTED', 'BLOCKED')).toEqual({ ok: true, status: 'BLOCKED' })
    expect(resolveDropStatus(fazendo, 'NOT_STARTED', 'DONE')).toEqual({ ok: false, reason: 'STATUS_NOT_IN_COLUMN' })
  })
  test('sem zona, mantém o status aceito ou aplica o padrão', () => {
    expect(resolveDropStatus(fazendo, 'BLOCKED')).toEqual({ ok: true, status: 'BLOCKED' })
    expect(resolveDropStatus(fazendo, 'NOT_STARTED')).toEqual({ ok: true, status: 'IN_PROGRESS' })
  })
  test('coluna vazia não recebe cards', () => {
    expect(resolveDropStatus(col('vazia', 0, []), 'NOT_STARTED')).toEqual({ ok: false, reason: 'EMPTY_COLUMN' })
  })
  test('mudar o status leva o card à coluna mapeada; status sem coluna mantém', () => {
    const columns = mapped()
    expect(reconcileMappedStatusAndColumn({ currentColumnId: 'Backlog', currentStatus: 'NOT_STARTED', requestedStatus: 'IN_HOMOLOGATION', columns }))
      .toEqual({ ok: true, columnId: 'Em homologação' })
    expect(reconcileMappedStatusAndColumn({ currentColumnId: 'Fazendo', currentStatus: 'IN_PROGRESS', requestedStatus: 'BLOCKED', columns }))
      .toEqual({ ok: true })
    const semBloqueio = applyMapping(columns, [{ columnId: 'Fazendo', statuses: ['IN_PROGRESS'] }])
    expect(reconcileMappedStatusAndColumn({ currentColumnId: 'Fazendo', currentStatus: 'IN_PROGRESS', requestedStatus: 'BLOCKED', columns: semBloqueio }))
      .toEqual({ ok: true })
  })
  test('coluna informada valida o status pedido', () => {
    const columns = mapped()
    expect(reconcileMappedStatusAndColumn({ currentColumnId: 'Backlog', currentStatus: 'NOT_STARTED', requestedColumnId: 'Fazendo', columns }))
      .toEqual({ ok: true, status: 'IN_PROGRESS' })
    expect(reconcileMappedStatusAndColumn({ currentColumnId: 'Backlog', currentStatus: 'NOT_STARTED', requestedColumnId: 'Fazendo', requestedStatus: 'DONE', columns }))
      .toEqual({ ok: false, reason: 'STATUS_NOT_IN_COLUMN' })
  })
})

describe('realocação e alerta do card', () => {
  test('card cujo status foi para outra coluna é realocado; sem coluna, fica', () => {
    const columns = applyMapping(mapped(), [
      { columnId: 'Fazendo', statuses: ['IN_PROGRESS', 'BLOCKED', 'IN_HOMOLOGATION'] },
      { columnId: 'Em homologação', statuses: [] },
      { columnId: 'Concluídas', statuses: ['DONE'] },
    ])
    expect(columns.find(column => column.id === 'Concluídas')?.baseStatus).toBe('DONE')
    const relocations = planRelocations(columns, [
      { id: 'h', status: 'IN_HOMOLOGATION', columnId: 'Em homologação' },
      { id: 'c', status: 'CANCELLED', columnId: 'Concluídas' },
      { id: 'n', status: 'IN_PROGRESS', columnId: 'Fazendo' },
    ])
    expect(relocations).toEqual([{ itemId: 'h', status: 'IN_HOMOLOGATION', fromColumnId: 'Em homologação', toColumnId: 'Fazendo' }])
  })

  test('alerta diferencia status de outra coluna e status sem coluna', () => {
    const columns = applyMapping(mapped(), [{ columnId: 'Concluídas', statuses: ['DONE'] }])
    expect(mappedStatusColumnAlert({ status: 'IN_HOMOLOGATION', columnId: 'Backlog' }, columns))
      .toEqual({ kind: 'OTHER_COLUMN', column: columns.find(column => column.id === 'Em homologação')! })
    expect(mappedStatusColumnAlert({ status: 'CANCELLED', columnId: 'Concluídas' }, columns)).toEqual({ kind: 'UNMAPPED' })
    expect(mappedStatusColumnAlert({ status: 'DONE', columnId: 'Concluídas' }, columns)).toBeNull()
  })

  test('coluna para o status usa a lista da coluna', () => {
    expect(columnForStatus(mapped(), 'BLOCKED')?.id).toBe('Fazendo')
    expect(columnForStatus(mapped(), 'CANCELLED')?.id).toBe('Concluídas')
  })
})

describe('avanço com colunas mapeadas', () => {
  test('status aceito pela coluna usa a faixa da própria coluna', () => {
    const columns = applyMapping(mapped(), [
      { columnId: 'Fazendo', statuses: ['IN_PROGRESS', 'BLOCKED', 'IN_HOMOLOGATION'] },
      { columnId: 'Em homologação', statuses: [] },
    ]).map(column => ({ ...column, position: column.position ?? 0 }))
    const resolve = createAdvanceResolver(columns)
    expect(resolve({ status: 'IN_HOMOLOGATION', columnId: 'Fazendo' })).toBe(resolve({ status: 'IN_PROGRESS', columnId: 'Fazendo' }))
  })
})
