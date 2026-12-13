import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, test } from 'bun:test'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'

process.env.DATABASE_URL = ':memory:'

const { db, sqlite } = await import('./db/index')
const schema = await import('./db/schema')
const { generateId } = await import('./utils/id')
const { persistence } = await import('./persistence/runtime')
const { scanDueNotifications } = await import('./services/notifications/dueScanner')

await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })

const tenantId = generateId()
const userId = generateId()
const context = { tenantId, actorUserId: null, actorKind: 'SYSTEM' as const }
const mutationContext = { ...context, mutation: { origin: 'TEST', actorType: 'SYSTEM' as const, actorSource: 'REST' as const, actorLabel: null } }
let projectId = ''
let columnId = ''

beforeAll(async () => {
  const now = new Date().toISOString()
  await db.insert(schema.tenants).values({ id: tenantId, name: 'Prazos', slug: `due-${tenantId}`, createdAt: now })
  await db.insert(schema.users).values({
    id: userId, tenantId, email: `due-${userId}@test.local`, passwordHash: 'hash', name: 'Responsável',
    globalGroup: 'TEAM_MEMBER', theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', createdAt: now,
  })
  const project = await persistence.projects.createProject(mutationContext, { name: 'Prazos', boardMode: 'SIMPLE' })
  projectId = project.id
  await persistence.projects.addProjectMember(context, projectId, { userId, role: 'MEMBER' })
  const column = await persistence.projects.createColumn(context, projectId, { name: 'A fazer', baseStatus: 'NOT_STARTED' })
  columnId = column.id
  await persistence.notifications.saveTenantSettings(context, { enabled: true })
  sqlite.query('DELETE FROM notification_events').run()
})

const day = 86_400_000

async function createItem(title: string, date: Date) {
  const item = await persistence.unitOfWork.createItemWithRelations(mutationContext, {
    projectId, type: 'TASK', title, columnId, assigneeId: userId, dueDate: date.toISOString().slice(0, 10),
  })
  return item.id
}

describe('scanner de prazos', () => {
  test('emite due_soon e overdue com idempotência por prazo', async () => {
    const soonId = await createItem('Vence hoje', new Date())
    const lateId = await createItem('Vencido', new Date(Date.now() - 2 * day))
    sqlite.query('DELETE FROM notification_events').run()

    const first = await scanDueNotifications()
    expect(first.emitted).toBeGreaterThanOrEqual(2)
    const keys = sqlite.query<{ event_key: string; item_id: string }, [string]>(
      'SELECT event_key, item_id FROM notification_events WHERE tenant_id = ? ORDER BY event_key',
    ).all(tenantId)
    expect(keys.some(row => row.item_id === soonId && row.event_key === 'card.due_soon')).toBe(true)
    expect(keys.some(row => row.item_id === lateId && row.event_key === 'card.overdue')).toBe(true)

    const countBefore = sqlite.query<{ count: number }, [string]>('SELECT COUNT(*) AS count FROM notification_events WHERE tenant_id = ?').get(tenantId)?.count
    await scanDueNotifications()
    const countAfter = sqlite.query<{ count: number }, [string]>('SELECT COUNT(*) AS count FROM notification_events WHERE tenant_id = ?').get(tenantId)?.count
    expect(Number(countAfter)).toBe(Number(countBefore))
  })
})
