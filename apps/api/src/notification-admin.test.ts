import { fileURLToPath } from 'node:url'
import { beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'

process.env.DATABASE_URL = ':memory:'
process.env.LOGIN_PROGRESSIVE_DELAY_MS = '0'

const { app } = await import('./index')
const { db } = await import('./db/index')
const schema = await import('./db/schema')
const { hashPassword } = await import('./services/auth')
const { generateId } = await import('./utils/id')
const { persistence } = await import('./persistence/runtime')
const { clearNotificationsFlagCache } = await import('./services/notificationFlag')

await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })

const tenantId = generateId()
const adminId = generateId()
const memberId = generateId()
const password = 'SenhaForte!123'
const context = { tenantId, actorUserId: null, actorKind: 'SYSTEM' as const }
let adminSession = ''
let memberSession = ''

async function login(email: string) {
  const response = await app.fetch(new Request('http://test.local/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
  }))
  return (response.headers.get('set-cookie') ?? '').match(/session=([^;]+)/)?.[1] ?? ''
}

beforeAll(async () => {
  const now = new Date().toISOString()
  await db.insert(schema.tenants).values({ id: tenantId, name: 'Admin Notif', slug: `admin-notif-${tenantId}`, createdAt: now })
  const hash = await hashPassword(password)
  await db.insert(schema.users).values([
    { id: adminId, tenantId, email: `admin-${adminId}@test.local`, passwordHash: hash, name: 'Admin', globalGroup: 'ADMIN', theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', createdAt: now },
    { id: memberId, tenantId, email: `member-${memberId}@test.local`, passwordHash: hash, name: 'Member', globalGroup: 'TEAM_MEMBER', theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', createdAt: now },
  ])
  adminSession = await login(`admin-${adminId}@test.local`)
  memberSession = await login(`member-${memberId}@test.local`)
})

beforeEach(async () => {
  clearNotificationsFlagCache()
  await db.delete(schema.notificationCatalogSettings)
  await db.delete(schema.tenantNotificationSettings)
  await persistence.notifications.saveTenantSettings(context, { enabled: true })
})

function api(path: string, method: 'GET' | 'PATCH' = 'GET', body?: unknown, session = adminSession) {
  return app.fetch(new Request(`http://test.local/api/tenant/notifications${path}`, {
    method,
    headers: { cookie: `session=${session}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }))
}

describe('administração de notificações — catálogo e parâmetros', () => {
  test('catálogo é exibido por grupo com defaults', async () => {
    const response = await api('/catalog')
    expect(response.status).toBe(200)
    const body = await response.json() as { version: number; groups: Array<{ id: string; items: Array<{ key: string; enabled: boolean; mandatory: boolean; appRequired: boolean }> }> }
    expect(body.version).toBe(2)
    expect(body.groups.length).toBeGreaterThan(0)
    const mention = body.groups.flatMap(group => group.items).find(item => item.key === 'mention.created')
    expect(mention).toMatchObject({ enabled: true, mandatory: false, appRequired: false })
  })

  test('override administrativo preserva precedência e captura os novos defaults', async () => {
    const before = await (await api('/catalog')).json() as { groups: Array<{ items: Array<{ key: string; enabled: boolean; defaultEnabled: boolean; defaultEmailEnabled: boolean }> }> }
    const sprintBefore = before.groups.flatMap(group => group.items).find(item => item.key === 'sprint.started')
    expect(sprintBefore).toMatchObject({ enabled: false, defaultEnabled: false, defaultEmailEnabled: false })

    await api('/catalog', 'PATCH', { items: [{ eventKey: 'sprint.started', enabled: true, mandatory: false }] })
    const after = await (await api('/catalog')).json() as { groups: Array<{ items: Array<{ key: string; enabled: boolean; defaultEnabled: boolean; defaultEmailEnabled: boolean }> }> }
    expect(after.groups.flatMap(group => group.items).find(item => item.key === 'sprint.started')).toMatchObject({
      enabled: true, defaultEnabled: false, defaultEmailEnabled: false,
    })
  })

  test('desabilitar item remove das preferências e rejeita chave desconhecida', async () => {
    const patch = await api('/catalog', 'PATCH', { items: [{ eventKey: 'card.archived', enabled: false, mandatory: false }] })
    expect(patch.status).toBe(200)

    const prefs = await app.fetch(new Request('http://test.local/api/notifications/preferences', { headers: { cookie: `session=${memberSession}` } }))
    const body = await prefs.json() as { groups: Array<{ items: Array<{ key: string }> }> }
    expect(body.groups.flatMap(group => group.items).some(item => item.key === 'card.archived')).toBe(false)

    const unknown = await api('/catalog', 'PATCH', { items: [{ eventKey: 'card.inventado', enabled: true, mandatory: false }] })
    expect(unknown.status).toBe(400)
    expect((await unknown.json() as { error: { code: string } }).error.code).toBe('CATALOG_EVENT_UNKNOWN')
  })

  test('marcar item como obrigatório força in-app nas preferências', async () => {
    await api('/catalog', 'PATCH', { items: [{ eventKey: 'sprint.finished', enabled: true, mandatory: true }] })
    await app.fetch(new Request('http://test.local/api/notifications/preferences', {
      method: 'PUT', headers: { cookie: `session=${memberSession}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: [{ eventKey: 'sprint.finished', enabled: false, emailEnabled: false, emailTiming: 'IMMEDIATE' }] }),
    }))
    const prefs = await app.fetch(new Request('http://test.local/api/notifications/preferences', { headers: { cookie: `session=${memberSession}` } }))
    const body = await prefs.json() as { groups: Array<{ items: Array<{ key: string; enabled: boolean; mandatory: boolean; emailEnabled: boolean }> }> }
    expect(body.groups.flatMap(group => group.items).find(item => item.key === 'sprint.finished')).toMatchObject({
      enabled: true, mandatory: true, emailEnabled: false,
    })
  })

  test('parâmetros têm defaults, aceitam faixas válidas e rejeitam inválidos', async () => {
    const initial = await (await api('/settings')).json() as { queueIntervalMinutes: number; retentionDays: number }
    expect(initial.queueIntervalMinutes).toBe(5)
    expect(initial.retentionDays).toBe(90)

    const updated = await api('/settings', 'PATCH', { queueIntervalMinutes: 10, maxAttempts: 7, retentionDays: 30, businessDays: '1,2,3', timezone: 'America/Recife' })
    expect(updated.status).toBe(200)
    expect(await updated.json()).toMatchObject({ queueIntervalMinutes: 10, maxAttempts: 7, retentionDays: 30, businessDays: '1,2,3', timezone: 'America/Recife' })

    for (const invalid of [{ queueIntervalMinutes: 0 }, { maxAttempts: 21 }, { retentionDays: 0 }, { timezone: 'Marte/Base' }, { businessDays: '9' }, { businessStartMinutes: 1080, businessEndMinutes: 480 }]) {
      const response = await api('/settings', 'PATCH', invalid)
      expect(response.status).toBe(400)
    }
  })

  test('status consolida fila, e-mail e incidentes sem segredo', async () => {
    const response = await api('/status')
    expect(response.status).toBe(200)
    const body = await response.json() as { enabled: boolean; queue: { pending: number }; email: { hasSecret: boolean }; incidents: unknown[]; settings: { queueIntervalMinutes: number }; workersRunning: boolean }
    expect(body.enabled).toBe(true)
    expect(body.queue.pending).toBe(0)
    expect(body.email.hasSecret).toBe(false)
    expect(body.incidents).toEqual([])
    expect(body.settings.queueIntervalMinutes).toBe(5)
    expect(typeof body.workersRunning).toBe('boolean')
  })

  test('MEMBRO não acessa catálogo nem parâmetros', async () => {
    expect((await api('/catalog', 'GET', undefined, memberSession)).status).toBe(403)
    expect((await api('/settings', 'GET', undefined, memberSession)).status).toBe(403)
    expect((await api('/status', 'GET', undefined, memberSession)).status).toBe(403)
  })
})
