import { fileURLToPath } from 'node:url'
import { beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'

process.env.DATABASE_URL = ':memory:'

const { db } = await import('./db/index')
const schema = await import('./db/schema')
await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })
const { persistence } = await import('./persistence/runtime')
const { generateId } = await import('./utils/id')
const { hashPassword } = await import('./services/auth')
const { app } = await import('./index')
const { expandPendingNotificationEvents } = await import('./services/notifications/expansion')
const { scanDueNotifications } = await import('./services/notifications/dueScanner')

const tenantA = generateId()
const tenantB = generateId()
const adminA = generateId()
const adminB = generateId()
const systemA = { tenantId: tenantA, actorUserId: null, actorKind: 'SYSTEM' as const }
const systemB = { tenantId: tenantB, actorUserId: null, actorKind: 'SYSTEM' as const }
const mutation = (context: typeof systemA) => ({ ...context, mutation: { origin: 'TEST' as const, actorType: 'SYSTEM' as const, actorSource: 'REST' as const, actorLabel: null } })
const mutationA = mutation(systemA)
let projectA = ''
let projectArchived = ''
let projectB = ''

beforeAll(async () => {
  const now = new Date().toISOString()
  await db.insert(schema.tenants).values([
    { id: tenantA, name: 'Elegível A', slug: `elig-a-${tenantA}`, createdAt: now },
    { id: tenantB, name: 'Elegível B', slug: `elig-b-${tenantB}`, createdAt: now },
  ])
  await db.insert(schema.users).values([
    { id: adminA, tenantId: tenantA, email: `admin-${adminA}@test.local`, passwordHash: await hashPassword('SenhaForte!123'), name: 'Admin A', globalGroup: 'ADMIN', theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', createdAt: now },
    { id: adminB, tenantId: tenantB, email: `admin-${adminB}@test.local`, passwordHash: await hashPassword('SenhaForte!123'), name: 'Admin B', globalGroup: 'ADMIN', theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', createdAt: now },
  ])
  const first = await persistence.projects.createProject(mutationA, { name: 'Ativo', boardMode: 'SIMPLE' })
  projectA = first.id
  const archived = await persistence.projects.createProject(mutationA, { name: 'Arquivado', boardMode: 'SIMPLE' })
  projectArchived = archived.id
  await persistence.projects.updateProject(systemA, projectArchived, { isArchived: true })
  const other = await persistence.projects.createProject(mutation(systemB), { name: 'Outro tenant', boardMode: 'SIMPLE' })
  projectB = other.id
  await persistence.projects.addProjectMember(systemA, projectA, { userId: adminA, role: 'ADMIN' })
  await persistence.projects.addProjectMember(systemA, projectArchived, { userId: adminA, role: 'ADMIN' })
})

beforeEach(async () => {
  await persistence.projects.updateProject(systemA, projectA, { isArchived: false })
  await persistence.projects.updateProject(systemA, projectArchived, { isArchived: true })
  await db.delete(schema.notificationDeliveries)
  await db.delete(schema.notifications)
  await db.delete(schema.notificationEvents)
  await db.delete(schema.notificationCatalogSettings)
  await persistence.notifications.saveTenantSettings(systemA, { enabled: true })
})

let counter = 0
async function appendEvent(projectId: string | null, eventKey: string, payload: Record<string, unknown> = {}) {
  counter += 1
  return persistence.notificationEvents.append(systemA, {
    projectId, eventKey, actorId: null, actorKind: 'SYSTEM', itemId: null, itemTitleSnapshot: null,
    payload, occurredAt: new Date().toISOString(), idempotencyKey: `elig-${counter}`,
  })
}

async function notificationCount() {
  return (await db.select({ id: schema.notifications.id }).from(schema.notifications)).length
}

async function deliveryCount() {
  return (await db.select({ id: schema.notificationDeliveries.id }).from(schema.notificationDeliveries)).length
}

async function login(email: string): Promise<string> {
  const response = await app.fetch(new Request('http://test.local/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'SenhaForte!123' }),
  }))
  return `session=${(response.headers.get('set-cookie') ?? '').match(/session=([^;]+)/)?.[1] ?? ''}`
}

async function createProjectDelivery(projectId: string, status: 'PENDING' | 'SENT' | 'SENDING' = 'PENDING'): Promise<string> {
  const id = generateId()
  const notificationId = generateId()
  const nowIso = new Date().toISOString()
  await db.insert(schema.notifications).values({
    id: notificationId, tenantId: tenantA, userId: adminA, eventId: `ev-${id}`, eventKey: 'mention.created',
    projectId, itemId: null, title: 'Entrega', body: 'Corpo', payloadJson: '{}', reasonCode: 'mention.created',
    linkUrl: null, dedupeKey: `dd-${id}`, readAt: null,
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(), createdAt: nowIso,
  })
  await db.insert(schema.notificationDeliveries).values({
    id, tenantId: tenantA, notificationId, userId: adminA, channel: 'EMAIL', status,
    attempts: 0, nextAttemptAt: nowIso, createdAt: nowIso, updatedAt: nowIso,
  })
  return id
}

async function deliveryRow(id: string) {
  return (await db.select().from(schema.notificationDeliveries)).find(row => row.id === id)
}

describe('expansão respeita a elegibilidade do projeto', () => {
  test('evento comum em projeto arquivado não cria notificação nem entrega', async () => {
    await appendEvent(projectArchived, 'project.member_added', { userId: adminA })
    const result = await expandPendingNotificationEvents()
    expect(result.expanded).toBe(1)
    expect(await notificationCount()).toBe(0)
    expect(await deliveryCount()).toBe(0)
  })

  test('aviso de arquivamento é o último evento permitido', async () => {
    await appendEvent(projectArchived, 'project.archived', { projectId: projectArchived })
    await expandPendingNotificationEvents()
    expect(await notificationCount()).toBe(1)
  })

  test('evento sem projeto continua intocado', async () => {
    await appendEvent(null, 'project.member_role_changed', { userId: adminA })
    await expandPendingNotificationEvents()
    expect(await notificationCount()).toBe(1)
  })

  test('cache vale por rodada e o desarquivamento volta a notificar', async () => {
    await appendEvent(projectArchived, 'project.member_added', { userId: adminA })
    await appendEvent(projectArchived, 'project.member_added', { userId: adminA })
    const first = await expandPendingNotificationEvents()
    expect(first.expanded).toBe(2)
    expect(await notificationCount()).toBe(0)

    await persistence.projects.updateProject(systemA, projectArchived, { isArchived: false })
    await appendEvent(projectArchived, 'project.member_added', { userId: adminA })
    const second = await expandPendingNotificationEvents()
    expect(second.expanded).toBe(1)
    expect(await notificationCount()).toBe(1)
  })
})

describe('scanner de prazos ignora projeto arquivado', () => {
  test('item vencido de projeto arquivado não emite evento; projeto ativo emite', async () => {
    const column = await persistence.projects.createColumn(systemA, projectA, { name: 'A fazer', baseStatus: 'NOT_STARTED' })
    await persistence.unitOfWork.createItemWithRelations(mutationA, {
      projectId: projectA, type: 'TASK', title: 'Vence hoje', columnId: column.id,
      assigneeId: adminA, dueDate: new Date().toISOString().slice(0, 10),
    })

    await persistence.projects.updateProject(systemA, projectA, { isArchived: true })
    await db.delete(schema.notificationEvents)
    expect((await scanDueNotifications()).emitted).toBe(0)

    await persistence.projects.updateProject(systemA, projectA, { isArchived: false })
    await db.delete(schema.notificationEvents)
    expect((await scanDueNotifications()).emitted).toBe(1)
  })
})

describe('supressão de entregas no arquivamento', () => {
  test('suprime apenas PENDING, preserva SENT/SENDING e é idempotente', async () => {
    const pendingA = await createProjectDelivery(projectA, 'PENDING')
    const pendingB = await createProjectDelivery(projectA, 'PENDING')
    const sent = await createProjectDelivery(projectA, 'SENT')
    const sending = await createProjectDelivery(projectA, 'SENDING')
    const { suppressPendingDeliveriesForProject } = await import('./services/notifications/projectEligibility')

    expect(await suppressPendingDeliveriesForProject(tenantA, projectA)).toBe(2)
    expect((await deliveryRow(pendingA))?.status).toBe('SUPPRESSED')
    expect((await deliveryRow(pendingB))?.lastErrorCode).toBe('PROJECT_ARCHIVED')
    expect((await deliveryRow(sent))?.status).toBe('SENT')
    expect((await deliveryRow(sending))?.status).toBe('SENDING')
    expect(await suppressPendingDeliveriesForProject(tenantA, projectA)).toBe(0)
  })

  test('arquivar pela API suprime pendentes e mantém o projeto arquivado', async () => {
    const pending = await createProjectDelivery(projectA, 'PENDING')
    const cookie = await login(`admin-${adminA}@test.local`)
    const response = await app.fetch(new Request(`http://test.local/api/projects/${projectA}/archive`, {
      method: 'POST', headers: { cookie },
    }))
    expect(response.status).toBe(200)
    expect((await deliveryRow(pending))?.status).toBe('SUPPRESSED')
    expect((await persistence.projects.getProject(systemA, projectA))?.isArchived).toBe(true)
  })

  test('falha na limpeza não desfaz o arquivamento', async () => {
    const pending = await createProjectDelivery(projectA, 'PENDING')
    const cookie = await login(`admin-${adminA}@test.local`)
    const original = persistence.notificationDeliveries.suppressPendingForProject
    persistence.notificationDeliveries.suppressPendingForProject = async () => { throw new Error('Falha simulada') }
    try {
      const response = await app.fetch(new Request(`http://test.local/api/projects/${projectA}/archive`, {
        method: 'POST', headers: { cookie },
      }))
      expect(response.status).toBe(200)
      expect((await persistence.projects.getProject(systemA, projectA))?.isArchived).toBe(true)
      expect((await deliveryRow(pending))?.status).toBe('PENDING')
    } finally {
      persistence.notificationDeliveries.suppressPendingForProject = original
    }
  })
})

describe('desarquivamento e ciclo de vida', () => {
  test('novos eventos voltam a notificar e entregas suprimidas não são reenviadas', async () => {
    const pending = await createProjectDelivery(projectA, 'PENDING')
    const { suppressPendingDeliveriesForProject } = await import('./services/notifications/projectEligibility')
    await suppressPendingDeliveriesForProject(tenantA, projectA)
    await persistence.projects.updateProject(systemA, projectA, { isArchived: true })
    await persistence.projects.updateProject(systemA, projectA, { isArchived: false })
    await db.delete(schema.notifications)
    await db.delete(schema.notificationEvents)

    await appendEvent(projectA, 'project.member_added', { userId: adminA })
    await expandPendingNotificationEvents()
    expect(await notificationCount()).toBe(1)
    expect((await deliveryRow(pending))?.status).toBe('SUPPRESSED')
  })
})

describe('estado de elegibilidade do projeto', () => {
  test('lê arquivado e ativo no adapter, isolando tenant', async () => {
    expect(await persistence.notificationExpansion.getProjectNotificationState(tenantA, projectA)).toEqual({ isArchived: false })
    expect(await persistence.notificationExpansion.getProjectNotificationState(tenantA, projectArchived)).toEqual({ isArchived: true })
    expect(await persistence.notificationExpansion.getProjectNotificationState(tenantA, projectB)).toBeNull()
    expect(await persistence.notificationExpansion.getProjectNotificationState(tenantA, 'inexistente')).toBeNull()
  })
})
