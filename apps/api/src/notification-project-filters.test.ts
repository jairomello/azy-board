import { fileURLToPath } from 'node:url'
import { beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'

process.env.DATABASE_URL = ':memory:'
process.env.LOGIN_PROGRESSIVE_DELAY_MS = '0'

const { db } = await import('./db/index')
const schema = await import('./db/schema')
await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })
const { app } = await import('./index')
const { persistence } = await import('./persistence/runtime')
const { generateId } = await import('./utils/id')
const { hashPassword } = await import('./services/auth')
const { expandPendingNotificationEvents } = await import('./services/notifications/expansion')
const { clearNotificationsFlagCache } = await import('./services/notificationFlag')

const tenantId = generateId()
const userId = generateId()
const otherTenantId = generateId()
const system = { tenantId, actorUserId: null, actorKind: 'SYSTEM' as const }
const mutation = { ...system, mutation: { origin: 'TEST' as const, actorType: 'SYSTEM' as const, actorSource: 'REST' as const, actorLabel: null } }
let projectA = ''
let projectArchived = ''
let projectOtherTenant = ''
let session = ''

beforeAll(async () => {
  const now = new Date().toISOString()
  await db.insert(schema.tenants).values([
    { id: tenantId, name: 'Filtros', slug: `filters-${tenantId}`, createdAt: now },
    { id: otherTenantId, name: 'Outro', slug: `filters-other-${otherTenantId}`, createdAt: now },
  ])
  await db.insert(schema.users).values({
    id: userId, tenantId, email: `filters-${userId}@test.local`, passwordHash: await hashPassword('SenhaForte!123'),
    name: 'Filtros', globalGroup: 'TEAM_MEMBER', theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', createdAt: now,
  })
  const a = await persistence.projects.createProject(mutation, { name: 'Projeto A', boardMode: 'SIMPLE' })
  projectA = a.id
  const archived = await persistence.projects.createProject(mutation, { name: 'Projeto Arquivado', boardMode: 'SIMPLE' })
  projectArchived = archived.id
  await persistence.projects.updateProject(system, projectArchived, { isArchived: true })
  const other = await persistence.projects.createProject({ ...system, tenantId: otherTenantId }, { name: 'Outro tenant', boardMode: 'SIMPLE' })
  projectOtherTenant = other.id
  await persistence.projects.addProjectMember(system, projectA, { userId, role: 'MEMBER' })
  await persistence.projects.addProjectMember(system, projectArchived, { userId, role: 'MEMBER' })
  const login = await app.fetch(new Request('http://test.local/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `filters-${userId}@test.local`, password: 'SenhaForte!123' }),
  }))
  session = (login.headers.get('set-cookie') ?? '').match(/session=([^;]+)/)?.[1] ?? ''
})

beforeEach(async () => {
  clearNotificationsFlagCache()
  await db.delete(schema.userNotificationProjectExclusions)
  await db.delete(schema.notifications)
  await db.delete(schema.notificationDeliveries)
  await db.delete(schema.notificationEvents)
  await persistence.notifications.saveTenantSettings(system, { enabled: true })
})

function api(path: string, method: 'GET' | 'PUT' = 'GET', body?: unknown) {
  return app.fetch(new Request(`http://test.local/api/notifications${path}`, {
    method,
    headers: { cookie: `session=${session}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }))
}

let counter = 0
async function appendEvent(projectId: string) {
  counter += 1
  await persistence.notificationEvents.append(system, {
    projectId, eventKey: 'project.member_added', actorId: null, actorKind: 'SYSTEM', itemId: null,
    itemTitleSnapshot: null, payload: { userId }, occurredAt: new Date().toISOString(), idempotencyKey: `filter-${counter}`,
  })
}

describe('filtro de notificações por projeto', () => {
  test('lista apenas projetos elegíveis com estado habilitado', async () => {
    const response = await api('/project-filters')
    expect(response.status).toBe(200)
    const body = await response.json() as { data: Array<{ projectId: string; enabled: boolean }>; total: number; hasMore: boolean }
    expect(body.data.map(item => item.projectId)).toEqual([projectA])
    expect(body.data[0]?.enabled).toBe(true)
    expect(body.total).toBe(1)
    expect(body.hasMore).toBe(false)
  })

  test('desliga e religa de forma idempotente', async () => {
    expect((await api(`/project-filters/${projectA}`, 'PUT', { enabled: false })).status).toBe(200)
    let list = await (await api('/project-filters')).json() as { data: Array<{ projectId: string; enabled: boolean }> }
    expect(list.data.find(item => item.projectId === projectA)?.enabled).toBe(false)
    expect((await api(`/project-filters/${projectA}`, 'PUT', { enabled: false })).status).toBe(200)
    list = await (await api('/project-filters')).json() as { data: Array<{ projectId: string; enabled: boolean }> }
    expect(list.data.find(item => item.projectId === projectA)?.enabled).toBe(false)
    expect((await api(`/project-filters/${projectA}`, 'PUT', { enabled: true })).status).toBe(200)
    list = await (await api('/project-filters')).json() as { data: Array<{ projectId: string; enabled: boolean }> }
    expect(list.data.find(item => item.projectId === projectA)?.enabled).toBe(true)
  })

  test('projeto arquivado, sem participação ou de outro tenant responde 404', async () => {
    expect((await api(`/project-filters/${projectArchived}`, 'PUT', { enabled: false })).status).toBe(404)
    expect((await api(`/project-filters/${projectOtherTenant}`, 'PUT', { enabled: false })).status).toBe(404)
    expect((await api('/project-filters/inexistente', 'PUT', { enabled: false })).status).toBe(404)
  })

  test('projeto desligado não gera notificação até ser religado', async () => {
    await api(`/project-filters/${projectA}`, 'PUT', { enabled: false })
    await appendEvent(projectA)
    await expandPendingNotificationEvents()
    expect((await db.select({ id: schema.notifications.id }).from(schema.notifications)).length).toBe(0)

    await api(`/project-filters/${projectA}`, 'PUT', { enabled: true })
    await appendEvent(projectA)
    await expandPendingNotificationEvents()
    expect((await db.select({ id: schema.notifications.id }).from(schema.notifications)).length).toBe(1)
  })

  test('API Key respeita o projectScope da chave', async () => {
    const other = await persistence.projects.createProject(mutation, { name: 'Projeto C', boardMode: 'SIMPLE' })
    await persistence.projects.addProjectMember(system, other.id, { userId, role: 'MEMBER' })
    const created = await app.fetch(new Request(`http://test.local/api/projects/${projectA}/api-keys`, {
      method: 'POST', headers: { Cookie: `session=${session}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'filtro-mcp' }),
    }))
    const { key } = await created.json() as { key: string }
    const scoped = await app.fetch(new Request('http://test.local/api/notifications/project-filters', {
      headers: { Authorization: `Bearer ${key}` },
    }))
    const body = await scoped.json() as { data: Array<{ projectId: string }> }
    expect(body.data.map(item => item.projectId)).toEqual([projectA])
    const blocked = await app.fetch(new Request(`http://test.local/api/notifications/project-filters/${other.id}`, {
      method: 'PUT', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: false }),
    }))
    expect(blocked.status).toBe(404)
  })

  test('flag desligado oculta as rotas do filtro', async () => {
    await persistence.notifications.saveTenantSettings(system, { enabled: false })
    clearNotificationsFlagCache()
    expect((await api('/project-filters')).status).toBe(404)
    expect((await api(`/project-filters/${projectA}`, 'PUT', { enabled: false })).status).toBe(404)
  })

  test('paginação estável com mais de uma página', async () => {
    for (let index = 0; index < 24; index += 1) {
      const project = await persistence.projects.createProject(mutation, { name: `Projeto ${String(index).padStart(2, '0')}`, boardMode: 'SIMPLE' })
      await persistence.projects.addProjectMember(system, project.id, { userId, role: 'MEMBER' })
    }
    const first = await (await api('/project-filters?page=1&limit=20')).json() as { data: unknown[]; total: number; hasMore: boolean }
    const second = await (await api('/project-filters?page=2&limit=20')).json() as { data: unknown[]; total: number; hasMore: boolean }
    expect(first.data).toHaveLength(20)
    expect(first.total).toBeGreaterThanOrEqual(25)
    expect(first.hasMore).toBe(true)
    expect(second.data).toHaveLength(first.total - 20)
    expect(second.hasMore).toBe(false)
  }, 30_000)
})
