import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, test } from 'bun:test'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'

process.env.DATABASE_URL = ':memory:'

const { db, sqlite } = await import('./db/index')
const schema = await import('./db/schema')
const { generateId } = await import('./utils/id')
const { persistence } = await import('./persistence/runtime')
const { clearNotificationsFlagCache } = await import('./services/notificationFlag')
const { expandPendingNotificationEvents } = await import('./services/notifications/expansion')

await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })

const tenantId = generateId()
const context = { tenantId, actorUserId: null, actorKind: 'SYSTEM' as const }
const mutationContext = { ...context, mutation: { origin: 'TEST', actorType: 'SYSTEM' as const, actorSource: 'REST' as const, actorLabel: null } }
const userIds = { actor: generateId(), recipient: generateId(), watcher: generateId(), other: generateId() }
const emails = {
  actor: `actor-${userIds.actor}@test.local`,
  recipient: `recipient-${userIds.recipient}@test.local`,
  watcher: `watcher-${userIds.watcher}@test.local`,
  other: `other-${userIds.other}@test.local`,
}
let projectId = ''
let itemId = ''
let counter = 0
let seeded = false

beforeEach(async () => {
  clearNotificationsFlagCache()
  await seed()
  sqlite.query('DELETE FROM notifications').run()
  sqlite.query('DELETE FROM notification_deliveries').run()
  sqlite.query('DELETE FROM notification_events').run()
  sqlite.query('DELETE FROM item_watchers').run()
  sqlite.query('DELETE FROM user_notification_preferences').run()
  sqlite.query('DELETE FROM notification_catalog_settings').run()
  await db.insert(schema.itemWatchers).values({ id: generateId(), tenantId, projectId, itemId, userId: userIds.watcher, createdAt: new Date().toISOString() })
  await persistence.notifications.saveTenantSettings(context, { enabled: true, retentionDays: 90 })
})

async function seed() {
  if (seeded) return
  seeded = true
  const now = new Date().toISOString()
  await db.insert(schema.tenants).values({ id: tenantId, name: 'Notificações', slug: `notif-${tenantId}`, createdAt: now })
  for (const [key, id] of Object.entries(userIds)) {
    await db.insert(schema.users).values({
      id, tenantId, email: emails[key as keyof typeof emails], passwordHash: 'hash', name: key,
      globalGroup: 'TEAM_MEMBER', theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', createdAt: now,
    })
  }
  const project = await persistence.projects.createProject(mutationContext, { name: 'Projeto', boardMode: 'SIMPLE' })
  projectId = project.id
  for (const userId of [userIds.actor, userIds.recipient, userIds.watcher]) {
    await persistence.projects.addProjectMember(context, projectId, { userId, role: 'MEMBER' })
  }
  const column = await persistence.projects.createColumn(context, projectId, { name: 'A fazer', baseStatus: 'NOT_STARTED' })
  const item = await persistence.unitOfWork.createItemWithRelations(mutationContext, { projectId, type: 'TASK', title: 'Card de teste', columnId: column.id })
  itemId = item.id
  await db.insert(schema.itemWatchers).values({ id: generateId(), tenantId, projectId, itemId, userId: userIds.watcher, createdAt: now })
  sqlite.query('DELETE FROM notification_events').run()
}

async function emit(eventKey: string, payload: Record<string, unknown>, actorId: string | null = userIds.actor) {
  counter += 1
  return persistence.notificationEvents.append(context, {
    projectId, eventKey, actorId, actorKind: actorId ? 'USER' : 'SYSTEM', itemId,
    itemTitleSnapshot: 'Card de teste', payload, occurredAt: new Date().toISOString(), idempotencyKey: `${eventKey}-${counter}`,
  })
}

function notificationRows() {
  return sqlite.query<{ user_id: string; reason_code: string }, [string]>(
    'SELECT user_id, reason_code FROM notifications WHERE tenant_id = ? ORDER BY user_id',
  ).all(tenantId)
}

describe('expansão de notificações', () => {
  test('menção gera notificação no sino e entrega imediata para o destinatário', async () => {
    await seed()
    await emit('mention.created', { mentionedEmail: emails.recipient })
    const result = await expandPendingNotificationEvents()
    expect(result).toMatchObject({ expanded: 1, failed: 0 })
    expect(notificationRows().map(row => row.user_id)).toEqual([userIds.recipient])
    const deliveries = sqlite.query<{ user_id: string; next_attempt_at: string }, [string]>('SELECT user_id, next_attempt_at FROM notification_deliveries WHERE tenant_id = ?').all(tenantId)
    expect(deliveries.map(row => row.user_id)).toEqual([userIds.recipient])
    const delay = Date.parse(deliveries[0]!.next_attempt_at) - Date.now()
    expect(delay).toBeGreaterThanOrEqual(0)
    expect(delay).toBeLessThanOrEqual(5 * 60_000)
  })

  test('link da notificação aponta para o foco do card', async () => {
    await seed()
    await emit('mention.created', { mentionedEmail: emails.recipient })
    await expandPendingNotificationEvents()
    const row = sqlite.query<{ link_url: string | null }, [string]>('SELECT link_url FROM notifications WHERE tenant_id = ? LIMIT 1').get(tenantId)
    expect(row?.link_url).toBe(`/projects/${projectId}/board?focus=${itemId}`)
  })

  test('autor da ação não recebe a própria notificação', async () => {
    await seed()
    await emit('mention.created', { mentionedEmail: emails.recipient }, userIds.recipient)
    await expandPendingNotificationEvents()
    expect(notificationRows()).toHaveLength(0)
  })

  test('atividade em card seguido notifica seguidores', async () => {
    await seed()
    await emit('card.followed.activity', { section: 'checklist' })
    await expandPendingNotificationEvents()
    expect(notificationRows().map(row => row.user_id)).toEqual([userIds.watcher])
  })

  test('prazo usa o novo padrão sem e-mail', async () => {
    await seed()
    await persistence.unitOfWork.updateItemWithRelations(mutationContext, projectId, itemId, { assigneeId: userIds.recipient })
    sqlite.query('DELETE FROM notifications').run()
    sqlite.query('DELETE FROM notification_deliveries').run()
    sqlite.query('DELETE FROM notification_events').run()
    await emit('card.due_soon', { assigneeId: userIds.recipient }, null)
    await expandPendingNotificationEvents()
    expect(notificationRows().map(row => row.user_id)).toEqual([userIds.recipient])
    expect(sqlite.query('SELECT id FROM notification_deliveries WHERE tenant_id = ?').all(tenantId)).toHaveLength(0)
  })

  test('sprint desligada por padrão não gera notificação nem entrega', async () => {
    await seed()
    await emit('sprint.started', { sprintName: 'Sprint 1' }, null)
    await expandPendingNotificationEvents()
    expect(notificationRows()).toHaveLength(0)
    expect(sqlite.query('SELECT id FROM notification_deliveries WHERE tenant_id = ?').all(tenantId)).toHaveLength(0)
  })

  test('escopo de sprint alterado notifica membros que ativaram o item', async () => {
    await seed()
    await db.insert(schema.userNotificationPreferences).values({
      id: generateId(), tenantId, userId: userIds.recipient, eventKey: 'sprint.scope_changed',
      enabled: true, emailEnabled: false, emailTiming: 'DIGEST', updatedAt: new Date().toISOString(),
    })
    await emit('sprint.scope_changed', { sprintId: 's-1', sprintName: 'Sprint 1', action: 'added' }, null)
    await expandPendingNotificationEvents()
    const rows = sqlite.query<{ user_id: string; title: string; body: string }, [string]>(
      'SELECT user_id, title, body FROM notifications WHERE tenant_id = ? ORDER BY user_id',
    ).all(tenantId)
    expect(rows.map(row => row.user_id)).toEqual([userIds.recipient])
    expect(rows[0]?.title).toBe('Escopo da sprint alterado')
    expect(rows[0]?.body).toContain('Card de teste')
    expect(rows[0]?.body).toContain('entrou na sprint “Sprint 1”')

    sqlite.query('DELETE FROM notifications').run()
    sqlite.query('DELETE FROM notification_events').run()
    await emit('sprint.scope_changed', { sprintId: 's-1', sprintName: 'Sprint 1', action: 'removed' }, null)
    await expandPendingNotificationEvents()
    const removed = sqlite.query<{ body: string }, [string]>('SELECT body FROM notifications WHERE tenant_id = ?').get(tenantId)
    expect(removed?.body).toContain('saiu da sprint “Sprint 1”')
  })

  test('entrada de membro gera sino sem e-mail por padrão', async () => {
    await seed()
    await emit('project.member_added', { userId: userIds.recipient }, null)
    await expandPendingNotificationEvents()
    expect(notificationRows().map(row => row.user_id)).toEqual([userIds.recipient])
    expect(sqlite.query('SELECT id FROM notification_deliveries WHERE tenant_id = ?').all(tenantId)).toHaveLength(0)
  })

  test('preferência explícita de e-mail em prazo vence o default', async () => {
    await seed()
    await persistence.unitOfWork.updateItemWithRelations(mutationContext, projectId, itemId, { assigneeId: userIds.recipient })
    sqlite.query('DELETE FROM notifications').run()
    sqlite.query('DELETE FROM notification_deliveries').run()
    sqlite.query('DELETE FROM notification_events').run()
    await db.insert(schema.userNotificationPreferences).values({
      id: generateId(), tenantId, userId: userIds.recipient, eventKey: 'card.due_soon',
      enabled: true, emailEnabled: true, emailTiming: 'IMMEDIATE', updatedAt: new Date().toISOString(),
    })
    await emit('card.due_soon', { assigneeId: userIds.recipient }, null)
    await expandPendingNotificationEvents()
    expect(sqlite.query<{ user_id: string }, [string]>('SELECT user_id FROM notification_deliveries WHERE tenant_id = ?').all(tenantId).map(row => row.user_id)).toEqual([userIds.recipient])
  })

  test('item obrigatório mantém sino mesmo com preferência desligada', async () => {
    await seed()
    await persistence.notifications.saveTenantSettings(context, { enabled: true })
    await db.insert(schema.notificationCatalogSettings).values({ tenantId, eventKey: 'mention.created', mandatory: true })
    await db.insert(schema.userNotificationPreferences).values({
      id: generateId(), tenantId, userId: userIds.recipient, eventKey: 'mention.created',
      enabled: false, emailEnabled: false, emailTiming: 'IMMEDIATE', updatedAt: new Date().toISOString(),
    })
    await emit('mention.created', { mentionedEmail: emails.recipient })
    await expandPendingNotificationEvents()
    expect(notificationRows().map(row => row.user_id)).toEqual([userIds.recipient])
  })

  test('preferência opcional desligada suprime a notificação', async () => {
    await seed()
    await db.insert(schema.userNotificationPreferences).values({
      id: generateId(), tenantId, userId: userIds.recipient, eventKey: 'mention.created',
      enabled: false, emailEnabled: false, emailTiming: 'IMMEDIATE', updatedAt: new Date().toISOString(),
    })
    await emit('mention.created', { mentionedEmail: emails.recipient })
    await expandPendingNotificationEvents()
    expect(notificationRows()).toHaveLength(0)
  })

  test('módulo desabilitado não cria notificação e marca o evento como expandido', async () => {
    await seed()
    await persistence.notifications.saveTenantSettings(context, { enabled: false })
    const event = await emit('mention.created', { mentionedEmail: emails.recipient })
    await expandPendingNotificationEvents()
    expect(notificationRows()).toHaveLength(0)
    const row = sqlite.query<{ status: string }, [string, string]>('SELECT status FROM notification_events WHERE tenant_id = ? AND id = ?').get(tenantId, event.id)
    expect(row?.status).toBe('EXPANDED')
  })

  test('reprocessar não duplica notificação nem entrega', async () => {
    await seed()
    const event = await emit('mention.created', { mentionedEmail: emails.recipient })
    await expandPendingNotificationEvents()
    sqlite.query("UPDATE notification_events SET status = 'PENDING' WHERE id = ?").run(event.id)
    await expandPendingNotificationEvents()
    expect(notificationRows()).toHaveLength(1)
    const deliveries = sqlite.query<{ count: number }, [string]>('SELECT COUNT(*) AS count FROM notification_deliveries WHERE tenant_id = ?').get(tenantId)
    expect(Number(deliveries?.count)).toBe(1)
  })

  test('comentário em card seguido inclui autor e resumo, e menção prevalece sobre acompanhamento', async () => {
    await seed()
    await emit('card.followed.comment', {
      commentId: 'c-1',
      commentAuthorName: 'Ana Autora',
      commentExcerpt: 'Podemos revisar?',
      mentionedUserIds: [],
      source: 'comment',
    })
    await expandPendingNotificationEvents()
    const rows = sqlite.query<{ user_id: string; body: string; payload_json: string }, [string]>(
      'SELECT user_id, body, payload_json FROM notifications WHERE tenant_id = ? ORDER BY user_id',
    ).all(tenantId)
    expect(rows.map(row => row.user_id)).toEqual([userIds.watcher])
    expect(rows[0]?.body).toContain('Ana Autora')
    expect(rows[0]?.body).toContain('Podemos revisar?')
    expect(JSON.parse(rows[0]!.payload_json)).toMatchObject({ commentId: 'c-1', commentAuthorName: 'Ana Autora' })

    sqlite.query('DELETE FROM notifications').run()
    sqlite.query('DELETE FROM notification_deliveries').run()
    sqlite.query('DELETE FROM notification_events').run()
    await emit('card.followed.comment', {
      commentId: 'c-2', commentAuthorName: 'Ana Autora', commentExcerpt: 'Oi', mentionedUserIds: [userIds.watcher], source: 'comment',
    })
    await expandPendingNotificationEvents()
    expect(notificationRows()).toHaveLength(0)

    // preferência desligada suprime acompanhamento de comentário
    await db.insert(schema.userNotificationPreferences).values({
      id: generateId(), tenantId, userId: userIds.watcher, eventKey: 'card.followed.comment',
      enabled: false, emailEnabled: false, emailTiming: 'IMMEDIATE', updatedAt: new Date().toISOString(),
    })
    await emit('card.followed.comment', {
      commentId: 'c-3', commentAuthorName: 'Ana Autora', commentExcerpt: 'Oi', mentionedUserIds: [], source: 'comment',
    })
    await expandPendingNotificationEvents()
    expect(notificationRows()).toHaveLength(0)
  })

  test('menção prefere mentionedUserId e mantém fallback legado por e-mail', async () => {
    await seed()
    await emit('mention.created', { mentionedUserId: userIds.recipient, mentionedEmail: 'ignorado@test.local' })
    await expandPendingNotificationEvents()
    expect(notificationRows().map(row => row.user_id)).toEqual([userIds.recipient])

    sqlite.query('DELETE FROM notifications').run()
    sqlite.query('DELETE FROM notification_deliveries').run()
    sqlite.query('DELETE FROM notification_events').run()
    await emit('mention.created', { mentionedEmail: emails.recipient })
    await expandPendingNotificationEvents()
    expect(notificationRows().map(row => row.user_id)).toEqual([userIds.recipient])
  })
})
