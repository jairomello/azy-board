import { fileURLToPath } from 'node:url'

import { beforeAll, describe, expect, test } from 'bun:test'
import { eq } from 'drizzle-orm'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'

process.env.DATABASE_URL = ':memory:'
process.env.JWT_SECRET = 'presence-test-secret'

const { app } = await import('./index')
const { db } = await import('./db/index')
const schema = await import('./db/schema')
const { hashPassword, signJwt } = await import('./services/auth')
const { generateId } = await import('./utils/id')
const { persistence } = await import('./persistence/runtime')

await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })

function cookie(session: string): Record<string, string> {
  return { cookie: `session=${session}` }
}

function presenceRequest(projectId: string, session: string | null, method: 'GET' | 'POST', extras: { query?: string; body?: unknown } = {}) {
  return app.fetch(new Request(`http://test.local/api/projects/${projectId}/presence${extras.query ?? ''}`, {
    method,
    headers: {
      ...(session ? cookie(session) : {}),
      ...(extras.body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: extras.body === undefined ? undefined : JSON.stringify(extras.body),
  }))
}

describe('presença do projeto', () => {
  let tenantA: string
  let tenantB: string
  let projectA: string
  let projectB: string
  let adminA: string
  let adminASession: string
  let viewer: string
  let viewerSession: string
  let outsider: string
  let outsiderSession: string
  let adminB: string
  let adminBSession: string

  beforeAll(async () => {
    const now = new Date().toISOString()
    const tlA = await persistence.tenants.createTenant({ name: 'Presença A', slug: `pres-a-${generateId()}` })
    const tlB = await persistence.tenants.createTenant({ name: 'Presença B', slug: `pres-b-${generateId()}` })
    tenantA = tlA.id
    tenantB = tlB.id

    const a = await persistence.identity.createUser({ tenantId: tenantA, actorUserId: null, actorKind: 'SYSTEM' }, {
      email: `admin-a-${generateId()}@test.local`, passwordHash: await hashPassword('Senha123!'), name: 'Admin A', globalGroup: 'ADMIN',
    })
    const v = await persistence.identity.createUser({ tenantId: tenantA, actorUserId: null, actorKind: 'SYSTEM' }, {
      email: `viewer-${generateId()}@test.local`, passwordHash: await hashPassword('Senha123!'), name: 'Ana Viewer', globalGroup: 'TEAM_MEMBER',
    })
    const o = await persistence.identity.createUser({ tenantId: tenantA, actorUserId: null, actorKind: 'SYSTEM' }, {
      email: `outsider-${generateId()}@test.local`, passwordHash: await hashPassword('Senha123!'), name: 'Sem Vínculo', globalGroup: 'TEAM_MEMBER',
    })
    const b = await persistence.identity.createUser({ tenantId: tenantB, actorUserId: null, actorKind: 'SYSTEM' }, {
      email: `admin-b-${generateId()}@test.local`, passwordHash: await hashPassword('Senha123!'), name: 'Admin B', globalGroup: 'ADMIN',
    })
    adminA = a.id; viewer = v.id; outsider = o.id; adminB = b.id
    adminASession = await signJwt({ sub: adminA, tenantId: tenantA, email: a.email, role: 'user', globalGroup: 'ADMIN' })
    viewerSession = await signJwt({ sub: viewer, tenantId: tenantA, email: v.email, role: 'user', globalGroup: 'TEAM_MEMBER' })
    outsiderSession = await signJwt({ sub: outsider, tenantId: tenantA, email: o.email, role: 'user', globalGroup: 'TEAM_MEMBER' })
    adminBSession = await signJwt({ sub: adminB, tenantId: tenantB, email: b.email, role: 'user', globalGroup: 'ADMIN' })

    const pa = await persistence.projects.createProject({ tenantId: tenantA, actorUserId: adminA, actorKind: 'USER', globalGroup: 'ADMIN' }, { name: 'Projeto Presença A', boardMode: 'SIMPLE' })
    const pb = await persistence.projects.createProject({ tenantId: tenantB, actorUserId: adminB, actorKind: 'USER', globalGroup: 'ADMIN' }, { name: 'Projeto Presença B', boardMode: 'SIMPLE' })
    projectA = pa.id; projectB = pb.id
    await persistence.projects.addProjectMember({ tenantId: tenantA, actorUserId: adminA, actorKind: 'USER', globalGroup: 'ADMIN' }, projectA, { userId: viewer, role: 'VIEWER' })
    // Garante horário determinístico de criação para os testes.
    void now
  })

  test('VIEWER registra batida repetida sem duplicar e lista usuários ativos com os campos públicos', async () => {
    const first = await presenceRequest(projectA, viewerSession, 'POST')
    expect(first.status).toBe(204)
    expect((await presenceRequest(projectA, viewerSession, 'POST')).status).toBe(204)

    const list = await presenceRequest(projectA, viewerSession, 'GET')
    expect(list.status).toBe(200)
    expect(await list.json()).toEqual({ users: [{ id: viewer, name: 'Ana Viewer', avatarUrl: null }] })
    const rows = await db.select().from(schema.projectPresence)
    expect(rows).toHaveLength(1)
    // Relógio de referência é o do servidor, não um timestamp enviado pelo cliente.
    expect(Math.abs(Date.now() - Date.parse(rows[0]!.lastSeenAt))).toBeLessThan(5000)
  })

  test('POST limpa de forma best-effort linhas antigas do próprio projeto', async () => {
    const stale = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString()
    await db.insert(schema.projectPresence).values({ tenantId: tenantA, projectId: projectA, userId: adminA, lastSeenAt: stale })
    const response = await presenceRequest(projectA, viewerSession, 'POST')
    expect(response.status).toBe(204)
    const rows = await db.select().from(schema.projectPresence).where(eq(schema.projectPresence.projectId, projectA))
    expect(rows.some(row => row.userId === adminA)).toBe(false)
  })

  test('ignora userId e tenantId forjados no corpo ou na query', async () => {
    const response = await presenceRequest(projectA, viewerSession, 'POST', {
      query: `?userId=${outsider}&tenantId=${tenantB}`,
      body: { userId: outsider, tenantId: tenantB },
    })
    expect(response.status).toBe(204)
    const rows = await db.select().from(schema.projectPresence).where(eq(schema.projectPresence.projectId, projectA))
    expect(rows).toHaveLength(1)
    expect(rows[0]?.userId).toBe(viewer)
    expect(rows[0]?.tenantId).toBe(tenantA)
  })

  test('omite usuário inativo e registro expirado após 60 segundos', async () => {
    await presenceRequest(projectA, viewerSession, 'POST')
    const now = new Date()
    const fresh = await presenceRequest(projectA, adminASession, 'GET')
    expect((await fresh.json() as { users: Array<{ id: string }> }).users.map(user => user.id)).toEqual([viewer])

    const expired = new Date(now.getTime() - 61_000).toISOString()
    await db.update(schema.projectPresence).set({ lastSeenAt: expired }).where(eq(schema.projectPresence.projectId, projectA))
    const afterExpiry = await presenceRequest(projectA, viewerSession, 'GET')
    expect(await afterExpiry.json()).toEqual({ users: [] })

    await presenceRequest(projectA, viewerSession, 'POST')
    await persistence.identity.updateUserStatus({ tenantId: tenantA, actorUserId: adminA, actorKind: 'USER' }, viewer, false, new Date().toISOString())
    const hiddenInactive = await presenceRequest(projectA, adminASession, 'GET')
    expect(await hiddenInactive.json()).toEqual({ users: [] })
    await persistence.identity.updateUserStatus({ tenantId: tenantA, actorUserId: adminA, actorKind: 'USER' }, viewer, true, new Date().toISOString())
  })

  test('exige sessão e acesso ao projeto e bloqueia outro tenant', async () => {
    expect((await presenceRequest(projectA, null, 'GET')).status).toBe(401)
    expect((await presenceRequest(projectA, null, 'POST')).status).toBe(401)
    expect((await presenceRequest(projectA, outsiderSession, 'GET')).status).toBe(404)
    expect((await presenceRequest(projectA, outsiderSession, 'POST')).status).toBe(404)
    expect((await presenceRequest(projectA, adminBSession, 'GET')).status).toBe(404)
    expect((await presenceRequest(projectA, adminBSession, 'POST')).status).toBe(404)
    // Admin global do tenant A acessa; projeto B do outro tenant não é revelado.
    expect((await presenceRequest(projectA, adminASession, 'GET')).status).toBe(200)
    expect((await presenceRequest(projectB, adminASession, 'POST')).status).toBe(404)
  })
})
