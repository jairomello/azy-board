import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, test } from 'bun:test'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'

process.env.DATABASE_URL = ':memory:'

const { db, sqlite } = await import('./db/index')
const { tenants } = await import('./db/schema')
const { generateId } = await import('./utils/id')
const { persistence } = await import('./persistence/runtime')
const { runSqliteAtomic } = await import('./db/sqlite/atomicTransaction')
const { appendNotificationEventSync, listPendingNotificationEventsSync } = await import('./db/sqlite/notificationEvents')

await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })

const tenantId = generateId()
const context = { tenantId, actorUserId: null, actorKind: 'SYSTEM' as const }

beforeAll(async () => {
  await db.insert(tenants).values({ id: tenantId, name: 'Notificações', slug: `notif-${tenantId}`, createdAt: new Date().toISOString() })
})

function eventInput(idempotencyKey: string) {
  return {
    projectId: null,
    eventKey: 'mention.created',
    actorId: null,
    actorKind: 'SYSTEM' as const,
    itemId: null,
    itemTitleSnapshot: null,
    payload: { source: 'test' },
    occurredAt: new Date().toISOString(),
    idempotencyKey,
  }
}

describe('captura de eventos de notificação', () => {
  test('append é idempotente por tenant e chave', async () => {
    const first = await persistence.notificationEvents.append(context, eventInput('idem-1'))
    const second = await persistence.notificationEvents.append(context, eventInput('idem-1'))
    expect(second.id).toBe(first.id)
    const row = sqlite.query<{ count: number }, [string]>('SELECT COUNT(*) AS count FROM notification_events WHERE tenant_id = ?').get(tenantId)
    expect(Number(row?.count)).toBe(1)
  })

  test('chaves diferentes criam eventos distintos', async () => {
    const first = await persistence.notificationEvents.append(context, eventInput('idem-2'))
    const second = await persistence.notificationEvents.append(context, eventInput('idem-3'))
    expect(first.id).not.toBe(second.id)
  })

  test('rollback não deixa evento fantasma', () => {
    expect(() => runSqliteAtomic(sqlite, () => {
      appendNotificationEventSync(sqlite, tenantId, eventInput('rollback-1'))
      throw new Error('rollback')
    })).toThrow('rollback')
    const row = sqlite.query<{ count: number }, [string, string]>(
      'SELECT COUNT(*) AS count FROM notification_events WHERE tenant_id = ? AND idempotency_key = ?',
    ).get(tenantId, 'rollback-1')
    expect(Number(row?.count)).toBe(0)
  })

  test('commit persiste e aparece na lista de pendentes', async () => {
    const event = await persistence.notificationEvents.append(context, eventInput('commit-1'))
    const pending = await persistence.notificationEvents.listPendingForExpansion(50)
    expect(pending.some(item => item.id === event.id)).toBe(true)
    expect(listPendingNotificationEventsSync(sqlite, 50).some(item => item.id === event.id)).toBe(true)
  })

  test('marcar expandido remove da lista de pendentes', async () => {
    const event = await persistence.notificationEvents.append(context, eventInput('expand-1'))
    await persistence.notificationEvents.markExpanded(context, event.id, new Date().toISOString())
    const pending = await persistence.notificationEvents.listPendingForExpansion(50)
    expect(pending.some(item => item.id === event.id)).toBe(false)
  })
})
