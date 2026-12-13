import { fileURLToPath } from 'node:url'
import { beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'

process.env.DATABASE_URL = ':memory:'
process.env.LOGIN_PROGRESSIVE_DELAY_MS = '0'
process.env.ASSISTANT_ENCRYPTION_KEY = 'a'.repeat(64)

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
const email = `admin-mail-${userId}@test.local`
const password = 'SenhaForte!123'
const context = { tenantId, actorUserId: null, actorKind: 'SYSTEM' as const }
let session = ''

beforeAll(async () => {
  const now = new Date().toISOString()
  await db.insert(schema.tenants).values({ id: tenantId, name: 'E-mail', slug: `mail-${tenantId}`, createdAt: now })
  await db.insert(schema.users).values({
    id: userId, tenantId, email, passwordHash: await hashPassword(password), name: 'Admin Mail',
    globalGroup: 'ADMIN', theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', createdAt: now,
  })
  const response = await app.fetch(new Request('http://test.local/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
  }))
  session = (response.headers.get('set-cookie') ?? '').match(/session=([^;]+)/)?.[1] ?? ''
})

beforeEach(async () => {
  clearNotificationsFlagCache()
  await persistence.notifications.saveTenantSettings(context, { enabled: true })
  await db.delete(schema.tenantEmailSettings)
})

function req(path: string, method: 'GET' | 'PUT' | 'POST' = 'GET', body?: unknown) {
  return app.fetch(new Request(`http://test.local/api/tenant/notifications${path}`, {
    method,
    headers: { cookie: `session=${session}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }))
}

const graphConfig = {
  provider: 'MICROSOFT_GRAPH', fromAddress: 'no-reply@test.local', fromName: 'Azy',
  graphTenantId: 'tenant-graph', graphClientId: 'client', graphSender: 'sender@test.local', secret: 'graph-secret',
}

const originalFetch = globalThis.fetch

function stubGraph() {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes('/oauth2/v2.0/token')) return new Response(JSON.stringify({ access_token: 'token', expires_in: 3600 }), { status: 200 })
    if (url.includes('/sendMail')) return new Response(null, { status: 202 })
    return new Response(null, { status: 404 })
  }) as typeof fetch
}

describe('configuração de e-mail', () => {
  test('salva, mascara segredo, testa, ativa e envia teste', async () => {
    const saved = await req('/email', 'PUT', graphConfig)
    expect(saved.status).toBe(200)
    const savedBody = await saved.json() as Record<string, unknown>
    expect(savedBody).toMatchObject({ provider: 'MICROSOFT_GRAPH', hasSecret: true, validationStatus: 'UNVALIDATED', enabled: false })
    expect(JSON.stringify(savedBody)).not.toContain('graph-secret')

    stubGraph()
    const tested = await req('/email/test', 'POST')
    expect(tested.status).toBe(200)
    expect(await tested.json()).toMatchObject({ validationStatus: 'VALID' })

    const activated = await req('/email/activate', 'POST')
    expect(activated.status).toBe(200)
    expect(await activated.json()).toMatchObject({ enabled: true })

    const testSend = await req('/email/test-send', 'POST', { to: 'dest@test.local' })
    expect(testSend.status).toBe(200)
    globalThis.fetch = originalFetch
  })

  test('SMTP sem porta é rejeitado', async () => {
    const response = await req('/email', 'PUT', {
      provider: 'SMTP', fromAddress: 'no-reply@test.local', smtpHost: 'smtp.test', secret: 's',
    })
    expect(response.status).toBe(400)
  })

  test('não ativa sem teste válido', async () => {
    await req('/email', 'PUT', graphConfig)
    const response = await req('/email/activate', 'POST')
    expect(response.status).toBe(422)
  })
})
