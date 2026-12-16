import { fileURLToPath } from 'node:url'

import { beforeAll, describe, expect, test } from 'bun:test'
import { eq } from 'drizzle-orm'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'

process.env.DATABASE_URL = ':memory:'

const { app } = await import('./index')
const { db } = await import('./db/index')
const { tenants, users } = await import('./db/schema')
const { hashPassword, signJwt } = await import('./services/auth')
const { generateId } = await import('./utils/id')

await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })

function json(body: unknown): RequestInit {
  return { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
}

async function token(userId: string, tenantId: string) {
  return signJwt({ sub: userId, tenantId, email: `${userId}@test.local`, role: 'user' })
}

async function insertUser(tenantId: string, name: string, email: string, globalGroup: 'ROOT' | 'ADMIN' | 'MANAGER' | 'TEAM_MEMBER', lastLoginAt: string | null = null) {
  const id = generateId()
  await db.insert(users).values({
    id, tenantId, email, passwordHash: await hashPassword('Senha123!'), name,
    theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', globalGroup, lastLoginAt,
    createdAt: new Date().toISOString(),
  })
  return id
}

async function status(session: string, userId: string, body: unknown) {
  return app.fetch(new Request(`http://test.local/api/users/${userId}/status`, {
    ...json(body),
    headers: { cookie: `session=${session}`, 'Content-Type': 'application/json' },
  }))
}

async function listed(session: string, q: string) {
  return app.fetch(new Request(`http://test.local/api/users?q=${encodeURIComponent(q)}`, {
    headers: { cookie: `session=${session}` },
  }))
}

describe('PATCH /users/:userId/status e listagem de ciclo de vida', () => {
  let tenantId: string
  let otherTenantId: string
  let adminId: string
  let adminSession: string
  let rootId: string
  let rootSession: string
  let root2Id: string
  let memberId: string
  let memberSession: string
  let targetId: string
  let foreignId: string

  beforeAll(async () => {
    tenantId = generateId()
    otherTenantId = generateId()
    const now = new Date().toISOString()
    await db.insert(tenants).values([
      { id: tenantId, name: 'Tenant Status', slug: `status-${tenantId}`, createdAt: now },
      { id: otherTenantId, name: 'Outro Tenant', slug: `status-other-${otherTenantId}`, createdAt: now },
    ])
    adminId = await insertUser(tenantId, 'Admin Status', 'admin-status@test.local', 'ADMIN')
    rootId = await insertUser(tenantId, 'Root Status', 'root-status@test.local', 'ROOT')
    root2Id = await insertUser(tenantId, 'Root Dois', 'root2-status@test.local', 'ROOT')
    memberId = await insertUser(tenantId, 'Membro Status', 'member-status@test.local', 'TEAM_MEMBER')
    targetId = await insertUser(tenantId, 'Alvo Status', 'alvo-status@test.local', 'TEAM_MEMBER', '2026-12-16T10:00:00.000Z')
    foreignId = await insertUser(otherTenantId, 'Forasteiro Status', 'forasteiro-status@test.local', 'TEAM_MEMBER')
    adminSession = await token(adminId, tenantId)
    rootSession = await token(rootId, tenantId)
    memberSession = await token(memberId, tenantId)
  })

  test('listagem expõe isActive e lastLoginAt sem quebrar busca e paginação', async () => {
    const response = await listed(adminSession, 'Alvo Status')
    expect(response.status).toBe(200)
    const body = await response.json() as { data: Array<{ id: string; isActive: boolean; lastLoginAt: string | null; name: string }>; total: number }
    expect(body.total).toBe(1)
    expect(body.data[0]).toMatchObject({ id: targetId, name: 'Alvo Status', isActive: true, lastLoginAt: '2026-12-16T10:00:00.000Z' })
  })

  test('Admin desativa e reativa usuário do tenant preservando último login e data de corte', async () => {
    const disable = await status(adminSession, targetId, { active: false })
    expect(disable.status).toBe(200)
    expect(await disable.json()).toEqual({ ok: true, userId: targetId, active: false })
    const disabledRow = await db.query.users.findFirst({ where: eq(users.id, targetId) })
    expect(disabledRow).toMatchObject({ isActive: false, lastLoginAt: '2026-12-16T10:00:00.000Z' })
    expect(disabledRow?.sessionsInvalidatedAt).toBeTruthy()
    const cutoff = disabledRow!.sessionsInvalidatedAt
    const listedDisabled = await listed(adminSession, 'Alvo Status')
    expect((await listedDisabled.json() as { data: Array<{ isActive: boolean }> }).data[0]?.isActive).toBe(false)

    const enable = await status(adminSession, targetId, { active: true })
    expect(enable.status).toBe(200)
    const enabledRow = await db.query.users.findFirst({ where: eq(users.id, targetId) })
    expect(enabledRow).toMatchObject({ isActive: true, sessionsInvalidatedAt: cutoff, lastLoginAt: '2026-12-16T10:00:00.000Z' })
  })

  test('bloqueia autoalteração, Admin em ROOT, outro tenant e não-admin', async () => {
    expect((await status(adminSession, adminId, { active: false })).status).toBe(403)
    expect((await status(adminSession, rootId, { active: false })).status).toBe(403)
    expect((await status(rootSession, rootId, { active: false })).status).toBe(403)
    expect((await status(adminSession, foreignId, { active: false })).status).toBe(404)
    expect((await status(adminSession, generateId(), { active: false })).status).toBe(404)
    expect((await status(memberSession, targetId, { active: false })).status).toBe(403)
    expect((await status(adminSession, targetId, { active: 'sim' })).status).toBe(400)
  })

  test('Root pode alterar outro Root e a operação é auditável no estado persistido', async () => {
    const response = await status(rootSession, root2Id, { active: false })
    expect(response.status).toBe(200)
    expect((await db.query.users.findFirst({ where: eq(users.id, root2Id) }))?.isActive).toBe(false)
  })
})
