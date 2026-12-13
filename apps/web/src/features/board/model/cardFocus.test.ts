import { describe, expect, test } from 'bun:test'
import { MAX_FOCUS_IDS, parseFocusIds, resolveFocusTargets } from './cardFocus'

describe('contrato de foco de cards', () => {
  test('normaliza único, múltiplo, repetidos, vazios e limite', () => {
    expect(parseFocusIds('a')).toEqual(['a'])
    expect(parseFocusIds('a, b,,a, c')).toEqual(['a', 'b', 'c'])
    expect(parseFocusIds('')).toEqual([])
    expect(parseFocusIds(null)).toEqual([])
    expect(parseFocusIds(Array.from({ length: 30 }, (_, index) => `id-${index}`).join(','))).toHaveLength(MAX_FOCUS_IDS)
  })

  test('separa válidos de inexistentes e arquivados', () => {
    const items = [{ id: 'a' }, { id: 'b', status: 'ARCHIVED' }, { id: 'c', status: 'TASK' }]
    expect(resolveFocusTargets(['a', 'b', 'x', 'c'], items)).toEqual({ validIds: ['a', 'c'], missing: 2 })
    expect(resolveFocusTargets(['x'], items)).toEqual({ validIds: [], missing: 1 })
  })
})
