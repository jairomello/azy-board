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
const userId = generateId()
const email = `center-${userId}@test.local`
const password = 'SenhaForte!123'
const context = { tenantId, actorUserId: null, actorKind: 'SYSTEM' as const }
let session = ''

beforeAll(async () => {
  const now = new Date().toISOString()
  await db.insert(schema.tenants).values({ id: tenantId, name: 'Center', slug: `center-${tenantId}`, createdAt: now })
  await db.insert(schema.users).values({
    id: userId, tenantId, email, passwordHash: await hashPassword(password), name: 'Center',
    globalGroup: 'TEAM_MEMBER', theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', createdAt: now,
  })
  const response = await app.fetch(new Request('http://test.local/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
  }))
  session = (response.headers.get('set-cookie') ?? '').match(/session=([^;]+)/)?.[1] ?? ''
})

beforeEach(async () => {
  clearNotificationsFlagCache()
  await persistence.notifications.saveTenantSettings(context, { enabled: true, retentionDays: 90 })
  await db.delete(schema.notifications)
  await db.delete(schema.notificationCatalogSettings)
  await db.delete(schema.userNotificationPreferences)
  const now = new Date()
  const expiresAt = new Date(now.getTime() + 90 * 86_400_000).toISOString()
  await db.insert(schema.notifications).values([
    {
      id: 'n1', tenantId, userId, eventId: 'e1', eventKey: 'mention.created', projectId: null, itemId: null,
      title: 'Título <b>um</b>', body: 'Corpo <script>alert(1)</script>', payloadJson: '{"kind":"test"}',
      reasonCode: 'mention.created', linkUrl: null, dedupeKey: 'd1', readAt: null, expiresAt, createdAt: now.toISOString(),
    },
    {
      id: 'n2', tenantId, userId, eventId: 'e2', eventKey: 'card.followed.activity', projectId: 'project-sem-acesso', itemId: 'i2',
      title: 'Oculto', body: 'Oculto', payloadJson: '{}', reasonCode: 'card.followed.activity', linkUrl: null,
      dedupeKey: 'd2', readAt: null, expiresAt, createdAt: now.toISOString(),
    },
  ])
})

function req(path: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET', body?: unknown) {
  return app.fetch(new Request(`http://test.local/api/notifications${path}`, {
    method,
    headers: { cookie: `session=${session}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }))
}

describe('central de notificações', () => {
  test('lista apenas notificações acessíveis e sanitiza texto', async () => {
    const response = await req('')
    expect(response.status).toBe(200)
    const body = await response.json() as { data: Array<{ id: string; title: string; body: string; payload: { kind: string } }>; unreadCount: number }
    expect(body.data.map(item => item.id)).toEqual(['n1'])
    expect(body.data[0]?.title).toBe('Título um')
    expect(body.data[0]?.body).toBe('Corpo alert(1)')
    expect(body.data[0]?.payload).toMatchObject({ kind: 'test' })
    expect(body.unreadCount).toBe(1)
  })

  test('contador, detalhe e marcação de leitura', async () => {
    expect(await (await req('/unread-count')).json()).toMatchObject({ count: 1 })
    const detail = await req('/n1')
    expect(detail.status).toBe(200)
    expect(await (await req('/n1/read', 'POST')).json()).toMatchObject({ ok: true })
    expect(await (await req('/unread-count')).json()).toMatchObject({ count: 0 })
    expect((await req('/n2')).status).toBe(404)
  })

  test('marcar todas como lidas', async () => {
    const response = await req('/read-all', 'POST')
    expect(response.status).toBe(200)
    expect(await (await req('/unread-count')).json()).toMatchObject({ count: 0 })
  })

  test('preferências sem escolha refletem os novos defaults', async () => {
    const response = await req('/preferences')
    expect(response.status).toBe(200)
    const body = await response.json() as { groups: Array<{ items: Array<{ key: string; enabled: boolean; emailEnabled: boolean; emailTiming: string }> }> }
    const items = body.groups.flatMap(group => group.items)
    expect(items.find(item => item.key === 'card.due_soon')).toMatchObject({ enabled: true, emailEnabled: false, emailTiming: 'IMMEDIATE' })
    expect(items.find(item => item.key === 'sprint.started')).toMatchObject({ enabled: false, emailEnabled: false })
    expect(items.find(item => item.key === 'project.member_added')).toMatchObject({ enabled: true, emailEnabled: false })
    expect(items.find(item => item.key === 'mention.created')).toMatchObject({ enabled: true, emailEnabled: true })
  })

  test('preferências retornam grupos e salvam por item', async () => {
    const before = await (await req('/preferences')).json() as { groups: Array<{ items: Array<{ key: string; enabled: boolean; emailTiming: string }> }>; timezone: string }
    expect(before.groups.length).toBeGreaterThan(0)
    expect(before.timezone).toBeTruthy()
    const response = await req('/preferences', 'PUT', {
      items: [{ eventKey: 'mention.created', enabled: false, emailEnabled: false, emailTiming: 'DIGEST' }],
    })
    expect(response.status).toBe(200)
    const after = await (await req('/preferences')).json() as { groups: Array<{ items: Array<{ key: string; enabled: boolean; emailEnabled: boolean; emailTiming: string }> }> }
    const mention = after.groups.flatMap(group => group.items).find(item => item.key === 'mention.created')
    expect(mention).toMatchObject({ enabled: false, emailEnabled: false, emailTiming: 'DIGEST' })
  })

  test('item obrigatório não pode ser desligado nas preferências', async () => {
    await db.insert(schema.notificationCatalogSettings).values({ tenantId, eventKey: 'mention.created', mandatory: true })
    await req('/preferences', 'PUT', { items: [{ eventKey: 'mention.created', enabled: false, emailEnabled: false, emailTiming: 'IMMEDIATE' }] })
    const body = await (await req('/preferences')).json() as { groups: Array<{ items: Array<{ key: string; enabled: boolean; mandatory: boolean }> }> }
    const mention = body.groups.flatMap(group => group.items).find(item => item.key === 'mention.created')
    expect(mention).toMatchObject({ enabled: true, mandatory: true })
  })

  test('restaurar padrões e rejeitar fuso inválido', async () => {
    await req('/preferences', 'PUT', { items: [{ eventKey: 'mention.created', enabled: false, emailEnabled: false, emailTiming: 'DIGEST' }] })
    const reset = await req('/preferences', 'DELETE')
    expect(reset.status).toBe(200)
    const body = await (await req('/preferences')).json() as { groups: Array<{ items: Array<{ key: string; enabled: boolean }> }> }
    const mention = body.groups.flatMap(group => group.items).find(item => item.key === 'mention.created')
    expect(mention?.enabled).toBe(true)
    expect((await req('/preferences', 'PUT', { timezone: 'Mars/Base' })).status).toBe(400)
  })

  test('flag desabilitado oculta as rotas', async () => {
    await persistence.notifications.saveTenantSettings(context, { enabled: false })
    clearNotificationsFlagCache()
    expect((await req('/unread-count')).status).toBe(404)
    expect((await req('/n1')).status).toBe(404)
  })
})
