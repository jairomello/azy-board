import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'bun:test'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'

process.env.DATABASE_URL = ':memory:'
process.env.LOGIN_PROGRESSIVE_DELAY_MS = '0'

const { app } = await import('./index')
const { db } = await import('./db/index')
const { tenants, users } = await import('./db/schema')
const { hashPassword } = await import('./services/auth')
const { generateId } = await import('./utils/id')
const { clearNotificationsFlagCache } = await import('./services/notificationFlag')

await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })

async function seedUser(globalGroup: 'ADMIN' | 'TEAM_MEMBER' = 'ADMIN') {
  const tenantId = generateId()
  await db.insert(tenants).values({ id: tenantId, name: `Tenant ${tenantId}`, slug: `t-${tenantId}`, createdAt: new Date().toISOString() })
  const userId = generateId()
  const email = `features-${userId}@test.local`
  const password = 'SenhaForte!123'
  await db.insert(users).values({
    id: userId, tenantId, email, passwordHash: await hashPassword(password), name: 'Features',
    theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', globalGroup, createdAt: new Date().toISOString(),
  })
  return { tenantId, email, password }
}

async function login(email: string, password: string) {
  const response = await app.fetch(new Request('http://test.local/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
  }))
  const cookie = response.headers.get('set-cookie') ?? ''
  return cookie.match(/session=([^;]+)/)?.[1] ?? ''
}

function featuresRequest(session: string, method: 'GET' | 'PATCH' = 'GET', body?: unknown) {
  return app.fetch(new Request('http://test.local/api/tenant/features/notifications', {
    method,
    headers: { cookie: `session=${session}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }))
}

describe('feature flag de notificações', () => {
  test('ADMIN consulta e alterna o módulo', async () => {
    clearNotificationsFlagCache()
    const { email, password } = await seedUser('ADMIN')
    const session = await login(email, password)
    expect(session).toBeTruthy()

    const initial = await app.fetch(new Request('http://test.local/api/tenant/features', { headers: { cookie: `session=${session}` } }))
    expect(await initial.json()).toMatchObject({ notifications: { enabled: false } })

    const enabled = await featuresRequest(session, 'PATCH', { enabled: true })
    expect(enabled.status).toBe(200)
    expect(await enabled.json()).toMatchObject({ notifications: { enabled: true } })

    const after = await app.fetch(new Request('http://test.local/api/tenant/features', { headers: { cookie: `session=${session}` } }))
    expect(await after.json()).toMatchObject({ notifications: { enabled: true } })
  })

  test('MEMBER não altera o módulo', async () => {
    const { email, password } = await seedUser('TEAM_MEMBER')
    const session = await login(email, password)
    const response = await featuresRequest(session, 'PATCH', { enabled: true })
    expect(response.status).toBe(403)
  })

  test('payload inválido é rejeitado', async () => {
    const { email, password } = await seedUser('ADMIN')
    const session = await login(email, password)
    const response = await featuresRequest(session, 'PATCH', { enabled: 'yes' })
    expect(response.status).toBe(400)
  })
})
