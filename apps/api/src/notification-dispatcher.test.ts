import { fileURLToPath } from 'node:url'
import { beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'
import { eq } from 'drizzle-orm'

process.env.DATABASE_URL = ':memory:'

const { db } = await import('./db/index')
const schema = await import('./db/schema')
const { generateId } = await import('./utils/id')
const { persistence } = await import('./persistence/runtime')
const { FakeEmailProvider, EmailProviderError } = await import('./services/notifications/emailProvider')
const { runNotificationDispatchRound } = await import('./services/notifications/dispatcher')

await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })

const tenantId = generateId()
const userId = generateId()
const now = new Date().toISOString()
let counter = 0
let projectId = ''
const mutation = { tenantId, actorUserId: null, actorKind: 'SYSTEM' as const, mutation: { origin: 'TEST' as const, actorType: 'SYSTEM' as const, actorSource: 'REST' as const, actorLabel: null } }

beforeAll(async () => {
  await db.insert(schema.tenants).values({ id: tenantId, name: 'Dispatcher', slug: `dispatcher-${tenantId}`, createdAt: now })
  await db.insert(schema.users).values({
    id: userId, tenantId, email: `dispatch-${userId}@test.local`, passwordHash: 'hash', name: 'Dispatch',
    globalGroup: 'TEAM_MEMBER', theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', createdAt: now,
  })
  const project = await persistence.projects.createProject(mutation, { name: 'Projeto Dispatcher', boardMode: 'SIMPLE' })
  projectId = project.id
})

beforeEach(async () => {
  await persistence.notifications.saveTenantSettings({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, {
    enabled: true, businessDays: '1,2,3,4,5,6,7', businessStartMinutes: 0, businessEndMinutes: 1440, maxAttempts: 3,
  })
  await db.delete(schema.notificationDeliveries)
  await db.delete(schema.notifications)
})

async function createDelivery(opts: { projectId?: string | null; email?: string | null } = {}) {
  counter += 1
  const notificationId = generateId()
  const deliveryId = generateId()
  await db.insert(schema.notifications).values({
    id: notificationId, tenantId, userId, eventId: `e-${counter}`, eventKey: 'mention.created',
    projectId: opts.projectId ?? null, itemId: null, title: 'Título', body: 'Corpo', payloadJson: '{}',
    reasonCode: 'mention.created', linkUrl: null, dedupeKey: `d-${counter}`, readAt: null,
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(), createdAt: now,
  })
  await db.insert(schema.notificationDeliveries).values({
    id: deliveryId, tenantId, notificationId, userId, channel: 'EMAIL', status: 'PENDING', attempts: 0,
    nextAttemptAt: now, createdAt: now, updatedAt: now,
  })
  return deliveryId
}

function deliveryRow(id: string) {
  return db.select().from(schema.notificationDeliveries).where(eq(schema.notificationDeliveries.id, id)).get()
}

describe('dispatcher de e-mail', () => {
  test('envia, marca SENT e entrega ao provedor fake', async () => {
    const id = await createDelivery()
    const provider = new FakeEmailProvider()
    const result = await runNotificationDispatchRound({ provider, now: new Date(), workerId: 'w1' })
    expect(result.sent).toBe(1)
    expect(provider.sent).toHaveLength(1)
    expect(provider.sent[0]?.subject).toBe('Título')
    expect(deliveryRow(id)?.status).toBe('SENT')
  })

  test('projeto arquivado é suprimido antes de chamar o provedor', async () => {
    const id = await createDelivery({ projectId })
    await persistence.projects.updateProject({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, projectId, { isArchived: true })
    const provider = new FakeEmailProvider()
    const result = await runNotificationDispatchRound({ provider, now: new Date(), workerId: 'w1' })
    expect(result.suppressed).toBe(1)
    expect(provider.sent).toHaveLength(0)
    const row = deliveryRow(id)
    expect(row?.status).toBe('SUPPRESSED')
    expect(row?.lastErrorCode).toBe('PROJECT_INELIGIBLE')
  })

  test('falha transitória agenda retry com tentativa', async () => {
    const id = await createDelivery()
    const provider = new FakeEmailProvider()
    provider.failNext = new EmailProviderError('TRANSIENT', 'TIMEOUT')
    const result = await runNotificationDispatchRound({ provider, now: new Date(), workerId: 'w1' })
    expect(result.retried).toBe(1)
    const row = deliveryRow(id)
    expect(row?.status).toBe('PENDING')
    expect(row?.attempts).toBe(1)
  })

  test('falha permanente vai para dead-letter', async () => {
    const id = await createDelivery()
    const provider = new FakeEmailProvider()
    provider.failNext = new EmailProviderError('PERMANENT', 'INVALID_ADDRESS')
    const result = await runNotificationDispatchRound({ provider, now: new Date(), workerId: 'w1' })
    expect(result.dead).toBe(1)
    expect(deliveryRow(id)?.status).toBe('DEAD_LETTER')
  })

  test('falha de autenticação pausa a entrega', async () => {
    const id = await createDelivery()
    const provider = new FakeEmailProvider()
    provider.failNext = new EmailProviderError('AUTH', 'AUTH_FAILED')
    const result = await runNotificationDispatchRound({ provider, now: new Date(), workerId: 'w1' })
    expect(result.paused).toBe(1)
    expect(deliveryRow(id)?.status).toBe('PAUSED')
  })

  test('acesso revogado suprime a entrega', async () => {
    const id = await createDelivery({ projectId: 'project-sem-membership' })
    const provider = new FakeEmailProvider()
    const result = await runNotificationDispatchRound({ provider, now: new Date(), workerId: 'w1' })
    expect(result.suppressed).toBe(1)
    expect(provider.sent).toHaveLength(0)
    expect(deliveryRow(id)?.status).toBe('SUPPRESSED')
  })

  test('fora da janela comercial não envia e mantém pendente', async () => {
    await persistence.notifications.saveTenantSettings({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, {
      enabled: true, businessDays: '1,2,3,4,5', businessStartMinutes: 540, businessEndMinutes: 1020,
    })
    const id = await createDelivery()
    const provider = new FakeEmailProvider()
    const at = new Date('2026-12-13T06:00:00.000Z') // domingo/fora da janela em São Paulo
    const result = await runNotificationDispatchRound({ provider, now: at, workerId: 'w1' })
    expect(result.sent).toBe(0)
    expect(deliveryRow(id)?.status).toBe('PENDING')
  })
})
