import { describe, expect, test } from 'bun:test'
import { createNotificationFlagResolver } from './notificationFlag'

describe('resolvedor do flag de notificações', () => {
  test('cacheia a leitura por tenant dentro do TTL', async () => {
    let calls = 0
    let now = 1_000
    const resolver = createNotificationFlagResolver(async () => {
      calls += 1
      return true
    }, { ttlMs: 30_000, now: () => now })

    await expect(resolver.isEnabled('t1')).resolves.toBe(true)
    await expect(resolver.isEnabled('t1')).resolves.toBe(true)
    expect(calls).toBe(1)
    expect(await resolver.isEnabled('t2')).toBe(true)
    expect(calls).toBe(2)
    now += 30_001
    await resolver.isEnabled('t1')
    expect(calls).toBe(3)
  })

  test('invalidação força nova leitura', async () => {
    let calls = 0
    const resolver = createNotificationFlagResolver(async () => {
      calls += 1
      return true
    })
    await resolver.isEnabled('t1')
    resolver.invalidate('t1')
    await resolver.isEnabled('t1')
    expect(calls).toBe(2)
  })

  test('falha de leitura é fail-closed e não fica em cache longo', async () => {
    let calls = 0
    let now = 1_000
    const resolver = createNotificationFlagResolver(async () => {
      calls += 1
      throw new Error('db down')
    }, { ttlMs: 30_000, now: () => now })
    await expect(resolver.isEnabled('t1')).resolves.toBe(false)
    await expect(resolver.isEnabled('t1')).resolves.toBe(false)
    expect(calls).toBe(1)
    now += 1_001
    await resolver.isEnabled('t1')
    expect(calls).toBe(2)
  })

  test('clear limpa todos os tenants', async () => {
    let calls = 0
    const resolver = createNotificationFlagResolver(async () => {
      calls += 1
      return false
    })
    await resolver.isEnabled('t1')
    await resolver.isEnabled('t2')
    resolver.clear()
    await resolver.isEnabled('t1')
    expect(calls).toBe(3)
  })
})
