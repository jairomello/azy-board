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
const { getSharedToolDefinitions, validateToolArguments } = await import('@azy-board/tool-registry')
const { isNotificationTool } = await import('@azy-board/mcp-protocol')

await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })

const tenantId = generateId()
const userId = generateId()
const otherId = generateId()
const password = 'SenhaForte!123'
const context = { tenantId, actorUserId: null, actorKind: 'SYSTEM' as const }
let session = ''

async function login(email: string) {
  const response = await app.fetch(new Request('http://test.local/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
  }))
  return (response.headers.get('set-cookie') ?? '').match(/session=([^;]+)/)?.[1] ?? ''
}

beforeAll(async () => {
  const now = new Date().toISOString()
  await db.insert(schema.tenants).values({ id: tenantId, name: 'Assistente', slug: `assist-${tenantId}`, createdAt: now })
  const hash = await hashPassword(password)
  for (const [id, group, name] of [[userId, 'TEAM_MEMBER', 'Pessoa'], [otherId, 'TEAM_MEMBER', 'Outra']] as const) {
    await db.insert(schema.users).values({
      id, tenantId, email: `user-${id}@test.local`, passwordHash: hash, name,
      globalGroup: group, theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', createdAt: now,
    })
  }
  session = await login(`user-${userId}@test.local`)
})

beforeEach(async () => {
  clearNotificationsFlagCache()
  await db.delete(schema.userNotificationPreferences)
  await persistence.notifications.saveTenantSettings(context, { enabled: true })
})

function api(path: string, method: 'GET' | 'POST' = 'GET', body?: unknown, cookie = session) {
  return app.fetch(new Request(`http://test.local/api/notifications${path}`, {
    method,
    headers: { cookie: `session=${cookie}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }))
}

const change = {
  items: [{ eventKey: 'card.followed.activity', enabled: true, emailEnabled: true, emailTiming: 'DIGEST' as const }],
}

describe('assistente e MCP — preferências de notificação', () => {
  test('prévia devolve diff e token sem alterar; aplicação com token altera uma vez', async () => {
    const before = await (await api('/preferences')).json() as { groups: Array<{ items: Array<{ key: string; emailTiming: string }> }> }
    expect(before.groups.flatMap(group => group.items).find(item => item.key === 'card.followed.activity')?.emailTiming).toBe('DIGEST')

    const preview = await api('/preferences/preview', 'POST', change)
    expect(preview.status).toBe(200)
    const body = await preview.json() as { token: string; hash: string; diffs: Array<{ eventKey: string; after: { emailTiming: string } }> }
    expect(body.token).toBeTruthy()
    expect(body.diffs[0]).toMatchObject({ eventKey: 'card.followed.activity', after: { emailTiming: 'DIGEST' } })

    // Prévia não muta.
    const untouched = await (await api('/preferences')).json() as { groups: Array<{ items: Array<{ key: string; emailTiming: string }> }> }
    expect(untouched.groups.flatMap(group => group.items).find(item => item.key === 'card.followed.activity')?.emailTiming).toBe('DIGEST')

    const apply = await api('/preferences/apply', 'POST', { token: body.token, ...change })
    expect(apply.status).toBe(200)

    const replay = await api('/preferences/apply', 'POST', { token: body.token, ...change })
    expect(replay.status).toBe(409)
    expect((await replay.json() as { error: { code: string } }).error.code).toBe('CONFIRMATION_REPLAYED')
  })

  test('aplicação recusa token de outro usuário e item obrigatório', async () => {
    const otherSession = await login(`user-${otherId}@test.local`)
    const preview = await api('/preferences/preview', 'POST', change)
    const { token } = await preview.json() as { token: string }
    const forged = await api('/preferences/apply', 'POST', { token, ...change }, otherSession)
    expect(forged.status).toBe(403)

    await db.insert(schema.notificationCatalogSettings).values({ tenantId, eventKey: 'sprint.finished', mandatory: true })
    const mandatory = await api('/preferences/preview', 'POST', {
      items: [{ eventKey: 'sprint.finished', enabled: false, emailEnabled: false, emailTiming: 'IMMEDIATE' }],
    })
    expect(mandatory.status).toBe(400)
    expect((await mandatory.json() as { error: { code: string } }).error.code).toBe('MANDATORY_CANNOT_DISABLE')
  })

  test('token expirado é recusado', async () => {
    process.env.NOTIFICATION_CONFIRMATION_TTL_MS = '1'
    try {
      const preview = await api('/preferences/preview', 'POST', change)
      const { token } = await preview.json() as { token: string }
      await Bun.sleep(10)
      const apply = await api('/preferences/apply', 'POST', { token, ...change })
      expect(apply.status).toBe(409)
      expect((await apply.json() as { error: { code: string } }).error.code).toBe('CONFIRMATION_EXPIRED')
    } finally {
      delete process.env.NOTIFICATION_CONFIRMATION_TTL_MS
    }
  })

  test('tools declaram schema estrito e não aceitam userId', () => {
    const tools = getSharedToolDefinitions()
    const names = tools.map(tool => tool.name)
    expect(names).toContain('list_my_notifications')
    expect(names).toContain('update_my_notification_preferences')
    const update = tools.find(tool => tool.name === 'update_my_notification_preferences')!
    expect(update.inputSchema.required).toContain('token')
    expect(update.inputSchema.additionalProperties).toBe(false)
    expect(() => validateToolArguments('list_my_notifications', { userId: otherId })).toThrow()
    expect(isNotificationTool('list_my_notifications')).toBe(true)
    expect(isNotificationTool('list_projects')).toBe(false)
  })

  test('flag desligado esconde as rotas do assistente', async () => {
    await persistence.notifications.saveTenantSettings(context, { enabled: false })
    clearNotificationsFlagCache()
    expect((await api('/preferences/preview', 'POST', change)).status).toBe(404)
  })
})
