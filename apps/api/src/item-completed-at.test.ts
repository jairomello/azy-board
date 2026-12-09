import { beforeAll, describe, expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import { drizzle } from 'drizzle-orm/bun-sqlite'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

// Change concluidas-recentes: `completedAt` é mantido por trigger no banco, então
// qualquer caminho de escrita (move, PATCH, batch, arquivamento) grava a data de
// conclusão sem lembrar dela. Os testes travam o ciclo de vida pela API e o backfill
// da migration 0060.
process.env.DATABASE_URL = ':memory:'
process.env.TRUST_PROXY = 'true'
process.env.LOGIN_PROGRESSIVE_DELAY_MS = '0'

const { app } = await import('./index')
const { db } = await import('./db/index')
const schema = await import('./db/schema')
const { signJwt } = await import('./services/auth')
const { generateId } = await import('./utils/id')

const migrationsFolder = fileURLToPath(new URL('./db/migrations', import.meta.url))
await migrate(db, { migrationsFolder })

type Json = Record<string, unknown>
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

async function call(session: string, method: string, path: string, body?: unknown) {
  const response = await app.fetch(new Request(`http://test.local/api${path}`, {
    method,
    headers: { cookie: `session=${session}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }))
  const text = await response.text()
  return { status: response.status, data: (text ? JSON.parse(text) : null) as Json }
}

describe('completedAt — data de conclusão mantida pelo banco', () => {
  let session: string
  let projectId: string
  let storyId: string
  let doneColumnId: string
  let progressColumnId: string

  async function createTask(title: string) {
    const created = await call(session, 'POST', `/projects/${projectId}/items`, { title, type: 'TASK', parentId: storyId })
    expect(created.status).toBe(201)
    return created.data.id as string
  }

  async function completedAt(itemId: string) {
    const item = await call(session, 'GET', `/projects/${projectId}/items/${itemId}`)
    expect(item.status).toBe(200)
    return item.data.completedAt as string | null
  }

  beforeAll(async () => {
    const now = new Date().toISOString()
    const tenantId = generateId()
    await db.insert(schema.tenants).values({ id: tenantId, name: 'Tenant Conclusão', slug: `cc-${tenantId}`, createdAt: now })
    const userId = generateId()
    await db.insert(schema.users).values({
      id: userId, tenantId, email: 'conclusao@test.local', passwordHash: 'x', name: 'Pessoa Teste',
      theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', globalGroup: 'ADMIN', createdAt: now,
    })
    session = await signJwt({ sub: userId, tenantId, email: 'conclusao@test.local', role: 'user' })
    const project = await call(session, 'POST', '/projects', { name: 'Projeto Conclusão', boardMode: 'HIERARCHICAL' })
    projectId = project.data.id as string
    const module = await call(session, 'POST', `/projects/${projectId}/modules`, { name: 'Módulo' })
    const epic = await call(session, 'POST', `/projects/${projectId}/items`, { title: 'Épico', type: 'EPIC', moduleId: module.data.id })
    const story = await call(session, 'POST', `/projects/${projectId}/items`, { title: 'História', type: 'STORY', parentId: epic.data.id })
    storyId = story.data.id as string
    const columns = await call(session, 'GET', `/projects/${projectId}/columns`)
    const list = columns.data as unknown as Array<{ id: string; baseStatus: string }>
    doneColumnId = list.find(column => column.baseStatus === 'DONE')!.id
    progressColumnId = list.find(column => column.baseStatus === 'IN_PROGRESS')!.id
  })

  test('item fora de DONE não tem data de conclusão', async () => {
    const id = await createTask('Ainda não concluída')
    expect(await completedAt(id)).toBeNull()
  })

  test('mover para DONE grava a data; sair de DONE limpa', async () => {
    const id = await createTask('Vai e volta')
    const before = new Date().toISOString()
    expect((await call(session, 'PATCH', `/projects/${projectId}/items/${id}/move`, { columnId: doneColumnId })).status).toBe(200)
    const stamped = await completedAt(id)
    expect(stamped).toMatch(ISO_UTC)
    expect(stamped! >= before.slice(0, 19)).toBe(true)

    expect((await call(session, 'PATCH', `/projects/${projectId}/items/${id}/move`, { columnId: progressColumnId })).status).toBe(200)
    expect(await completedAt(id)).toBeNull()
  })

  test('reconcluir grava uma data nova, não a anterior', async () => {
    const id = await createTask('Reaberta')
    await call(session, 'PATCH', `/projects/${projectId}/items/${id}/move`, { columnId: doneColumnId })
    const first = await completedAt(id)
    await call(session, 'PATCH', `/projects/${projectId}/items/${id}/move`, { columnId: progressColumnId })
    await Bun.sleep(5)
    await call(session, 'PATCH', `/projects/${projectId}/items/${id}/move`, { columnId: doneColumnId })
    const second = await completedAt(id)
    expect(second).toMatch(ISO_UTC)
    expect(second! > first!).toBe(true)
  })

  test('PATCH de status também grava a data (qualquer caminho de escrita)', async () => {
    const id = await createTask('Concluída pelo PATCH')
    expect((await call(session, 'PATCH', `/projects/${projectId}/items/${id}`, { status: 'DONE' })).status).toBe(200)
    expect(await completedAt(id)).toMatch(ISO_UTC)
  })

  test('editar um card concluído não muda a data de conclusão', async () => {
    const id = await createTask('Editada depois')
    await call(session, 'PATCH', `/projects/${projectId}/items/${id}/move`, { columnId: doneColumnId })
    const stamped = await completedAt(id)
    await Bun.sleep(5)
    expect((await call(session, 'PATCH', `/projects/${projectId}/items/${id}`, { title: 'Editada depois (novo título)' })).status).toBe(200)
    expect(await completedAt(id)).toBe(stamped)
  })

  test('arquivar preserva e restaurar devolve a mesma data', async () => {
    const id = await createTask('Arquivada concluída')
    await call(session, 'PATCH', `/projects/${projectId}/items/${id}/move`, { columnId: doneColumnId })
    const stamped = await completedAt(id)
    expect((await call(session, 'POST', `/projects/${projectId}/items/${id}/archive`, { confirm: true })).status).toBe(200)
    await Bun.sleep(5)
    expect((await call(session, 'POST', `/projects/${projectId}/items/${id}/unarchive`)).status).toBe(200)
    expect(await completedAt(id)).toBe(stamped)
  })

  test('listagem expõe completedAt, inclusive na projeção `fields`', async () => {
    const id = await createTask('Na listagem')
    await call(session, 'PATCH', `/projects/${projectId}/items/${id}/move`, { columnId: doneColumnId })
    const listed = await call(session, 'GET', `/projects/${projectId}/items?fields=id,completedAt&limit=100`)
    expect(listed.status).toBe(200)
    const rows = (Array.isArray(listed.data) ? listed.data : (listed.data.data as unknown[])) as Array<{ id: string; completedAt?: string | null }>
    expect(rows.find(row => row.id === id)?.completedAt).toMatch(ISO_UTC)
  })
})

describe('migration 0060 — backfill e triggers', () => {
  test('backfill usa o último evento para DONE, depois a data realizada e por fim updated_at', async () => {
    const sqlite = new Database(':memory:')
    const database = drizzle(sqlite, { schema })
    const pre = `/tmp/azyboard-migrations-${crypto.randomUUID()}`
    await mkdir(`${pre}/meta`, { recursive: true })
    const journal = JSON.parse(await Bun.file(`${migrationsFolder}/meta/_journal.json`).text()) as { entries: Array<{ tag: string }> }
    // Para antes da 0060 (o migrator do drizzle só aplica o que vem depois da última aplicada).
    const before = journal.entries.slice(0, journal.entries.findIndex(entry => entry.tag === '0060_item_completed_at'))
    for (const entry of before) await Bun.write(`${pre}/${entry.tag}.sql`, await Bun.file(`${migrationsFolder}/${entry.tag}.sql`).text())
    await Bun.write(`${pre}/meta/_journal.json`, JSON.stringify({ ...journal, entries: before }))
    migrate(database, { migrationsFolder: pre })

    const now = '2026-12-01T10:00:00.000Z'
    sqlite.query('INSERT INTO tenants (id, name, slug, created_at) VALUES (?, ?, ?, ?)').run('t', 'T', 't', now)
    sqlite.query('INSERT INTO projects (id, tenant_id, name, created_at) VALUES (?, ?, ?, ?)').run('p', 't', 'P', now)
    const insertItem = sqlite.query(`INSERT INTO items (id, tenant_id, project_id, type, title, status, status_before_archive, actual_due_date, updated_at, created_at)
      VALUES (?, 't', 'p', 'TASK', ?, ?, ?, ?, ?, ?)`)
    insertItem.run('com-evento', 'Com evento', 'DONE', null, '2026-11-20', '2026-12-05T09:00:00.000Z', now)
    insertItem.run('com-data-real', 'Com data real', 'DONE', null, '2026-11-18', '2026-12-05T09:00:00.000Z', now)
    insertItem.run('so-updated', 'Só updated', 'DONE', null, null, '2026-12-04T08:00:00.000Z', now)
    insertItem.run('arquivada', 'Arquivada concluída', 'ARCHIVED', 'DONE', null, '2026-12-03T08:00:00.000Z', now)
    insertItem.run('aberta', 'Aberta', 'IN_PROGRESS', null, null, '2026-12-06T08:00:00.000Z', now)
    const event = sqlite.query(`INSERT INTO item_events (id, tenant_id, project_id, item_id, event_type, occurred_at, sequence, actor_id, origin, correlation_id, before_snapshot, after_snapshot)
      VALUES (?, 't', 'p', 'com-evento', 'STATUS_CHANGED', ?, ?, 'SYSTEM', 'TEST', ?, ?, ?)`)
    event.run('e1', '2026-11-10T10:00:00.000Z', 1, 'c1', '{"status":"IN_PROGRESS"}', '{"status":"DONE"}')
    event.run('e2', '2026-11-11T10:00:00.000Z', 2, 'c2', '{"status":"DONE"}', '{"status":"IN_PROGRESS"}')
    event.run('e3', '2026-11-12T15:30:00.000Z', 3, 'c3', '{"status":"IN_PROGRESS"}', '{"status":"DONE"}')

    migrate(database, { migrationsFolder })
    const value = (id: string) => (sqlite.query('SELECT completed_at AS v FROM items WHERE id = ?').get(id) as { v: string | null }).v
    expect(value('com-evento')).toBe('2026-11-12T15:30:00.000Z')
    expect(value('com-data-real')).toBe('2026-11-18T12:00:00.000Z')
    expect(value('so-updated')).toBe('2026-12-04T08:00:00.000Z')
    expect(value('arquivada')).toBe('2026-12-03T08:00:00.000Z')
    expect(value('aberta')).toBeNull()
    sqlite.close()
  })

  test('triggers existem depois de todas as migrations (recriar a tabela items os descarta)', () => {
    const sqlite = new Database(':memory:')
    migrate(drizzle(sqlite, { schema }), { migrationsFolder })
    const triggers = (sqlite.query("SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'items'").all() as Array<{ name: string }>).map(row => row.name)
    expect(triggers).toEqual(expect.arrayContaining(['items_completed_at_insert', 'items_completed_at_status']))

    sqlite.query('INSERT INTO tenants (id, name, slug) VALUES (?, ?, ?)').run('t', 'T', 't')
    sqlite.query('INSERT INTO projects (id, tenant_id, name) VALUES (?, ?, ?)').run('p', 't', 'P')
    sqlite.query("INSERT INTO items (id, tenant_id, project_id, type, title, status) VALUES ('nasce-concluida', 't', 'p', 'TASK', 'X', 'DONE')").run()
    const row = sqlite.query("SELECT completed_at AS v FROM items WHERE id = 'nasce-concluida'").get() as { v: string | null }
    expect(row.v).toMatch(ISO_UTC)
    sqlite.close()
  })
})
