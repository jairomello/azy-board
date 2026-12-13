import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, test } from 'bun:test'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'

process.env.DATABASE_URL = ':memory:'

const { db } = await import('./db/index')
const schema = await import('./db/schema')
await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })
const { persistence } = await import('./persistence/runtime')
const { generateId } = await import('./utils/id')
const { listNotifications } = await import('./services/notifications/center')

const tenantId = generateId()
const userId = generateId()
const context = { tenantId, actorUserId: userId, actorKind: 'USER' as const, globalGroup: 'TEAM_MEMBER' as const }
const system = { tenantId, actorUserId: null, actorKind: 'SYSTEM' as const }
const DAY_MS = 86_400_000

async function seed() {
  const now = new Date().toISOString()
  const existing = await db.select({ id: schema.tenants.id }).from(schema.tenants).limit(1)
  if (existing.length) return
  await db.insert(schema.tenants).values({ id: tenantId, name: 'Carga', slug: `load-${tenantId}`, createdAt: now })
  await db.insert(schema.users).values({
    id: userId, tenantId, email: `load-${userId}@test.local`, passwordHash: 'hash', name: 'Carga',
    globalGroup: 'TEAM_MEMBER', theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', createdAt: now,
  })
}

beforeEach(async () => {
  await seed()
  await db.delete(schema.notifications)
  await persistence.notifications.saveTenantSettings(system, { enabled: true, retentionDays: 90 })
})

describe('carga e concorrência', () => {
  test('1.000 notificações permanecem consultáveis com paginação limitada', async () => {
    const now = new Date()
    const createdAt = now.toISOString()
    const inputs = Array.from({ length: 1000 }, (_, index) => ({
      tenantId, userId,
      eventId: `event-${index}`,
      eventKey: 'card.assigned',
      projectId: null,
      itemId: null,
      title: `Notificação ${index}`,
      body: 'Corpo',
      payloadJson: '{}',
      reasonCode: 'card.assigned',
      linkUrl: null,
      dedupeKey: `load-${index}`,
      expiresAt: new Date(now.getTime() + 90 * DAY_MS).toISOString(),
      createdAt,
    }))
    for (let offset = 0; offset < inputs.length; offset += 100) {
      await persistence.notificationExpansion.createNotifications(inputs.slice(offset, offset + 100))
    }
    const rows = await db.select({ id: schema.notifications.id }).from(schema.notifications)
    expect(rows.length).toBe(1000)

    const page = await listNotifications(context, { unread: false, projectId: null, cursor: null, limit: 50 })
    expect(page.items.length).toBe(50)
    expect(page.unreadCount).toBe(1000)
    expect(page.nextCursor).toBeTruthy()
  }, 30_000)
})
