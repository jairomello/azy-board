import { beforeAll, describe, expect, test } from 'bun:test'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'
import { fileURLToPath } from 'node:url'

// Change concluidas-recentes — preferências do Board salvas no servidor, por usuário
// e projeto, para seguirem o usuário em qualquer navegador.
process.env.DATABASE_URL = ':memory:'
process.env.TRUST_PROXY = 'true'
process.env.LOGIN_PROGRESSIVE_DELAY_MS = '0'

const { app } = await import('./index')
const { db } = await import('./db/index')
const { tenants, users } = await import('./db/schema')
const { signJwt } = await import('./services/auth')
const { generateId } = await import('./utils/id')

await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })

type Json = Record<string, unknown>
async function call(session: string, method: string, path: string, body?: unknown) {
  const response = await app.fetch(new Request(`http://test.local/api${path}`, {
    method,
    headers: { cookie: `session=${session}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }))
  const text = await response.text()
  return { status: response.status, data: (text ? JSON.parse(text) : null) as Json }
}

describe('preferências do Board por usuário e projeto', () => {
  let ana: string
  let bruno: string
  let estranho: string
  let projectA: string
  let projectB: string

  async function user(tenantId: string, email: string, group: 'ADMIN' | 'TEAM_MEMBER') {
    const id = generateId()
    await db.insert(users).values({ id, tenantId, email, passwordHash: 'x', name: email, theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', globalGroup: group, createdAt: new Date().toISOString() })
    return { id, session: await signJwt({ sub: id, tenantId, email, role: 'user' }) }
  }

  beforeAll(async () => {
    const now = new Date().toISOString()
    const tenantId = generateId()
    await db.insert(tenants).values({ id: tenantId, name: 'Prefs', slug: `prefs-${tenantId}`, createdAt: now })
    const admin = await user(tenantId, 'ana@prefs.local', 'ADMIN')
    const member = await user(tenantId, 'bruno@prefs.local', 'TEAM_MEMBER')
    ana = admin.session
    bruno = member.session
    projectA = (await call(ana, 'POST', '/projects', { name: 'Projeto A' })).data.id as string
    projectB = (await call(ana, 'POST', '/projects', { name: 'Projeto B' })).data.id as string
    await call(ana, 'POST', `/projects/${projectA}/members`, { userId: member.id, role: 'MEMBER' })
    const otherTenant = generateId()
    await db.insert(tenants).values({ id: otherTenant, name: 'Outro', slug: `outro-${otherTenant}`, createdAt: now })
    estranho = (await user(otherTenant, 'eve@outro.local', 'ADMIN')).session
  })

  test('sem preferência gravada devolve doneColumnView nulo', async () => {
    const response = await call(ana, 'GET', `/projects/${projectA}/board-preferences`)
    expect(response.status).toBe(200)
    expect(response.data).toEqual({ doneColumnView: null })
  })

  test('grava e lê de volta (sobrevive a qualquer navegador)', async () => {
    const saved = await call(ana, 'PUT', `/projects/${projectA}/board-preferences`, { doneColumnView: { order: 'recent', period: '30d' } })
    expect(saved.status).toBe(200)
    expect(saved.data).toEqual({ doneColumnView: { order: 'recent', period: '30d' } })
    expect((await call(ana, 'GET', `/projects/${projectA}/board-preferences`)).data).toEqual({ doneColumnView: { order: 'recent', period: '30d' } })

    await call(ana, 'PUT', `/projects/${projectA}/board-preferences`, { doneColumnView: { order: 'manual', period: '7d' } })
    expect((await call(ana, 'GET', `/projects/${projectA}/board-preferences`)).data).toEqual({ doneColumnView: { order: 'manual', period: '7d' } })
  })

  test('é separada por projeto e por usuário', async () => {
    await call(ana, 'PUT', `/projects/${projectA}/board-preferences`, { doneColumnView: { order: 'recent', period: '14d' } })
    expect((await call(ana, 'GET', `/projects/${projectB}/board-preferences`)).data).toEqual({ doneColumnView: null })
    expect((await call(bruno, 'GET', `/projects/${projectA}/board-preferences`)).data).toEqual({ doneColumnView: null })
    await call(bruno, 'PUT', `/projects/${projectA}/board-preferences`, { doneColumnView: { order: 'manual', period: 'all' } })
    expect((await call(ana, 'GET', `/projects/${projectA}/board-preferences`)).data).toEqual({ doneColumnView: { order: 'recent', period: '14d' } })
  })

  test('recusa valores inválidos e campos desconhecidos', async () => {
    expect((await call(ana, 'PUT', `/projects/${projectA}/board-preferences`, { doneColumnView: { order: 'recent', period: 'semestre' } })).status).toBe(400)
    expect((await call(ana, 'PUT', `/projects/${projectA}/board-preferences`, { outra: true })).status).toBe(400)
  })

  test('quem não acessa o projeto não lê nem grava', async () => {
    expect((await call(estranho, 'GET', `/projects/${projectA}/board-preferences`)).status).toBeGreaterThanOrEqual(403)
    expect((await call(estranho, 'PUT', `/projects/${projectA}/board-preferences`, { doneColumnView: { order: 'recent', period: 'all' } })).status).toBeGreaterThanOrEqual(403)
  })
})
