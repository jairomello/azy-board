import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, setSystemTime, test } from 'bun:test'
import { eq } from 'drizzle-orm'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'

process.env.DATABASE_URL = ':memory:'
process.env.LOGIN_PROGRESSIVE_DELAY_MS = '0'
process.env.JWT_SECRET = 'user-lifecycle-test-secret'

const { app } = await import('./index')
const { db } = await import('./db/index')
const { tenants, users } = await import('./db/schema')
const { hashPassword } = await import('./services/auth')
const { generateId } = await import('./utils/id')
const { persistence } = await import('./persistence/runtime')

await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })

const REAL_NOW = Date.now()
afterEach(() => {
  setSystemTime(REAL_NOW)
  delete process.env.AZYBOARD_AUTH_PROVIDER
  delete process.env.AZYBOARD_AUTH_REDIRECT_URL
  delete process.env.AZYBOARD_MICROSOFT_CLIENT_ID
  delete process.env.AZYBOARD_MICROSOFT_CLIENT_SECRET
  delete process.env.AZYBOARD_MICROSOFT_TENANT_ID
})

function systemContext(tenantId: string) {
  return { tenantId, actorUserId: null, actorKind: 'SYSTEM' as const }
}

async function seedUser(options: { active?: boolean; password?: string } = {}) {
  const tenant = await persistence.tenants.createTenant({ name: 'Lifecycle', slug: `life-${generateId()}` })
  const password = options.password ?? 'SenhaForte!123'
  const email = `life-${generateId()}@test.local`
  const system = systemContext(tenant.id)
  const user = await persistence.identity.createUser(system, {
    email, name: 'Pessoa Ciclo', passwordHash: await hashPassword(password), globalGroup: 'ADMIN',
  })
  if (options.active === false) {
    await persistence.identity.updateUserStatus({ tenantId: tenant.id, actorUserId: user.id, actorKind: 'USER' }, user.id, false, new Date().toISOString())
  }
  return { tenant, user, email, password }
}

function login(email: string, password: string) {
  return app.fetch(new Request('http://test.local/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  }))
}

function cookieFrom(response: Response): string {
  return (response.headers.get('set-cookie') ?? '').match(/session=([^;]+)/)?.[1] ?? ''
}

async function storedUser(id: string) {
  return db.query.users.findFirst({ where: eq(users.id, id) })
}

describe('ciclo de vida de usuário no acesso', () => {
  test('login local bloqueia inativo, grava último login e sessão antiga não revive ao reativar', async () => {
    setSystemTime(new Date('2026-12-16T10:00:00.000Z'))
    const { tenant, user, email, password } = await seedUser()

    const first = await login(email, password)
    expect(first.status).toBe(200)
    const firstSession = cookieFrom(first)
    expect(firstSession).toBeTruthy()
    expect((await storedUser(user.id))?.lastLoginAt).toBe('2026-12-16T10:00:00.000Z')

    // Navegação/renovação não altera o último login.
    setSystemTime(new Date('2026-12-16T10:30:00.000Z'))
    const me = await app.fetch(new Request('http://test.local/api/auth/me', { headers: { cookie: `session=${firstSession}` } }))
    expect(me.status).toBe(200)
    expect((await storedUser(user.id))?.lastLoginAt).toBe('2026-12-16T10:00:00.000Z')

    const disabledAt = new Date().toISOString()
    await persistence.identity.updateUserStatus({ tenantId: tenant.id, actorUserId: user.id, actorKind: 'USER' }, user.id, false, disabledAt)

    const blockedLogin = await login(email, password)
    expect(blockedLogin.status).toBe(403)
    expect(await blockedLogin.json()).toMatchObject({ error: { code: 'ACCOUNT_DISABLED' } })
    expect(blockedLogin.headers.get('set-cookie')).toBeNull()
    expect((await storedUser(user.id))?.lastLoginAt).toBe('2026-12-16T10:00:00.000Z')
    expect((await login(email, 'SenhaErrada!999')).status).toBe(401)

    const blockedSession = await app.fetch(new Request('http://test.local/api/auth/me', { headers: { cookie: `session=${firstSession}` } }))
    expect(blockedSession.status).toBe(401)

    setSystemTime(new Date('2026-12-16T11:05:00.000Z'))
    await persistence.identity.updateUserStatus({ tenantId: tenant.id, actorUserId: user.id, actorKind: 'USER' }, user.id, true, new Date().toISOString())
    const oldSessionAfterReactivate = await app.fetch(new Request('http://test.local/api/auth/me', { headers: { cookie: `session=${firstSession}` } }))
    expect(oldSessionAfterReactivate.status).toBe(401)

    setSystemTime(new Date('2026-12-16T11:06:00.000Z'))
    const newLogin = await login(email, password)
    expect(newLogin.status).toBe(200)
    expect((await storedUser(user.id))?.lastLoginAt).toBe('2026-12-16T11:06:00.000Z')
    const newSession = cookieFrom(newLogin)
    const authorized = await app.fetch(new Request('http://test.local/api/auth/me', { headers: { cookie: `session=${newSession}` } }))
    expect(authorized.status).toBe(200)
  })

  test('API Key de usuário inativo é rejeitada e volta a funcionar ao reativar', async () => {
    const { tenant, user, email, password } = await seedUser()
    const logged = await login(email, password)
    const session = cookieFrom(logged)
    expect(logged.status).toBe(200)

    const created = await app.fetch(new Request('http://test.local/api/api-keys', {
      method: 'POST',
      headers: { cookie: `session=${session}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Chave ciclo', permissionScope: ['read'] }),
    }))
    expect(created.status).toBe(201)
    const key = (await created.json() as { key: string }).key
    const apiKeyRequest = () => app.fetch(new Request('http://test.local/api/projects', { headers: { Authorization: `Bearer ${key}` } }))
    expect((await apiKeyRequest()).status).toBe(200)

    await persistence.identity.updateUserStatus({ tenantId: tenant.id, actorUserId: user.id, actorKind: 'USER' }, user.id, false, new Date().toISOString())
    expect((await apiKeyRequest()).status).toBe(401)
    await persistence.identity.updateUserStatus({ tenantId: tenant.id, actorUserId: user.id, actorKind: 'USER' }, user.id, true, new Date().toISOString())
    expect((await apiKeyRequest()).status).toBe(200)
  })

  test('login integrado rejeita conta inativa e grava último login da ativa', async () => {
    const tenant = await persistence.tenants.createTenant({ name: 'OAuth Life', slug: `oauth-life-${generateId()}` })
    const email = `oauth-life-${generateId()}@test.local`
    const created = await persistence.identity.createUser(systemContext(tenant.id), {
      email, name: 'Pessoa OAuth', passwordHash: await hashPassword('SenhaForte!123'), globalGroup: 'TEAM_MEMBER',
    })
    await persistence.identity.updateUserStatus({ tenantId: tenant.id, actorUserId: created.id, actorKind: 'USER' }, created.id, false, new Date().toISOString())

    const { publicKey, privateKey } = await crypto.subtle.generateKey(
      { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
      true, ['sign', 'verify'],
    )
    const jwk = await crypto.subtle.exportKey('jwk', publicKey)
    const kid = 'kid-life'
    const b64 = (value: string) => Buffer.from(value).toString('base64url')
    const header = b64(JSON.stringify({ alg: 'RS256', kid }))
    const nowSeconds = Math.floor(Date.now() / 1000)
    const payload = b64(JSON.stringify({
      iss: 'https://login.microsoftonline.com/tenant-x/v2.0', aud: 'client-id', sub: 'sub-life',
      email, exp: nowSeconds + 600,
    }))
    const signature = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(`${header}.${payload}`)))
    const idToken = `${header}.${payload}.${Buffer.from(signature).toString('base64url')}`

    const originalFetch = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/oauth2/v2.0/token')) return new Response(JSON.stringify({ id_token: idToken }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      if (url.includes('/discovery/v2.0/keys')) return new Response(JSON.stringify({ keys: [{ kid, kty: 'RSA', use: 'sig', n: jwk.n, e: jwk.e }] }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      throw new Error(`fetch inesperado: ${url}`)
    }) as typeof fetch

    try {
      process.env.AZYBOARD_AUTH_PROVIDER = 'MICROSOFT'
      process.env.AZYBOARD_AUTH_REDIRECT_URL = 'http://localhost/cb'
      process.env.AZYBOARD_MICROSOFT_CLIENT_ID = 'client-id'
      process.env.AZYBOARD_MICROSOFT_CLIENT_SECRET = 'client-secret'
      process.env.AZYBOARD_MICROSOFT_TENANT_ID = 'tenant-x'

      const start = await app.fetch(new Request('http://test.local/api/auth/oauth/microsoft/start?redirect=/projects'))
      expect(start.status).toBe(302)
      const state = new URL(start.headers.get('location')!).searchParams.get('state')!
      const oauthCookie = (start.headers.get('set-cookie') ?? '').match(/oauth_flow=([^;]+)/)?.[1] ?? ''
      expect(oauthCookie).toBeTruthy()

      const callback = () => app.fetch(new Request(`http://test.local/api/auth/oauth/microsoft/callback?code=code-life&state=${encodeURIComponent(state)}`, {
        headers: { cookie: `oauth_flow=${oauthCookie}` },
      }))

      const blocked = await callback()
      expect(blocked.status).toBe(403)
      expect(await blocked.json()).toMatchObject({ error: { code: 'ACCOUNT_DISABLED' } })
      expect(cookieFrom(blocked)).toBe('')
      let stored = await storedUser(created.id)
      expect(stored?.lastLoginAt).toBeNull()
      expect(stored?.externalIdp).toBeNull()

      await persistence.identity.updateUserStatus({ tenantId: tenant.id, actorUserId: created.id, actorKind: 'USER' }, created.id, true, new Date().toISOString())
      const accepted = await callback()
      expect(accepted.status).toBe(302)
      expect(cookieFrom(accepted)).toBeTruthy()
      stored = await storedUser(created.id)
      expect(stored?.lastLoginAt).toBeTruthy()
      expect(stored?.externalIdp).toBe('MICROSOFT')
    } finally {
      globalThis.fetch = originalFetch
    }
  })
})
