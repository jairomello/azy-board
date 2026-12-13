import { fileURLToPath } from 'node:url'
import { beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'

process.env.DATABASE_URL = ':memory:'

const { db } = await import('./db/index')
const schema = await import('./db/schema')
const { generateId } = await import('./utils/id')
const { persistence } = await import('./persistence/runtime')
const { FakeEmailProvider } = await import('./services/notifications/emailProvider')
const { runNotificationDigestRound } = await import('./services/notifications/digest')

await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })

const tenantId = generateId()
const userId = generateId()
const now = new Date().toISOString()
const context = { tenantId, actorUserId: null, actorKind: 'SYSTEM' as const }
const mutation = { ...context, mutation: { origin: 'TEST' as const, actorType: 'SYSTEM' as const, actorSource: 'REST' as const, actorLabel: null } }
let projectId = ''

beforeAll(async () => {
  await db.insert(schema.tenants).values({ id: tenantId, name: 'Digest', slug: `digest-${tenantId}`, createdAt: now })
  await db.insert(schema.users).values({
    id: userId, tenantId, email: `digest-${userId}@test.local`, passwordHash: 'hash', name: 'Digest',
    globalGroup: 'TEAM_MEMBER', theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', createdAt: now,
  })
  const project = await persistence.projects.createProject(mutation, { name: 'Projeto Digest', boardMode: 'SIMPLE' })
  projectId = project.id
  await persistence.projects.addProjectMember(context, projectId, { userId, role: 'MEMBER' })
})

beforeEach(async () => {
  await persistence.notifications.saveTenantSettings(context, { enabled: true, digestTimeMinutes: 0 })
  await db.delete(schema.notificationDigestRuns)
  await db.delete(schema.notifications)
  await db.delete(schema.userNotificationPreferences)
  await db.insert(schema.userNotificationPreferences).values({
    id: generateId(), tenantId, userId, eventKey: 'mention.created', enabled: true, emailEnabled: true,
    emailTiming: 'DIGEST', updatedAt: now,
  })
  await db.insert(schema.notifications).values({
    id: generateId(), tenantId, userId, eventId: 'e1', eventKey: 'mention.created', projectId: null, itemId: null,
    title: 'Menção', body: 'Você foi mencionado.', payloadJson: '{}', reasonCode: 'mention.created', linkUrl: null,
    dedupeKey: 'digest-1', readAt: null, expiresAt: new Date(Date.now() + 86_400_000).toISOString(), createdAt: now,
  })
})

describe('boletim diário', () => {
  test('envia um resumo por usuário e não duplica no mesmo dia', async () => {
    const provider = new FakeEmailProvider()
    const first = await runNotificationDigestRound({ provider, now: new Date() })
    expect(first.sent).toBe(1)
    expect(provider.sent).toHaveLength(1)
    expect(provider.sent[0]?.subject).toContain('resumo diário')
    expect(provider.sent[0]?.text).toContain('Menção')

    const second = await runNotificationDigestRound({ provider, now: new Date() })
    expect(second.sent).toBe(0)
    expect(provider.sent).toHaveLength(1)
  })

  test('projeto arquivado não entra no boletim, mas a notificação continua visível', async () => {
    await db.update(schema.notifications).set({ projectId })
    await persistence.projects.updateProject(context, projectId, { isArchived: true })
    await db.delete(schema.notificationDigestRuns)
    const provider = new FakeEmailProvider()
    const result = await runNotificationDigestRound({ provider, now: new Date() })
    expect(result.empty).toBe(1)
    expect(result.sent).toBe(0)
    expect(provider.sent).toHaveLength(0)
    const visible = await db.select({ id: schema.notifications.id }).from(schema.notifications)
    expect(visible).toHaveLength(1)
  })

  test('sem itens marca vazio e não envia', async () => {
    await db.delete(schema.notifications)
    const provider = new FakeEmailProvider()
    const result = await runNotificationDigestRound({ provider, now: new Date() })
    expect(result.empty).toBe(1)
    expect(provider.sent).toHaveLength(0)
  })
})
