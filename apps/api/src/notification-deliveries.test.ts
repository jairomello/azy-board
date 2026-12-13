import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, test } from 'bun:test'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'

process.env.DATABASE_URL = ':memory:'

const { db } = await import('./db/index')
const schema = await import('./db/schema')
const { generateId } = await import('./utils/id')
const { persistence } = await import('./persistence/runtime')

await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })

const tenantId = generateId()
const userId = generateId()
const notificationId = generateId()
const deliveryId = generateId()
const now = new Date().toISOString()

beforeAll(async () => {
  await db.insert(schema.tenants).values({ id: tenantId, name: 'Fila', slug: `queue-${tenantId}`, createdAt: now })
  await db.insert(schema.users).values({
    id: userId, tenantId, email: `queue-${userId}@test.local`, passwordHash: 'hash', name: 'Queue',
    globalGroup: 'TEAM_MEMBER', theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', createdAt: now,
  })
  await db.insert(schema.notifications).values({
    id: notificationId, tenantId, userId, eventId: 'e1', eventKey: 'mention.created', projectId: null, itemId: null,
    title: 'Título', body: 'Corpo', payloadJson: '{}', reasonCode: 'mention.created', linkUrl: null,
    dedupeKey: 'dedupe-1', readAt: null, expiresAt: new Date(Date.now() + 86_400_000).toISOString(), createdAt: now,
  })
  await db.insert(schema.notificationDeliveries).values({
    id: deliveryId, tenantId, notificationId, userId, channel: 'EMAIL', status: 'PENDING', attempts: 0,
    nextAttemptAt: now, createdAt: now, updatedAt: now,
  })
})

describe('fila de entregas', () => {
  test('lista entregas vencidas com conteúdo', async () => {
    const due = await persistence.notificationDeliveries.listDue(now, 10)
    const item = due.find(entry => entry.id === deliveryId)
    expect(item).toMatchObject({ title: 'Título', body: 'Corpo', email: expect.stringContaining('@test.local') })
  })

  test('claim é exclusivo e markSent exige o dono do lease', async () => {
    const lease = new Date(Date.now() + 60_000).toISOString()
    expect(await persistence.notificationDeliveries.claim(tenantId, deliveryId, 'worker-a', lease, now)).toBe(true)
    expect(await persistence.notificationDeliveries.claim(tenantId, deliveryId, 'worker-b', lease, now)).toBe(false)
    expect(await persistence.notificationDeliveries.markSent(tenantId, deliveryId, 'worker-b', now)).toBe(false)
    expect(await persistence.notificationDeliveries.markSent(tenantId, deliveryId, 'worker-a', now)).toBe(true)
  })

  test('retry, dead-letter, requeue e estatísticas', async () => {
    const retryAt = new Date(Date.now() + 60_000).toISOString()
    // Reabre a entrega para os próximos cenários.
    const { eq } = await import('drizzle-orm')
    await db.update(schema.notificationDeliveries).set({ status: 'PENDING', leaseOwner: null, leaseExpiresAt: null, attempts: 0, nextAttemptAt: now, sentAt: null }).where(eq(schema.notificationDeliveries.id, deliveryId))
    const lease2 = new Date(Date.now() + 60_000).toISOString()
    expect(await persistence.notificationDeliveries.claim(tenantId, deliveryId, 'worker-c', lease2, now)).toBe(true)
    expect(await persistence.notificationDeliveries.markRetry(tenantId, deliveryId, 'worker-c', 1, 'TEMPORARY', retryAt, now)).toBe(true)
    const stats = await persistence.notificationDeliveries.stats(tenantId, now)
    expect(stats.pending).toBeGreaterThanOrEqual(1)

    await db.update(schema.notificationDeliveries).set({ status: 'PENDING', leaseOwner: null, leaseExpiresAt: null, nextAttemptAt: now }).where(eq(schema.notificationDeliveries.id, deliveryId))
    expect(await persistence.notificationDeliveries.claim(tenantId, deliveryId, 'worker-d', lease2, now)).toBe(true)
    expect(await persistence.notificationDeliveries.markDeadLetter(tenantId, deliveryId, 'worker-d', 5, 'PERMANENT', now)).toBe(true)
    const dead = await persistence.notificationDeliveries.listDeadLetters(tenantId, 10)
    expect(dead.some(entry => entry.id === deliveryId)).toBe(true)
    expect(await persistence.notificationDeliveries.requeueDeadLetter(tenantId, deliveryId, now)).toBe(true)
    const after = await persistence.notificationDeliveries.stats(tenantId, now)
    expect(after.deadLetters).toBe(0)
  })
})
