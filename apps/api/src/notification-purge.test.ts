import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, test } from 'bun:test'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'

process.env.DATABASE_URL = ':memory:'

const { db } = await import('./db/index')
const schema = await import('./db/schema')
await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })
const { persistence } = await import('./persistence/runtime')
const { generateId } = await import('./utils/id')
const { runNotificationPurgeRound } = await import('./services/notifications/purge')

const tenantId = generateId()
const userId = generateId()
const context = { tenantId, actorUserId: null, actorKind: 'SYSTEM' as const }
const DAY_MS = 86_400_000

async function seedBase() {
  const now = new Date().toISOString()
  const existing = await db.select({ id: schema.tenants.id }).from(schema.tenants).limit(1)
  if (existing.length) return
  await db.insert(schema.tenants).values({ id: tenantId, name: 'Purge', slug: `purge-${tenantId}`, createdAt: now })
  await db.insert(schema.users).values({
    id: userId, tenantId, email: `purge-${userId}@test.local`, passwordHash: 'hash', name: 'Purge',
    globalGroup: 'TEAM_MEMBER', theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', createdAt: now,
  })
}

function notification(id: string, createdAt: string) {
  return {
    id, tenantId, userId, eventId: `e-${id}`, eventKey: 'mention.created', projectId: null, itemId: null,
    title: 'T', body: 'B', payloadJson: '{}', reasonCode: null, linkUrl: null, dedupeKey: `d-${id}`,
    readAt: null, expiresAt: new Date(Date.now() + DAY_MS).toISOString(), createdAt,
  }
}

beforeEach(async () => {
  await seedBase()
  await db.delete(schema.notificationDeliveries)
  await db.delete(schema.notifications)
  await db.delete(schema.notificationEvents)
  await persistence.notifications.saveTenantSettings(context, { enabled: false, retentionDays: 90, purgeIntervalHours: 24, lastPurgeAt: null, lastPurgeRemoved: 0 })
})

describe('expurgo periódico', () => {
  test('remove antigos em lote, preserva pendentes e registra o resultado', async () => {
    const now = new Date()
    const oldIso = new Date(now.getTime() - 120 * DAY_MS).toISOString()
    const recentIso = now.toISOString()
    await db.insert(schema.notifications).values([
      notification('old-notification', oldIso),
      notification('recent-notification', recentIso),
      notification('pending-notification', recentIso),
    ])
    await db.insert(schema.notificationEvents).values([
      { id: 'old-event', tenantId, projectId: null, eventKey: 'mention.created', actorId: null, actorKind: 'SYSTEM', itemId: null, itemTitleSnapshot: null, payloadJson: '{}', occurredAt: oldIso, idempotencyKey: 'old', status: 'EXPANDED', attempts: 0, lastError: null, expandedAt: oldIso, createdAt: oldIso },
      { id: 'recent-event', tenantId, projectId: null, eventKey: 'mention.created', actorId: null, actorKind: 'SYSTEM', itemId: null, itemTitleSnapshot: null, payloadJson: '{}', occurredAt: recentIso, idempotencyKey: 'recent', status: 'EXPANDED', attempts: 0, lastError: null, expandedAt: recentIso, createdAt: recentIso },
    ])
    await db.insert(schema.notificationDeliveries).values([
      { id: 'old-sent', tenantId, notificationId: 'old-notification', userId, channel: 'EMAIL', status: 'SENT', attempts: 1, nextAttemptAt: oldIso, createdAt: oldIso, updatedAt: oldIso },
      { id: 'old-pending', tenantId, notificationId: 'pending-notification', userId, channel: 'EMAIL', status: 'PENDING', attempts: 1, nextAttemptAt: oldIso, createdAt: oldIso, updatedAt: oldIso },
      { id: 'recent-sent', tenantId, notificationId: 'recent-notification', userId, channel: 'EMAIL', status: 'SENT', attempts: 1, nextAttemptAt: recentIso, createdAt: recentIso, updatedAt: recentIso },
    ])

    const result = await runNotificationPurgeRound({ now })
    expect(result.removed).toBe(3)
    const remainingNotifications = await db.select({ id: schema.notifications.id }).from(schema.notifications)
    expect(remainingNotifications.map(row => row.id).sort()).toEqual(['pending-notification', 'recent-notification'])
    const remainingDeliveries = await db.select({ id: schema.notificationDeliveries.id }).from(schema.notificationDeliveries)
    expect(remainingDeliveries.map(row => row.id).sort()).toEqual(['old-pending', 'recent-sent'])

    const settings = await persistence.notifications.getTenantSettings(context)
    expect(settings?.lastPurgeRemoved).toBe(3)
    expect(settings?.lastPurgeAt).toBeTruthy()

    // Segunda rodada no mesmo intervalo não é executada; nenhum erro por repetição.
    const second = await runNotificationPurgeRound({ now })
    expect(second.removed).toBe(0)
    expect(second.tenants[0]?.skipped).toBe(true)
  })

  test('executa mesmo com o módulo desligado', async () => {
    const result = await runNotificationPurgeRound()
    expect(result.tenants[0]?.skipped).toBe(false)
  })
})
