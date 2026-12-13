import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, test } from 'bun:test'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'

process.env.DATABASE_URL = ':memory:'

const { db } = await import('./db/index')
const schema = await import('./db/schema')
await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })
const { persistence } = await import('./persistence/runtime')
const { generateId } = await import('./utils/id')
const { clearNotificationsFlagCache, setNotificationsEnabled } = await import('./services/notificationFlag')
const {
  areNotificationWorkersRunning,
  refreshNotificationWorkers,
  stopNotificationWorkers,
} = await import('./services/notifications/workerLifecycle')

const tenantId = generateId()
const context = { tenantId, actorUserId: null, actorKind: 'SYSTEM' as const }

async function ensureTenant() {
  const [row] = await db.select({ id: schema.tenants.id }).from(schema.tenants).limit(1)
  if (row) return
  await db.insert(schema.tenants).values({
    id: tenantId, name: 'Workers', slug: `workers-${tenantId}`, createdAt: new Date().toISOString(),
  })
}

beforeEach(async () => {
  await ensureTenant()
  stopNotificationWorkers()
  clearNotificationsFlagCache()
})

describe('ciclo de vida dos workers de notificações', () => {
  test('flag desligado no boot não inicia nenhum worker', async () => {
    await persistence.notifications.saveTenantSettings(context, { enabled: false })
    expect(await refreshNotificationWorkers()).toBe(false)
    expect(areNotificationWorkersRunning()).toBe(false)
  })

  test('habilitar inicia e desabilitar para os workers', async () => {
    await persistence.notifications.saveTenantSettings(context, { enabled: false })
    expect(await refreshNotificationWorkers()).toBe(false)

    await setNotificationsEnabled({ tenantId, enabled: true, actorUserId: null })
    expect(areNotificationWorkersRunning()).toBe(true)

    await setNotificationsEnabled({ tenantId, enabled: false, actorUserId: null })
    expect(areNotificationWorkersRunning()).toBe(false)

    // Reabilitar volta a iniciar (entregas pendentes são retomadas pelos jobs).
    await setNotificationsEnabled({ tenantId, enabled: true, actorUserId: null })
    expect(areNotificationWorkersRunning()).toBe(true)
  })

  test('parada é idempotente e não deixa timer órfão', async () => {
    await persistence.notifications.saveTenantSettings(context, { enabled: true })
    expect(await refreshNotificationWorkers()).toBe(true)
    stopNotificationWorkers()
    stopNotificationWorkers()
    expect(areNotificationWorkersRunning()).toBe(false)
  })
})
