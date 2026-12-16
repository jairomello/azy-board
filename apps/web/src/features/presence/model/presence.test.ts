import { describe, expect, test } from 'bun:test'
import {
  PRESENCE_HEARTBEAT_INTERVAL_MS,
  PRESENCE_MAX_VISIBLE_AVATARS,
  PRESENCE_TTL_MS,
  summarizePresence,
} from './presence'

describe('modelo de presença', () => {
  test('constantes mantêm o intervalo de 15 s, TTL de 60 s e limite de 5 avatares', () => {
    expect(PRESENCE_HEARTBEAT_INTERVAL_MS).toBe(15_000)
    expect(PRESENCE_TTL_MS).toBe(60_000)
    expect(PRESENCE_MAX_VISIBLE_AVATARS).toBe(5)
  })

  test('resume até cinco avatares e informa o excedente e todos os nomes', () => {
    const users = Array.from({ length: 7 }, (_, index) => ({
      id: `u${index + 1}`,
      name: `Pessoa ${index + 1}`,
      avatarUrl: null,
    }))
    const summary = summarizePresence(users)
    expect(summary.visible).toHaveLength(5)
    expect(summary.visible[0]?.name).toBe('Pessoa 1')
    expect(summary.visible[4]?.name).toBe('Pessoa 5')
    expect(summary.overflowCount).toBe(2)
    expect(summary.names).toEqual(users.map(user => user.name))
  })

  test('lista vazia ou dentro do limite não gera excedente', () => {
    expect(summarizePresence([])).toEqual({ visible: [], overflowCount: 0, names: [] })
    const three = [1, 2, 3].map(index => ({ id: `u${index}`, name: `Pessoa ${index}`, avatarUrl: null }))
    expect(summarizePresence(three)).toMatchObject({ overflowCount: 0, visible: three, names: ['Pessoa 1', 'Pessoa 2', 'Pessoa 3'] })
  })
})
