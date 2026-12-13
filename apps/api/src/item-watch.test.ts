import { fileURLToPath } from 'node:url'
import { beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'

process.env.DATABASE_URL = ':memory:'
process.env.LOGIN_PROGRESSIVE_DELAY_MS = '0'

const { app } = await import('./index')
const { db } = await import('./db/index')
const { tenants, users } = await import('./db/schema')
const { hashPassword } = await import('./services/auth')
const { generateId } = await import('./utils/id')
const { persistence } = await import('./persistence/runtime')
const { clearNotificationsFlagCache } = await import('./services/notificationFlag')

await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })

const tenantId = generateId()
const userId = generateId()
const email = `watch-${userId}@test.local`
const password = 'SenhaForte!123'
const systemContext = { tenantId, actorUserId: null, actorKind: 'SYSTEM' as const }
const mutationContext = { ...systemContext, mutation: { origin: 'TEST', actorType: 'SYSTEM' as const, actorSource: 'REST' as const, actorLabel: null } }
let projectId = ''
let itemId = ''
let session = ''

beforeAll(async () => {
  await db.insert(tenants).values({ id: tenantId, name: 'Watch', slug: `watch-${tenantId}`, createdAt: new Date().toISOString() })
  await db.insert(users).values({
    id: userId, tenantId, email, passwordHash: await hashPassword(password), name: 'Watcher',
    globalGroup: 'TEAM_MEMBER', theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', createdAt: new Date().toISOString(),
  })
  const project = await persistence.projects.createProject(mutationContext, { name: 'Watch Project', boardMode: 'SIMPLE' })
  projectId = project.id
  await persistence.projects.addProjectMember(systemContext, projectId, { userId, role: 'MEMBER' })
  const column = await persistence.projects.createColumn(systemContext, projectId, { name: 'A fazer', baseStatus: 'NOT_STARTED' })
  const item = await persistence.unitOfWork.createItemWithRelations(mutationContext, { projectId, type: 'TASK', title: 'Card', columnId: column.id })
  itemId = item.id
  const response = await app.fetch(new Request('http://test.local/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
  }))
  session = (response.headers.get('set-cookie') ?? '').match(/session=([^;]+)/)?.[1] ?? ''
})

beforeEach(async () => {
  clearNotificationsFlagCache()
  await persistence.notifications.saveTenantSettings(systemContext, { enabled: true })
  await persistence.itemWatches.unwatch(systemContext, projectId, itemId, userId)
})

function request(method: 'GET' | 'POST' | 'DELETE') {
  return app.fetch(new Request(`http://test.local/api/projects/${projectId}/items/${itemId}/watch`, {
    method, headers: { cookie: `session=${session}` },
  }))
}

describe('seguir/deixar de seguir card', () => {
  test('segue, consulta e deixa de seguir', async () => {
    expect(session).toBeTruthy()
    expect(await (await request('GET')).json()).toMatchObject({ watching: false })
    expect(await (await request('POST')).json()).toMatchObject({ watching: true })
    expect(await (await request('GET')).json()).toMatchObject({ watching: true })
    expect(await (await request('DELETE')).json()).toMatchObject({ watching: false })
  })

  test('flag desabilitado responde 404', async () => {
    await persistence.notifications.saveTenantSettings(systemContext, { enabled: false })
    clearNotificationsFlagCache()
    const response = await request('GET')
    expect(response.status).toBe(404)
  })
})
