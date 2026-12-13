import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, test } from 'bun:test'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'

process.env.DATABASE_URL = ':memory:'

const { db } = await import('./db/index')
const schema = await import('./db/schema')
await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })
const { persistence } = await import('./persistence/runtime')
const { generateId } = await import('./utils/id')
const { evaluateDispatchOutcome, listTenantIncidents, INCIDENT_FAILURE_THRESHOLD } = await import('./services/notifications/incidents')

const tenantId = generateId()
const adminId = generateId()
const rootId = generateId()
const memberId = generateId()
const context = { tenantId, actorUserId: null, actorKind: 'SYSTEM' as const }

async function seed() {
  const now = new Date().toISOString()
  const existing = await db.select({ id: schema.tenants.id }).from(schema.tenants).limit(1)
  if (!existing.length) {
    await db.insert(schema.tenants).values({ id: tenantId, name: 'Incidentes', slug: `inc-${tenantId}`, createdAt: now })
    const base = { tenantId, passwordHash: 'hash', theme: 'light' as const, lightShellTheme: 'petroleum' as const, language: 'pt-BR' as const, createdAt: now }
    await db.insert(schema.users).values({ ...base, id: adminId, email: `admin-${adminId}@test.local`, name: 'Admin', globalGroup: 'ADMIN' })
    await db.insert(schema.users).values({ ...base, id: rootId, email: `root-${rootId}@test.local`, name: 'Root', globalGroup: 'ROOT' })
    await db.insert(schema.users).values({ ...base, id: memberId, email: `member-${memberId}@test.local`, name: 'Member', globalGroup: 'TEAM_MEMBER' })
  }
}

async function notificationCount(userId: string): Promise<number> {
  const rows = await db.select({ userId: schema.notifications.userId }).from(schema.notifications)
  return rows.filter(row => row.userId === userId).length
}

beforeEach(async () => {
  await seed()
  await db.delete(schema.notifications)
  await db.delete(schema.notificationIncidents)
  await persistence.notifications.saveTenantSettings(context, { enabled: true })
})

describe('incidentes operacionais', () => {
  test('3 rodadas falhas abrem incidente e alertam ADMIN/ROOT, não MEMBER', async () => {
    for (let round = 0; round < INCIDENT_FAILURE_THRESHOLD - 1; round += 1) {
      await evaluateDispatchOutcome({ tenantId, sent: 0, failed: 2, paused: 0, causeCode: 'SMTP_TIMEOUT' })
    }
    expect(await listTenantIncidents(tenantId)).toHaveLength(0)

    await evaluateDispatchOutcome({ tenantId, sent: 0, failed: 2, paused: 0, causeCode: 'SMTP_TIMEOUT' })
    const incidents = await listTenantIncidents(tenantId)
    expect(incidents).toHaveLength(1)
    expect(incidents[0]).toMatchObject({ status: 'OPEN', consecutiveFailures: 3, causeCode: 'SMTP_TIMEOUT' })

    expect(await notificationCount(adminId)).toBe(1)
    expect(await notificationCount(rootId)).toBe(1)
    expect(await notificationCount(memberId)).toBe(0)

    const adminNotification = (await db.select().from(schema.notifications)).find(row => row.userId === adminId)
    expect(adminNotification?.eventKey).toBe('system.incident')
    expect(adminNotification?.reasonCode).toBe('operational.incident')
  })

  test('cooldown de 60 min impede novo alerta do mesmo incidente', async () => {
    for (let round = 0; round < INCIDENT_FAILURE_THRESHOLD + 2; round += 1) {
      await evaluateDispatchOutcome({ tenantId, sent: 0, failed: 1, paused: 0, causeCode: 'SMTP_TIMEOUT' })
    }
    expect(await notificationCount(adminId)).toBe(1)
    const incidents = await listTenantIncidents(tenantId)
    expect(incidents[0]?.alertCount).toBe(1)
  })

  test('pausa de credencial abre incidente próprio', async () => {
    for (let round = 0; round < INCIDENT_FAILURE_THRESHOLD; round += 1) {
      await evaluateDispatchOutcome({ tenantId, sent: 0, failed: 1, paused: 1, causeCode: 'AUTH_FAILED' })
    }
    const incidents = await listTenantIncidents(tenantId)
    expect(incidents.some(item => item.kind === 'PROVIDER_PAUSED' && item.status === 'OPEN')).toBe(true)
  })

  test('sucesso resolve o incidente e envia aviso de recuperação', async () => {
    for (let round = 0; round < INCIDENT_FAILURE_THRESHOLD; round += 1) {
      await evaluateDispatchOutcome({ tenantId, sent: 0, failed: 1, paused: 0, causeCode: 'SMTP_TIMEOUT' })
    }
    await evaluateDispatchOutcome({ tenantId, sent: 1, failed: 0, paused: 0 })
    const incidents = await listTenantIncidents(tenantId)
    expect(incidents[0]).toMatchObject({ status: 'RESOLVED' })
    expect(incidents[0]?.resolvedAt).toBeTruthy()
    expect(await notificationCount(adminId)).toBe(2)
  })

  test('sequência curta de falhas não vira incidente visível', async () => {
    await evaluateDispatchOutcome({ tenantId, sent: 0, failed: 1, paused: 0, causeCode: 'SMTP_TIMEOUT' })
    await evaluateDispatchOutcome({ tenantId, sent: 1, failed: 0, paused: 0 })
    expect(await listTenantIncidents(tenantId)).toHaveLength(0)
    expect(await notificationCount(adminId)).toBe(0)
  })
})
