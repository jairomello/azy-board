import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from 'pg'
import { shouldRunPostgresTests } from './db/postgres/pgTestSupport'
import type { AdvancedFixtureTenant } from './scripts/advancedFixtures'

// [ADVANCED-NOTIF] Ausência limpa, habilitação, convite e claim concorrente em
// PostgreSQL + Valkey reais. Roda só com TEST_PG_URL (job advanced do CI).
const PG_URL = process.env.TEST_PG_URL ?? 'postgresql://postgres:postgres@localhost:5432/azyboard_notif_advanced'
const runPostgres = await shouldRunPostgresTests(PG_URL)
const instanceDir = mkdtempSync(join(tmpdir(), 'azyboard-advanced-notif-'))

describe.skipIf(!runPostgres)('ADVANCED notificações (PostgreSQL + Valkey)', () => {
  let app: { request: (path: string, init?: RequestInit) => Promise<Response> }
  let closeRuntime: () => Promise<void>
  let fixtures: AdvancedFixtureTenant[]
  let persistenceModule: typeof import('./persistence/runtime').persistence
  let isEnabled: (tenantId: string) => Promise<boolean>
  let refreshWorkers: () => Promise<boolean>
  let workersRunning: () => boolean

  beforeAll(async () => {
    process.env.AZYBOARD_INSTALL_PROFILE = 'ADVANCED'
    process.env.DATABASE_URL = PG_URL
    process.env.REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://127.0.0.1:6379'
    process.env.AZYBOARD_INSTANCE_DIR = instanceDir
    process.env.NODE_ENV = 'test'
    process.env.JWT_SECRET = 'advanced-notif-test-secret'

    const setup = new Client({ connectionString: PG_URL })
    await setup.connect()
    await setup.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;')
    await setup.end()
    const dir = join(import.meta.dir, 'db', 'postgres', 'migrations')
    const files = readdirSync(dir).filter(name => name.endsWith('.sql')).sort()
    const client = new Client({ connectionString: PG_URL })
    await client.connect()
    for (const file of files) await client.query(readFileSync(join(dir, file), 'utf8'))
    await client.end()

    const runtime = await import('./persistence/runtime')
    closeRuntime = runtime.closeRuntime
    persistenceModule = runtime.persistence
    const { ensureInstallationMarkers } = await import('./db/installationMarkers')
    await ensureInstallationMarkers(runtime.installProfile, runtime.createMarkerStore())
    const { hashPassword } = await import('./services/auth')
    const { seedAdvancedFixtures } = await import('./scripts/advancedFixtures')
    fixtures = await seedAdvancedFixtures(runtime.persistence, { hashPassword, password: 'SenhaForte123!' })
    const flag = await import('./services/notificationFlag')
    isEnabled = flag.isNotificationsEnabled
    const workers = await import('./services/notifications/workerLifecycle')
    refreshWorkers = workers.refreshNotificationWorkers
    workersRunning = workers.areNotificationWorkersRunning
    app = (await import('./index')).app as typeof app
  })

  afterAll(async () => { await closeRuntime?.() })

  async function login(email: string, password: string): Promise<string> {
    const response = await app.request('/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
    })
    expect(response.status).toBe(200)
    const match = (response.headers.get('set-cookie') ?? '').match(/session=([^;]+)/)
    return `session=${match![1]}`
  }

  const contextFor = (tenantId: string) => ({ tenantId, actorUserId: null, actorKind: 'SYSTEM' as const })

  test('flag desligado não expõe rotas, workers, ajuda nem convites', async () => {
    const fixture = fixtures[0]!
    await persistenceModule.notifications.saveTenantSettings(contextFor(fixture.tenantId), { enabled: false })
    const workers = await import('./services/notificationFlag')
    workers.clearNotificationsFlagCache()
    expect(await refreshWorkers()).toBe(false)
    expect(workersRunning()).toBe(false)

    const cookie = await login(fixture.adminEmail, fixture.adminPassword)
    expect((await app.request('/api/notifications', { headers: { Cookie: cookie } })).status).toBe(404)
    expect((await app.request('/api/tenant/notifications/status', { headers: { Cookie: cookie } })).status).toBe(404)
    const help = await (await app.request('/api/help/index', { headers: { Cookie: cookie } })).json() as { modules: Array<{ id: string }> }
    expect(help.modules.some(module => module.id === '11')).toBe(false)
    const invite = await app.request('/api/users', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ name: 'Bloqueado', email: `blocked-${fixture.tenantId}@test.local`, sendInvite: true }),
    })
    expect(invite.status).toBe(400)
  })

  test('habilitar expõe sino, convite, ajuda e inicia workers', async () => {
    const fixture = fixtures[0]!
    const cookie = await login(fixture.adminEmail, fixture.adminPassword)
    const enable = await app.request('/api/tenant/features/notifications', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ enabled: true }),
    })
    expect(enable.status).toBe(200)
    expect(await isEnabled(fixture.tenantId)).toBe(true)
    expect(workersRunning()).toBe(true)

    expect((await app.request('/api/notifications/unread-count', { headers: { Cookie: cookie } })).status).toBe(200)
    const help = await (await app.request('/api/help/index', { headers: { Cookie: cookie } })).json() as { modules: Array<{ id: string }> }
    expect(help.modules.some(module => module.id === '11')).toBe(true)

    const email = `invite-${fixture.tenantId}@test.local`
    const invite = await app.request('/api/users', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ name: 'Convidado', email, sendInvite: true }),
    })
    expect(invite.status).toBe(201)
    const body = await invite.json() as { id: string; invitation: { status: string } }
    expect(body.invitation.status).toBe('PENDING')
    const resend = await app.request(`/api/users/${body.id}/invitation/resend`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: '{}',
    })
    expect(resend.status).toBe(200)
    const revoke = await app.request(`/api/users/${body.id}/invitation`, { method: 'DELETE', headers: { Cookie: cookie } })
    expect(revoke.status).toBe(200)
  })

  test('projeto arquivado é ignorado pela expansão também no PostgreSQL', async () => {
    const fixture = fixtures[0]!
    const { expandPendingNotificationEvents } = await import('./services/notifications/expansion')
    const mutation = {
      tenantId: fixture.tenantId, actorUserId: fixture.adminUserId, actorKind: 'USER' as const, globalGroup: 'ADMIN' as const,
      mutation: { origin: 'TEST' as const, actorType: 'USER' as const, actorSource: 'REST' as const, actorLabel: null },
    }
    const project = await persistenceModule.projects.createProject(mutation, { name: `Arquivado ${Date.now()}`, boardMode: 'SIMPLE' })
    await persistenceModule.projects.addProjectMember(contextFor(fixture.tenantId), project.id, { userId: fixture.adminUserId, role: 'MEMBER' })
    await persistenceModule.projects.updateProject(contextFor(fixture.tenantId), project.id, { isArchived: true })
    expect(await persistenceModule.notificationExpansion.getProjectNotificationState(fixture.tenantId, project.id)).toEqual({ isArchived: true })

    // O arquivamento e a inclusão de membro agora capturam eventos no PostgreSQL.
    // Encerra esses eventos de preparação para isolar o evento de sprint testado.
    const setupEvents = (await persistenceModule.notificationEvents.listPendingForExpansion(1000))
      .filter(event => event.tenantId === fixture.tenantId && event.projectId === project.id)
    expect(setupEvents.map(event => event.eventKey)).toContain('project.archived')
    for (const event of setupEvents) {
      await persistenceModule.notificationEvents.markExpanded(contextFor(fixture.tenantId), event.id, new Date().toISOString())
    }

    await persistenceModule.notificationEvents.append(contextFor(fixture.tenantId), {
      projectId: project.id, eventKey: 'sprint.started', actorId: null, actorKind: 'SYSTEM',
      itemId: null, itemTitleSnapshot: null, payload: { sprintName: 'Arquivada' },
      occurredAt: new Date().toISOString(), idempotencyKey: `adv-archived:${project.id}:${Date.now()}`,
    })
    await expandPendingNotificationEvents()
    const now = new Date()
    const page = await persistenceModule.notificationCenter.list(
      { tenantId: fixture.tenantId, actorUserId: fixture.adminUserId, actorKind: 'USER', globalGroup: 'ADMIN' },
      { unread: false, projectId: project.id, cursor: null, limit: 100, nowIso: now.toISOString(), retentionCutoff: new Date(now.getTime() - 90 * 86_400_000).toISOString() },
    )
    expect(page.items).toHaveLength(0)
  })

  test('atualização parcial das configurações preserva enabled e os demais campos', async () => {
    const fixture = fixtures[0]!
    const context = contextFor(fixture.tenantId)
    await persistenceModule.notifications.saveTenantSettings(context, {
      enabled: true, queueIntervalMinutes: 10, purgeIntervalHours: 24,
    })
    const nowIso = new Date().toISOString()
    const updated = await persistenceModule.notifications.saveTenantSettings(context, {
      lastPurgeAt: nowIso, lastPurgeRemoved: 7,
    })
    expect(updated.enabled).toBe(true)
    expect(updated.queueIntervalMinutes).toBe(10)
    expect(updated.purgeIntervalHours).toBe(24)
    expect(updated.lastPurgeAt).toBe(nowIso)
    expect(updated.lastPurgeRemoved).toBe(7)

    const saved = await persistenceModule.notifications.getTenantSettings(context)
    expect(saved).toMatchObject({ enabled: true, queueIntervalMinutes: 10, purgeIntervalHours: 24, lastPurgeRemoved: 7 })
  })

  test('dois workers concorrentes enviam a mesma entrega uma única vez', async () => {
    const fixture = fixtures[0]!
    const context = contextFor(fixture.tenantId)
    const userId = fixture.adminUserId
    await persistenceModule.notifications.saveTenantSettings(context, {
      enabled: true, businessDays: '1,2,3,4,5,6,7', businessStartMinutes: 0, businessEndMinutes: 1439, timezone: 'UTC',
    })
    const now = new Date()
    const nowIso = now.toISOString()
    const [notification] = await persistenceModule.notificationExpansion.createNotifications([{
      tenantId: fixture.tenantId, userId, eventId: `adv-${now.getTime()}`, eventKey: 'mention.created',
      projectId: null, itemId: null, title: 'Concorrência', body: 'Entrega única', payloadJson: '{}',
      reasonCode: 'mention.created', linkUrl: null, dedupeKey: `adv-${now.getTime()}`,
      expiresAt: new Date(now.getTime() + 90 * 86_400_000).toISOString(), createdAt: nowIso,
    }])
    await persistenceModule.notificationExpansion.createDeliveries([{
      tenantId: fixture.tenantId, notificationId: notification!.id, userId, nextAttemptAt: nowIso,
    }])
    const { runNotificationDispatchRound } = await import('./services/notifications/dispatcher')
    const { FakeEmailProvider } = await import('./services/notifications/emailProvider')
    const first = new FakeEmailProvider()
    const second = new FakeEmailProvider()
    const [a, b] = await Promise.all([
      runNotificationDispatchRound({ provider: first, workerId: 'api-a', now }),
      runNotificationDispatchRound({ provider: second, workerId: 'api-b', now }),
    ])
    expect(a.sent + b.sent).toBe(1)
    expect(first.sent.length + second.sent.length).toBe(1)
  })
})
