import { fileURLToPath } from 'node:url'
import { beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { eq } from 'drizzle-orm'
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
const { createInvitationForUser, generateInvitationToken, hashInvitationToken, runInvitationEmailRound, buildInvitationEmail, markInvitationAcceptedByEmail } = await import('./services/notifications/invitations')
const { FakeEmailProvider, EmailProviderError } = await import('./services/notifications/emailProvider')
const { clearInvitationAttempts } = await import('./routes/invitations')

await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })

const tenantId = generateId()
const adminId = generateId()
const adminEmail = `invite-admin-${adminId}@test.local`
const password = 'SenhaForte!123'
const context = { tenantId, actorUserId: null, actorKind: 'SYSTEM' as const }
let session = ''

async function login(email: string, candidate: string) {
  return app.fetch(new Request('http://test.local/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: candidate }),
  }))
}

beforeAll(async () => {
  const now = new Date().toISOString()
  await db.insert(schema.tenants).values({ id: tenantId, name: 'Convites', slug: `convites-${tenantId}`, createdAt: now })
  await db.insert(schema.users).values({
    id: adminId, tenantId, email: adminEmail, passwordHash: await hashPassword(password), name: 'Admin Convites',
    globalGroup: 'ADMIN', theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', createdAt: now,
  })
  const response = await login(adminEmail, password)
  session = (response.headers.get('set-cookie') ?? '').match(/session=([^;]+)/)?.[1] ?? ''
})

beforeEach(async () => {
  clearNotificationsFlagCache()
  await persistence.notifications.saveTenantSettings(context, { enabled: true })
  await db.delete(schema.userInvitations)
  await db.delete(schema.loginAttempts)
})

function api(path: string, method: 'GET' | 'POST' | 'DELETE' = 'GET', body?: unknown) {
  return app.fetch(new Request(`http://test.local/api${path}`, {
    method,
    headers: { cookie: `session=${session}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }))
}

let emailCounter = 0
function uniqueEmail() {
  emailCounter += 1
  return `convidado-${emailCounter}-${generateId()}@test.local`
}

describe('convites de usuário', () => {
  test('POST /users com sendInvite cria usuário sem senha utilizável e convite pendente', async () => {
    const email = uniqueEmail()
    const response = await api('/users', 'POST', { name: 'Convidado', email, globalGroup: 'TEAM_MEMBER', sendInvite: true })
    expect(response.status).toBe(201)
    const body = await response.json() as { id: string; email: string; invitation: { status: string; expiresAt: string } | null }
    expect(body.email).toBe(email)
    expect(body.invitation?.status).toBe('PENDING')
    expect(new Date(body.invitation!.expiresAt).getTime()).toBeGreaterThan(Date.now())

    // A senha gerada é aleatória e inutilizável: nenhum login por senha funciona.
    for (const candidate of ['SenhaErrada!111', 'OutraErrada!222', 'MaisUmaErrada!333']) {
      expect((await login(email, candidate)).status).toBe(401)
    }
  })

  test('POST /users sem convite continua exigindo senha', async () => {
    const response = await api('/users', 'POST', { name: 'Sem senha', email: uniqueEmail() })
    expect(response.status).toBe(400)
  })

  test('flag desligado recusa convite e esconde as rotas públicas', async () => {
    const email = uniqueEmail()
    clearNotificationsFlagCache()
    await persistence.notifications.saveTenantSettings(context, { enabled: false })
    const create = await api('/users', 'POST', { name: 'Bloqueado', email, sendInvite: true })
    expect(create.status).toBe(400)
    expect((await create.json() as { error: { code: string } }).error.code).toBe('NOTIFICATIONS_DISABLED')

    const view = await app.fetch(new Request('http://test.local/api/invitations/qualquer-token'))
    expect(view.status).toBe(404)
    expect(view.headers.get('referrer-policy')).toBe('no-referrer')
  })

  test('desligar o módulo invalida convites pendentes nas rotas públicas', async () => {
    const email = uniqueEmail()
    const created = await api('/users', 'POST', { name: 'Depois', email, sendInvite: true })
    const userId = (await created.json() as { id: string }).id
    const pending = await pendingInvitationFor(userId)
    const token = generateInvitationToken()
    await persistence.userInvitations.updateToken({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, pending!.id, hashInvitationToken(token), new Date().toISOString())

    await persistence.notifications.saveTenantSettings(context, { enabled: false })
    expect((await app.fetch(new Request(`http://test.local/api/invitations/${token}`))).status).toBe(404)
    const accept = await app.fetch(new Request(`http://test.local/api/invitations/${token}/accept`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'SenhaForte!123', confirmPassword: 'SenhaForte!123' }),
    }))
    expect(accept.status).toBe(404)
    expect((await pendingInvitationFor(userId))?.status).not.toBe('ACCEPTED')
  })

  test('consulta, senha inválida, aceite local e uso único do token', async () => {
    const email = uniqueEmail()
    const created = await api('/users', 'POST', { name: 'Aceite', email, sendInvite: true })
    const userId = (await created.json() as { id: string }).id
    // O token bruto só existe no e-mail; o teste o gera pelo serviço, com o mesmo hash do banco.
    const token = generateInvitationToken()
    await persistence.userInvitations.updateToken(
      { tenantId, actorUserId: userId, actorKind: 'USER', globalGroup: null },
      (await persistence.userInvitations.findPendingForUser({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, userId))!.id,
      hashInvitationToken(token),
      new Date().toISOString(),
    )

    const view = await app.fetch(new Request(`http://test.local/api/invitations/${token}`))
    expect(view.status).toBe(200)
    const viewBody = await view.json() as { email: string; provider: string }
    expect(viewBody.email).toBe(email)
    expect(viewBody.provider).toBe('LOCAL')

    const weak = await app.fetch(new Request(`http://test.local/api/invitations/${token}/accept`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'fraca', confirmPassword: 'fraca' }),
    }))
    expect(weak.status).toBe(400)
    const weakBody = await weak.json() as { error: { code: string; details: { issues: string[] } } }
    expect(weakBody.error.code).toBe('INVITATION_PASSWORD_INVALID')
    expect(weakBody.error.details.issues.length).toBeGreaterThan(0)

    const strong = 'OutraSenha!456'
    const accept = await app.fetch(new Request(`http://test.local/api/invitations/${token}/accept`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: strong, confirmPassword: strong }),
    }))
    expect(accept.status).toBe(200)
    expect(accept.headers.get('set-cookie')).toContain('session=')
    expect(accept.headers.get('referrer-policy')).toBe('no-referrer')
    // P2 — o aceite devolve as preferências do servidor como o login (padrões para conta nova).
    const accepted = await accept.json() as { user: Record<string, unknown> }
    expect(accepted.user).toMatchObject({ cardOpenMode: 'modal', keyboardShortcuts: { enabled: true, keys: {} } })

    expect((await login(email, strong)).status).toBe(200)

    const reused = await app.fetch(new Request(`http://test.local/api/invitations/${token}/accept`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: strong, confirmPassword: strong }),
    }))
    expect(reused.status).toBe(404)
  })

  test('reenvio invalida o token anterior e revogação encerra o convite', async () => {
    const email = uniqueEmail()
    const created = await api('/users', 'POST', { name: 'Reenvio', email, sendInvite: true })
    const userId = (await created.json() as { id: string }).id
    const pending = await persistence.userInvitations.findPendingForUser({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, userId)

    const oldToken = generateInvitationToken()
    await persistence.userInvitations.updateToken({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, pending!.id, hashInvitationToken(oldToken), new Date().toISOString())

    const resend = await api(`/users/${userId}/invitation/resend`, 'POST', {})
    expect(resend.status).toBe(200)
    const resendBody = await resend.json() as { invitation: { status: string } }
    expect(resendBody.invitation.status).toBe('PENDING')

    const oldView = await app.fetch(new Request(`http://test.local/api/invitations/${oldToken}`))
    expect(oldView.status).toBe(404)

    const revoke = await api(`/users/${userId}/invitation`, 'DELETE')
    expect(revoke.status).toBe(200)
    expect(await persistence.userInvitations.findPendingForUser({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, userId)).toBeNull()

    const secondRevoke = await api(`/users/${userId}/invitation`, 'DELETE')
    expect(secondRevoke.status).toBe(404)
  })

  test('lista de usuários expõe o status do convite quando o módulo está ligado', async () => {
    const email = uniqueEmail()
    await api('/users', 'POST', { name: 'Lista Convite', email, sendInvite: true })
    const response = await api('/users?q=Lista%20Convite')
    expect(response.status).toBe(200)
    const body = await response.json() as { data: Array<{ email: string; invitation?: { status: string } | null }> }
    expect(body.data[0]?.email).toBe(email)
    expect(body.data[0]?.invitation?.status).toBe('PENDING')
  })

  test('serviço cria convite com token hasheado e nunca expõe o token bruto', async () => {
    const email = uniqueEmail()
    const user = await persistence.identity.createUser({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, {
      email, name: 'Serviço', passwordHash: await hashPassword('SenhaForte!123'), globalGroup: 'TEAM_MEMBER',
    })
    const { invitation, token } = await createInvitationForUser({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, user, null)
    expect(invitation.tokenHash).toBe(hashInvitationToken(token))
    expect(invitation.tokenHash).not.toBe(token)
  })

  test('usuário inativo não conclui aceite local e o convite permanece pendente', async () => {
    const email = uniqueEmail()
    const created = await api('/users', 'POST', { name: 'Inativo Convite', email, sendInvite: true })
    const userId = (await created.json() as { id: string }).id
    const pending = await pendingInvitationFor(userId)
    const token = generateInvitationToken()
    await persistence.userInvitations.updateToken(
      { tenantId, actorUserId: null, actorKind: 'SYSTEM' },
      pending!.id,
      hashInvitationToken(token),
      new Date().toISOString(),
    )
    await persistence.identity.updateUserStatus({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, userId, false, new Date().toISOString())

    const blocked = await app.fetch(new Request(`http://test.local/api/invitations/${token}/accept`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'OutraSenha!456', confirmPassword: 'OutraSenha!456' }),
    }))
    expect(blocked.status).toBe(403)
    expect(await blocked.json()).toMatchObject({ error: { code: 'ACCOUNT_DISABLED' } })
    expect((await pendingInvitationFor(userId))?.status).not.toBe('ACCEPTED')

    await persistence.identity.updateUserStatus({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, userId, true, new Date().toISOString())
    const accepted = await app.fetch(new Request(`http://test.local/api/invitations/${token}/accept`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'OutraSenha!456', confirmPassword: 'OutraSenha!456' }),
    }))
    expect(accepted.status).toBe(200)
    expect(accepted.headers.get('set-cookie')).toContain('session=')
    const stored = await db.query.users.findFirst({ where: eq(schema.users.id, userId) })
    expect(stored?.lastLoginAt).toBeTruthy()
  })
})

async function pendingInvitationFor(userId: string) {
  return persistence.userInvitations.findPendingForUser({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, userId)
}

describe('fila de e-mail de convites', () => {
  test('envia convite, marca SENT e gera link absoluto com prazo', async () => {
    const email = uniqueEmail()
    const user = await persistence.identity.createUser({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, {
      email, name: 'Fila', passwordHash: await hashPassword('SenhaForte!123'), globalGroup: 'TEAM_MEMBER',
    })
    await createInvitationForUser({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, user, null)
    const provider = new FakeEmailProvider()
    const result = await runInvitationEmailRound({ provider })
    expect(result.sent).toBe(1)
    expect(result.failed).toBe(0)
    expect(provider.sent[0]?.to).toBe(email)
    expect(provider.sent[0]?.text).toContain('/accept-invite?token=')
    expect(provider.sent[0]?.html).toContain('Aceitar convite')
    expect((await pendingInvitationFor(user.id))?.status).toBe('SENT')
  })

  test('falha agenda retry e a rodada seguinte reenvia', async () => {
    const email = uniqueEmail()
    const user = await persistence.identity.createUser({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, {
      email, name: 'Retry', passwordHash: await hashPassword('SenhaForte!123'), globalGroup: 'TEAM_MEMBER',
    })
    await createInvitationForUser({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, user, null)
    const failing = new FakeEmailProvider()
    failing.failNext = new EmailProviderError('TRANSIENT', 'SMTP_TIMEOUT')
    const first = await runInvitationEmailRound({ provider: failing })
    expect(first.failed).toBe(1)
    const failed = await pendingInvitationFor(user.id)
    expect(failed?.status).toBe('FAILED')
    expect(failed?.lastError).toBe('SMTP_TIMEOUT')
    expect(failed?.emailNextAttemptAt).toBeTruthy()

    const later = new Date(Date.now() + 60 * 60_000)
    const working = new FakeEmailProvider()
    const second = await runInvitationEmailRound({ provider: working, now: later })
    expect(second.sent).toBe(1)
    expect((await pendingInvitationFor(user.id))?.status).toBe('SENT')
  })

  test('tenant com módulo desligado não recebe e-mail', async () => {
    const email = uniqueEmail()
    const user = await persistence.identity.createUser({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, {
      email, name: 'Desligado', passwordHash: await hashPassword('SenhaForte!123'), globalGroup: 'TEAM_MEMBER',
    })
    await createInvitationForUser({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, user, null)
    await persistence.notifications.saveTenantSettings(context, { enabled: false })
    const provider = new FakeEmailProvider()
    const result = await runInvitationEmailRound({ provider })
    expect(result.sent).toBe(0)
    expect(result.skipped).toBe(1)
    expect(provider.sent).toHaveLength(0)
  })

  test('template usa o idioma do usuário e escapa dados', () => {
    const base = {
      id: 'i1', tenantId, userId: 'u1', email: 'ana@test.local', tokenHash: 'h', status: 'SENT' as const,
      expiresAt: '2026-12-20T00:00:00.000Z', sentAt: null, acceptedAt: null, revokedAt: null, emailAttempts: 1,
      emailNextAttemptAt: null, emailLeaseOwner: null, emailLeaseExpiresAt: null, lastError: null,
      createdBy: null, createdAt: '2026-12-13T00:00:00.000Z', updatedAt: '2026-12-13T00:00:00.000Z',
    }
    expect(buildInvitationEmail({ ...base, userName: 'Ana', language: 'en' }, 'tok').subject).toContain('invited')
    expect(buildInvitationEmail({ ...base, userName: 'Ana', language: 'es' }, 'tok').subject).toContain('invitado')
    expect(buildInvitationEmail({ ...base, userName: 'Ana', language: 'pt-BR' }, 'tok').text).toContain('/accept-invite?token=tok')
  })
})

describe('aceite por OAuth', () => {
  test('marca o convite do e-mail correspondente e ignora e-mail divergente', async () => {
    const email = uniqueEmail()
    const user = await persistence.identity.createUser({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, {
      email, name: 'OAuth', passwordHash: await hashPassword('SenhaForte!123'), globalGroup: 'TEAM_MEMBER',
    })
    await createInvitationForUser({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, user, null)
    expect(await markInvitationAcceptedByEmail(tenantId, 'outra-pessoa@test.local')).toBe(false)
    expect(await markInvitationAcceptedByEmail(tenantId, email)).toBe(true)
    expect(await pendingInvitationFor(user.id)).toBeNull()
  })
})

describe('limite de tentativas no aceite', () => {
  test('bloqueia após o máximo e devolve Retry-After', async () => {
    process.env.INVITATION_MAX_ATTEMPTS = '2'
    clearInvitationAttempts()
    try {
      const email = uniqueEmail()
      const created = await api('/users', 'POST', { name: 'Limite', email, sendInvite: true })
      const userId = (await created.json() as { id: string }).id
      const pending = await pendingInvitationFor(userId)
      const token = generateInvitationToken()
      await persistence.userInvitations.updateToken({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, pending!.id, hashInvitationToken(token), new Date().toISOString())

      const attempt = (password: string) => app.fetch(new Request(`http://test.local/api/invitations/${token}/accept`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password, confirmPassword: password }),
      }))
      expect((await attempt('fraca1')).status).toBe(400)
      expect((await attempt('fraca2')).status).toBe(400)
      const blocked = await attempt('SenhaForte!123')
      expect(blocked.status).toBe(429)
      expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0)
    } finally {
      delete process.env.INVITATION_MAX_ATTEMPTS
      clearInvitationAttempts()
    }
  })
})
