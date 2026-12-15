import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import { drizzle } from 'drizzle-orm/bun-sqlite'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'
import * as schema from './db/schema'
import { createSqlitePersistencePorts } from './db/sqlite/adapter'
import type { MutationContext } from './persistence/models'

const migrationsFolder = fileURLToPath(new URL('./db/migrations', import.meta.url))

function setup() {
  const sqlite = new Database(':memory:')
  const database = drizzle(sqlite, { schema })
  migrate(database, { migrationsFolder })
  sqlite.exec('PRAGMA foreign_keys = ON')
  const now = new Date().toISOString()
  sqlite.query('INSERT INTO tenants (id, name, slug, created_at) VALUES (?, ?, ?, ?)').run('tenant-n', 'Tenant N', 'tenant-n', now)
  return { sqlite, database, ports: createSqlitePersistencePorts(database, sqlite) }
}

function mutationContext(actorUserId: string | null): MutationContext {
  return {
    tenantId: 'tenant-n', actorUserId, actorKind: actorUserId ? 'USER' : 'SYSTEM',
    mutation: { origin: 'TEST', actorType: actorUserId ? 'HUMAN' : 'SYSTEM', actorSource: 'REST', actorLabel: null },
  }
}

function eventKeys(sqlite: Database): string[] {
  return sqlite.query<{ event_key: string }, []>('SELECT event_key FROM notification_events ORDER BY created_at, id').all().map(row => row.event_key)
}

describe('captura de notificações em mutações de item', () => {
  test('cria, atribui, move e arquiva gerando eventos duráveis', async () => {
    const { sqlite, database, ports } = setup()
    const context = mutationContext('user-actor')
    const now = new Date().toISOString()
    for (const id of ['user-actor', 'user-assignee', 'user-other', 'user-new']) {
      await database.insert(schema.users).values({
        id, tenantId: 'tenant-n', email: `${id}@test.local`, passwordHash: 'hash', name: id,
        globalGroup: 'TEAM_MEMBER', theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', createdAt: now,
      })
    }
    const project = await ports.projects.createProject(context, { name: 'Projeto N', boardMode: 'SIMPLE' })
    const column = await ports.projects.createColumn(context, project.id, { name: 'Fazendo', baseStatus: 'IN_PROGRESS' })

    const item = await ports.unitOfWork.createItemWithRelations(context, {
      projectId: project.id, type: 'TASK', title: 'Card notificado', assigneeId: 'user-assignee',
    })
    expect(eventKeys(sqlite)).toContain('card.assigned')

    sqlite.query('DELETE FROM notification_events').run()
    await ports.unitOfWork.updateItemWithRelations(context, project.id, item.id, { assigneeId: 'user-other' })
    expect(eventKeys(sqlite)).toContain('card.assigned')

    sqlite.query('DELETE FROM notification_events').run()
    ports.unitOfWork.moveItem(context, project.id, item.id, { id: column.id, name: column.name, baseStatus: column.baseStatus }, 'A fazer', 'IN_PROGRESS')
    expect(eventKeys(sqlite)).toContain('card.followed.activity')

    sqlite.query('DELETE FROM notification_events').run()
    ports.unitOfWork.archiveItemSubtree(context, project.id, item.id)
    expect(eventKeys(sqlite)).toContain('card.archived')
    const titles = sqlite.query<{ item_title_snapshot: string | null }, [string]>(
      'SELECT item_title_snapshot FROM notification_events WHERE event_key = ?',
    ).all('card.archived')
    expect(titles[0]?.item_title_snapshot).toBe('Card notificado')

    sqlite.query('DELETE FROM notification_events').run()
    await ports.checklists.createChecklist(context, project.id, item.id, 'Checklist de teste')
    expect(eventKeys(sqlite)).toContain('card.followed.activity')

    sqlite.query('DELETE FROM notification_events').run()
    await ports.itemLinks.create(context, project.id, item.id, { name: 'Documentação', url: 'https://example.com/doc' })
    expect(eventKeys(sqlite)).toContain('card.followed.activity')

    sqlite.query('DELETE FROM notification_events').run()
    await ports.projects.addProjectMember(context, project.id, { userId: 'user-new', role: 'MEMBER' })
    expect(eventKeys(sqlite)).toContain('project.member_added')

    sqlite.query('DELETE FROM notification_events').run()
    await ports.projects.updateProjectMember(context, project.id, 'user-new', { role: 'ADMIN' })
    expect(eventKeys(sqlite)).toContain('project.member_role_changed')

    sqlite.query('DELETE FROM notification_events').run()
    await ports.projects.removeProjectMember(context, project.id, 'user-new')
    expect(eventKeys(sqlite)).toContain('project.member_removed')

    sqlite.query('DELETE FROM notification_events').run()
    await ports.projects.addProjectMembers(context, project.id, [{ userId: 'user-other', role: 'MEMBER' }])
    expect(eventKeys(sqlite)).toContain('project.member_added')

    sqlite.query('DELETE FROM notification_events').run()
    const sprint = await ports.planning.createSprint(context, project.id, { name: 'Sprint 1', status: 'PROPOSED', startDate: '2026-12-01', endDate: '2026-12-15' })
    await ports.planning.addItemSprint(context, project.id, item.id, sprint.id)
    expect(eventKeys(sqlite)).toContain('sprint.scope_changed')
    await ports.planning.setItemSprints(context, project.id, item.id, [])
    expect(eventKeys(sqlite).filter(key => key === 'sprint.scope_changed')).toHaveLength(2)
    sqlite.query('DELETE FROM notification_events').run()
    await ports.planning.transitionSprint(context, project.id, sprint.id, 'OPEN')
    expect(eventKeys(sqlite)).toContain('sprint.started')
    sqlite.query('DELETE FROM notification_events').run()
    await ports.planning.transitionSprint(context, project.id, sprint.id, 'CLOSED')
    expect(eventKeys(sqlite)).toContain('sprint.finished')

    sqlite.query('DELETE FROM notification_events').run()
    await ports.unitOfWork.unarchiveItemSubtree(context, project.id, item.id)
    expect(eventKeys(sqlite)).toContain('card.followed.activity')
    sqlite.query('DELETE FROM notification_events').run()
    await ports.unitOfWork.releaseItem(context, project.id, item.id, 'Liberado')
    expect(eventKeys(sqlite)).toContain('card.unassigned')
    sqlite.query('DELETE FROM notification_events').run()
    await ports.unitOfWork.claimItem(context, project.id, item.id, 'user-other')
    expect(eventKeys(sqlite)).toContain('card.assigned')

    sqlite.query('DELETE FROM notification_events').run()
    await ports.projects.updateProject(context, project.id, { isArchived: true })
    expect(eventKeys(sqlite)).toContain('project.archived')

    sqlite.query('DELETE FROM notification_events').run()
    await ports.workLogs.createItemLog(context, project.id, item.id, { type: 'manual', activity: 'Oi @user-new@test.local, veja isto' })
    expect(eventKeys(sqlite)).toContain('card.followed.comment')
    expect(eventKeys(sqlite)).toContain('mention.created')

    sqlite.query('DELETE FROM notification_events').run()
    await ports.unitOfWork.updateItemWithRelations(context, project.id, item.id, { description: 'Falar com @user-new@test.local' })
    expect(eventKeys(sqlite)).toContain('mention.created')

    sqlite.close()
  })
})
