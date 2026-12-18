import { fileURLToPath } from 'node:url'

import { describe, expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import { drizzle } from 'drizzle-orm/bun-sqlite'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'
import * as schema from './schema'
import { eq } from 'drizzle-orm'
import { mkdir } from 'node:fs/promises'

describe('migration de outbox de limpeza de storage (Item 12)', () => {
  const migrationsFolder = fileURLToPath(new URL('./migrations', import.meta.url))

  test('aplica em base vazia, é idempotente e mantém foreign_key_check limpo', () => {
    const sqlite = new Database(':memory:')
    const database = drizzle(sqlite, { schema })
    migrate(database, { migrationsFolder })
    migrate(database, { migrationsFolder })
    const tables = sqlite.query("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>
    expect(tables.map(table => table.name)).toContain('storage_cleanup_jobs')
    expect(tables.map(table => table.name)).toContain('item_links')
    expect((sqlite.query("PRAGMA index_list('item_links')").all() as Array<{ name: string }>).map(index => index.name)).toContain('item_links_tenant_project_item_idx')
    // Base vazia, base recém-migrada e associação típica preservadas
    expect((sqlite.query('SELECT COUNT(*) AS count FROM storage_cleanup_jobs').get() as { count: number }).count).toBe(0)
    expect(sqlite.query('PRAGMA foreign_key_check').all()).toEqual([])
    expect((sqlite.query("PRAGMA index_list('storage_cleanup_jobs')").all() as Array<{ name: string; unique: number }>)
      .some(index => index.name === 'storage_cleanup_pending_path_unique' && index.unique === 1)).toBe(true)
    sqlite.close()
  })

  test('migra base com dados legados preservando contagens e constraints', async () => {
    const sqlite = new Database(':memory:')
    const database = drizzle(sqlite, { schema })
    const pre = `/tmp/azyboard-migrations-${crypto.randomUUID()}`
    await mkdir(`${pre}/meta`, { recursive: true })
    const source = fileURLToPath(new URL('./migrations', import.meta.url))
    const journal = JSON.parse(await Bun.file(`${source}/meta/_journal.json`).text()) as { version: string; dialect: string; entries: Array<{ tag: string }> }
    // Mantém as migrations posteriores (0024+) aplicadas para que o schema do
    // Drizzle atual case com a base; apenas a 0023 é reaplicada no migrate final.
    const upTo = journal.entries.filter(entry => !entry.tag.startsWith('0023')).map(entry => entry.tag + '.sql')
    for (const file of upTo) await Bun.write(`${pre}/${file}`, await Bun.file(`${source}/${file}`).text())
    await Bun.write(`${pre}/meta/_journal.json`, JSON.stringify({ ...journal, entries: journal.entries.filter(entry => !entry.tag.startsWith('0023')) }))
    migrate(database, { migrationsFolder: pre })

    const now = new Date().toISOString()
    // Base legada populada: tenant + resto mínimo exigido pelas FKs
    await database.insert(schema.tenants).values({ id: 'legacy-tenant', name: 'Legacy', slug: 'legacy', createdAt: now })
    await database.insert(schema.projects).values({ id: 'legacy-project', tenantId: 'legacy-tenant', name: 'Legacy', createdAt: now })

    migrate(database, { migrationsFolder: source })
    expect((await database.select().from(schema.projects)).filter(row => row.id === 'legacy-project')).toHaveLength(1)
    expect(sqlite.query('PRAGMA foreign_key_check').all()).toEqual([])
    sqlite.close()
  })
})

describe('migration de rollup diário do dashboard (Item 13)', () => {
  const migrationsFolder = fileURLToPath(new URL('./migrations', import.meta.url))

  test('aplica em base vazia e idempotente com foreign_key_check limpo', () => {
    const sqlite = new Database(':memory:')
    const database = drizzle(sqlite, { schema })
    migrate(database, { migrationsFolder })
    migrate(database, { migrationsFolder })
    const tables = sqlite.query("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>
    expect(tables.map(table => table.name)).toContain('project_metrics_daily')
    expect(tables.map(table => table.name)).toContain('project_analytics_dimension_state')
    expect(tables.map(table => table.name)).toContain('project_analytics_dimension_snapshots')
    expect(tables.map(table => table.name)).toContain('project_analytics_dimension_meta')
    expect(tables.map(table => table.name)).toContain('planning_gap_snapshots')
    expect((sqlite.query('SELECT COUNT(*) AS count FROM project_metrics_daily').get() as { count: number }).count).toBe(0)
    const indexes = sqlite.query("SELECT name FROM sqlite_master WHERE type = 'index'").all() as Array<{ name: string }>
    expect(indexes.map(index => index.name)).toContain('item_events_item_occurrence_idx')
    expect(indexes.map(index => index.name)).toContain('item_events_transition_lookup_idx')
    expect(indexes.map(index => index.name)).toContain('item_logs_tenant_created_idx')
    expect(indexes.map(index => index.name)).toContain('items_tenant_project_parent_idx')
    const eventIndex = sqlite.query("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = 'item_events_tenant_project_date_idx'").get() as { sql: string }
    const hoursIndex = sqlite.query("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = 'item_logs_tenant_created_idx'").get() as { sql: string }
    expect(eventIndex.sql).toContain('(tenant_id, project_id, occurred_at, sequence, id)')
    expect(hoursIndex.sql).toContain('(tenant_id, type, created_at, id)')
    const transitionIndex = sqlite.query("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = 'item_events_transition_lookup_idx'").get() as { sql: string }
    expect(transitionIndex.sql).toContain('(tenant_id, project_id, item_id, event_type, occurred_at DESC, sequence DESC, id DESC)')
    expect(sqlite.query('PRAGMA foreign_key_check').all()).toEqual([])
    sqlite.close()
  })

  test('preserva dados legados e aceita rollup populado', async () => {
    const sqlite = new Database(':memory:')
    const database = drizzle(sqlite, { schema })
    await migrate(database, { migrationsFolder })
    // Base "legada" populada: cobertura + eventos existentes devem conviver com o rollup
    const now = new Date().toISOString()
    await database.insert(schema.tenants).values({ id: 'roll-tenant', name: 'Roll', slug: 'roll', createdAt: now })
    await database.insert(schema.projects).values({ id: 'roll-project', tenantId: 'roll-tenant', name: 'Roll', createdAt: now })
    await database.insert(schema.projectAnalyticsCoverage).values({ projectId: 'roll-project', tenantId: 'roll-tenant', coverageStartedAt: '2026-01-05T00:00:00.000Z', createdAt: now })
    await database.insert(schema.projectMetricsDaily).values({ tenantId: 'roll-tenant', projectId: 'roll-project', metricDate: '2026-01-05', total: 2, done: 1, points: 8, donePoints: 5 })
    await migrate(database, { migrationsFolder })
    expect((await database.select().from(schema.projectMetricsDaily)).map(row => row.metricDate)).toContain('2026-01-05')
    expect(sqlite.query('PRAGMA foreign_key_check').all()).toEqual([])
    sqlite.close()
  })
})

describe('migração das configurações de modelo do Azy Agent', () => {
  test('preserva a configuração singleton como primeiro modelo elegível', async () => {
    const sqlite = new Database(':memory:')
    const database = drizzle(sqlite, { schema })
    const source = fileURLToPath(new URL('./migrations', import.meta.url))
    const fullJournal = JSON.parse(await Bun.file(`${source}/meta/_journal.json`).text()) as { version: string; dialect: string; entries: Array<{ idx: number; tag: string }> }
    const priorEntries = fullJournal.entries.filter(entry => entry.idx <= 32)
    const pre = `/tmp/azyboard-assistant-model-migration-${crypto.randomUUID()}`
    await mkdir(`${pre}/meta`, { recursive: true })
    for (const entry of priorEntries) await Bun.write(`${pre}/${entry.tag}.sql`, await Bun.file(`${source}/${entry.tag}.sql`).text())
    await Bun.write(`${pre}/meta/_journal.json`, JSON.stringify({ ...fullJournal, entries: priorEntries }))
    migrate(database, { migrationsFolder: pre })

    const now = new Date().toISOString()
    await database.insert(schema.tenants).values({ id: 'model-tenant', name: 'Models', slug: 'models', createdAt: now })
    // Insere o usuário com as colunas disponíveis na base legada (nível 0032);
    // o schema atual teria external_idp/external_subject, ausentes aqui.
    sqlite.query('INSERT INTO users (id, tenant_id, email, password_hash, name, global_group, theme, light_shell_theme, language, auto_theme_by_time, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)')
      .run('model-root', 'model-tenant', 'model-root@test.local', 'hash', 'Root', 'ROOT', 'light', 'petroleum', 'pt-BR', now)
    await database.insert(schema.assistantCredentials).values({
      id: 'model-credential', tenantId: 'model-tenant', provider: 'OPENROUTER', credentialMode: 'API_KEY',
      ciphertext: 'encrypted-value', ciphertextVersion: 1, keyPrefix: 'sk-model...', scopesJson: '[]', revokedAt: null,
      createdBy: 'model-root', createdAt: now,
    })
    await database.insert(schema.assistantSettings).values({
      tenantId: 'model-tenant', enabled: true, provider: 'OPENROUTER', model: 'anthropic/claude-sonnet-4',
      credentialMode: 'API_KEY', credentialId: 'model-credential', validationStatus: 'VALID', validatedAt: now, updatedAt: now,
    })

    migrate(database, { migrationsFolder: source })
    const models = await database.select().from(schema.assistantModelConfigs).where(eq(schema.assistantModelConfigs.tenantId, 'model-tenant'))
    expect(models).toHaveLength(1)
    expect(models[0]).toMatchObject({
      tenantId: 'model-tenant', provider: 'OPENROUTER', model: 'anthropic/claude-sonnet-4',
      credentialId: 'model-credential', position: 0, enabled: true, validationStatus: 'VALID', validatedAt: now,
    })
    expect(sqlite.query('PRAGMA foreign_key_check').all()).toEqual([])
    sqlite.close()
  })
})

describe('migration de analytics', () => {
  test('é idempotente em base vazia e cria índices aditivos', async () => {
    const sqlite = new Database(':memory:')
    const database = drizzle(sqlite, { schema })
    const migrationsFolder = fileURLToPath(new URL('./migrations', import.meta.url))
    await migrate(database, { migrationsFolder })
    await migrate(database, { migrationsFolder })
    const tables = sqlite.query("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>
    expect(tables.map(table => table.name)).toContain('item_events')
    expect(tables.map(table => table.name)).toContain('sprint_cycles')
    expect(tables.map(table => table.name)).toContain('assistant_settings')
    expect(tables.map(table => table.name)).toContain('assistant_runs')
    expect((sqlite.query("SELECT COUNT(*) AS count FROM assistant_credentials").get() as { count: number }).count).toBe(0)
    expect((sqlite.query("SELECT COUNT(*) AS count FROM assistant_conversations").get() as { count: number }).count).toBe(0)
    const indexes = sqlite.query("SELECT name FROM sqlite_master WHERE type = 'index'").all() as Array<{ name: string }>
    expect(indexes.map(index => index.name)).toContain('item_sprints_item_sprint_unique')
    expect(indexes.map(index => index.name)).toContain('assistant_runs_tenant_user_idempotency_unique')
    sqlite.close()
  })

  test('migra base atual, deduplica associações e só cria ciclo para sprint aberta', async () => {
    const sqlite = new Database(':memory:')
    const database = drizzle(sqlite, { schema })
    const source = fileURLToPath(new URL('./migrations', import.meta.url))
    const pre = `/tmp/azyboard-migrations-${crypto.randomUUID()}`
    await mkdir(`${pre}/meta`, { recursive: true })
    const prior = ['0000_unified-item-model.sql', '0001_card-checklists.sql', '0002_card-modal-enhancements.sql', '0003_modules-and-versions.sql', '0004_slippery_absorbing_man.sql', '0005_careful_catseye.sql', '0006_simple-board-mode.sql', '0007_api-key-lifecycle.sql', '0008_idempotency.sql', '0009_user-global-group.sql', '0010_sprint-lifecycle.sql']
    for (const file of prior) await Bun.write(`${pre}/${file}`, await Bun.file(`${source}/${file}`).text())
    const journal = JSON.parse(await Bun.file(`${source}/meta/_journal.json`).text()) as { version: string; dialect: string; entries: unknown[] }
    await Bun.write(`${pre}/meta/_journal.json`, JSON.stringify({ ...journal, entries: journal.entries.slice(0, 11) }))
    await migrate(database, { migrationsFolder: pre })

    const now = new Date().toISOString(); const tenantId = 'migration-tenant'; const projectId = 'migration-project'; const emptyProjectId = 'migration-empty'; const openSprintId = 'migration-open'; const closedSprintId = 'migration-closed'; const itemId = 'migration-item'
    await database.insert(schema.tenants).values({ id: tenantId, name: 'Migration tenant', slug: tenantId, createdAt: now })
    // [DB-SWAP] A base legada (migrações 0000-0010) ainda não possui is_restricted/is_hidden,
    // por isso a inserção é feita em SQL puro: o schema atual já reflete as colunas novas.
    const insertLegacyProject = sqlite.query('INSERT INTO projects (id, tenant_id, name, description, board_mode, simple_story_id, manager_user_id, created_at) VALUES (?, ?, ?, NULL, ?, NULL, NULL, ?)')
    insertLegacyProject.run(projectId, tenantId, 'Current', 'HIERARCHICAL', now)
    insertLegacyProject.run(emptyProjectId, tenantId, 'Empty', 'HIERARCHICAL', now)
    await database.insert(schema.sprints).values([{ id: openSprintId, tenantId, projectId, name: 'Open', status: 'OPEN', startDate: '2026-01-01', endDate: '2026-01-14', createdAt: now }, { id: closedSprintId, tenantId, projectId, name: 'Closed', status: 'CLOSED', startDate: '2026-01-15', endDate: '2026-01-28', createdAt: now }])
    // Simula uma linha criada antes da migration 0020, quando sequence_code ainda não existia.
    sqlite.query('INSERT INTO items (id, tenant_id, project_id, type, parent_id, module_id, title, ancestry_path, status, priority, points, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(itemId, tenantId, projectId, 'TASK', null, null, 'Legacy item', '[]', 'IN_PROGRESS', 'MEDIUM', 3, 0, now, now)
    // Inserção legada (migrações 0000-0010): a tabela ainda não possui tenant_id,
    // por isso usa SQL puro; as duplicatas exercitam a deduplicação da migration 0011.
    const insertLegacyItemSprint = sqlite.query('INSERT INTO item_sprints (item_id, sprint_id) VALUES (?, ?)')
    insertLegacyItemSprint.run(itemId, openSprintId)
    insertLegacyItemSprint.run(itemId, openSprintId)

    await migrate(database, { migrationsFolder: source })
    expect((await database.select().from(schema.itemSprints).where(eq(schema.itemSprints.itemId, itemId)))).toHaveLength(1)
    expect((await database.select().from(schema.projectAnalyticsCoverage)).map(row => row.projectId).sort()).toEqual([emptyProjectId, projectId].sort())
    expect((await database.select().from(schema.itemEvents)).filter(row => row.projectId === emptyProjectId && row.itemId === null)).toHaveLength(1)
    expect((await database.select().from(schema.sprintCycles)).filter(row => row.sprintId === openSprintId)).toHaveLength(1)
    expect((await database.select().from(schema.sprintCycles)).filter(row => row.sprintId === closedSprintId)).toHaveLength(0)
    expect((await database.select().from(schema.sprintCycleItems)).filter(row => row.itemId === itemId)).toHaveLength(1)
    sqlite.close()
  })
})

describe('migration de foto de perfil (Card T2)', () => {
  const migrationsFolder = fileURLToPath(new URL('./migrations', import.meta.url))

  test('cria user_avatars com FKs compostas e foreign_key_check limpo', () => {
    const sqlite = new Database(':memory:')
    const database = drizzle(sqlite, { schema })
    migrate(database, { migrationsFolder })
    migrate(database, { migrationsFolder })

    const tables = sqlite.query("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>
    expect(tables.map(table => table.name)).toContain('user_avatars')

    const fks = sqlite.query("PRAGMA foreign_key_list('user_avatars')").all() as Array<{ table: string; from: string }>
    expect(fks.some(fk => fk.table === 'users' && fk.from === 'user_id')).toBe(true)
    expect(sqlite.query('PRAGMA foreign_key_check').all()).toEqual([])
    sqlite.close()
  })
})

describe('migration de checklists detalhados (Card T5)', () => {
  const migrationsFolder = fileURLToPath(new URL('./migrations', import.meta.url))

  test('cria advanced_checklists e os campos avançados com foreign_key_check limpo', () => {
    const sqlite = new Database(':memory:')
    const database = drizzle(sqlite, { schema })
    migrate(database, { migrationsFolder })
    migrate(database, { migrationsFolder })

    const projectColumns = sqlite.query("PRAGMA table_info('projects')").all() as Array<{ name: string }>
    expect(projectColumns.map(column => column.name)).toContain('advanced_checklists')
    const itemColumns = sqlite.query("PRAGMA table_info('checklist_items')").all() as Array<{ name: string }>
    for (const name of ['due_date', 'assignee_id', 'description']) expect(itemColumns.map(column => column.name)).toContain(name)
    const fks = sqlite.query("PRAGMA foreign_key_list('checklist_items')").all() as Array<{ from: string; table: string }>
    expect(fks.some(fk => fk.table === 'users' && fk.from === 'assignee_id')).toBe(true)
    expect(sqlite.query('PRAGMA foreign_key_check').all()).toEqual([])
    sqlite.close()
  })

  test('preserva itens de checklist existentes no rebuild', async () => {
    const sqlite = new Database(':memory:')
    const database = drizzle(sqlite, { schema })
    const source = fileURLToPath(new URL('./migrations', import.meta.url))
    const pre = `/tmp/azyboard-t5-${crypto.randomUUID()}`
    await mkdir(`${pre}/meta`, { recursive: true })
    const journal = JSON.parse(await Bun.file(`${source}/meta/_journal.json`).text()) as { version: string; dialect: string; entries: Array<{ tag: string; idx: number }> }
    const beforeT5 = journal.entries.filter(entry => entry.idx < 27)
    const upTo = beforeT5.map(entry => entry.tag + '.sql')
    for (const file of upTo) await Bun.write(`${pre}/${file}`, await Bun.file(`${source}/${file}`).text())
    await Bun.write(`${pre}/meta/_journal.json`, JSON.stringify({ ...journal, entries: beforeT5 }))
    migrate(database, { migrationsFolder: pre })

    const now = new Date().toISOString()
    await database.insert(schema.tenants).values({ id: 't5-tenant', name: 'T5', slug: 't5', createdAt: now })
    // Base legada (antes da 0027): projects ainda não possui advanced_checklists e
    // checklist_items ainda não possui due_date/assignee_id/description — SQL puro.
    sqlite.query("INSERT INTO projects (id, tenant_id, name, board_mode, is_restricted, is_hidden, created_at) VALUES ('t5-project', 't5-tenant', 'T5', 'HIERARCHICAL', 0, 0, ?)").run(now)
    // Base legada (antes da 0027): items ainda não possui icon/color (Card T14) — SQL puro.
    sqlite.query("INSERT INTO items (id, tenant_id, project_id, type, ancestry_path, title, status, priority, position, created_at, updated_at) VALUES ('t5-item', 't5-tenant', 't5-project', 'TASK', '[]', 'Card', 'NOT_STARTED', 'MEDIUM', 0, ?, ?)").run(now, now)
    await database.insert(schema.checklists).values({ id: 't5-cl', tenantId: 't5-tenant', itemId: 't5-item', name: 'CL', position: 0, createdAt: now })
    sqlite.query("INSERT INTO checklist_items (id, tenant_id, checklist_id, text, checked, position) VALUES ('t5-ci', 't5-tenant', 't5-cl', 'Passo legado', 1, 0)").run()

    migrate(database, { migrationsFolder: source })
    const preserved = await database.select().from(schema.checklistItems)
    expect(preserved).toHaveLength(1)
    expect(preserved[0]).toMatchObject({ id: 't5-ci', text: 'Passo legado', checked: true, dueDate: null, assigneeId: null, description: null })
    expect(sqlite.query('PRAGMA foreign_key_check').all()).toEqual([])
    sqlite.close()
  })
})

describe('migration de identidade global de e-mail (Item 29)', () => {
  const migrationsFolder = fileURLToPath(new URL('./migrations', import.meta.url))

  test('aplica em base vazia, é idempotente e cria o índice global', () => {
    const sqlite = new Database(':memory:')
    const database = drizzle(sqlite, { schema })
    migrate(database, { migrationsFolder })
    migrate(database, { migrationsFolder })
    const indexes = sqlite.query("PRAGMA index_list('users')").all() as Array<{ name: string; unique: number }>
    expect(indexes.some(index => index.name === 'users_email_unique' && index.unique === 1)).toBe(true)
    expect(indexes.some(index => index.name === 'users_tenant_email_unique')).toBe(false)
    expect(sqlite.query('PRAGMA foreign_key_check').all()).toEqual([])
    sqlite.close()
  })

  test('saneia e-mails duplicados entre tenants antes de criar a unicidade global', async () => {
    const sqlite = new Database(':memory:')
    const database = drizzle(sqlite, { schema })
    const source = fileURLToPath(new URL('./migrations', import.meta.url))
    const pre = `/tmp/azyboard-item29-${crypto.randomUUID()}`
    await mkdir(`${pre}/meta`, { recursive: true })
    const journal = JSON.parse(await Bun.file(`${source}/meta/_journal.json`).text()) as { version: string; dialect: string; entries: Array<{ tag: string; idx: number }> }
    const before0028 = journal.entries.filter(entry => entry.idx < 28)
    const upTo = before0028.map(entry => entry.tag + '.sql')
    for (const file of upTo) await Bun.write(`${pre}/${file}`, await Bun.file(`${source}/${file}`).text())
    await Bun.write(`${pre}/meta/_journal.json`, JSON.stringify({ ...journal, entries: before0028 }))
    migrate(database, { migrationsFolder: pre })

    const now = new Date().toISOString()
    await database.insert(schema.tenants).values([
      { id: 'gid-a', name: 'A', slug: 'gid-a', createdAt: now },
      { id: 'gid-b', name: 'B', slug: 'gid-b', createdAt: now },
    ])
    // Base legada (antes da 0028): o mesmo e-mail em tenants diferentes era aceito.
    // Insere via SQL cru com as colunas do nível 0027 — o schema atual também
    // carrega external_idp/external_subject, ausentes nessa base legada.
    sqlite.query('INSERT INTO users (id, tenant_id, email, password_hash, name, global_group, theme, light_shell_theme, language, auto_theme_by_time, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)')
      .run('gid-u1', 'gid-a', 'Dup@Example.com', 'h', 'U', 'TEAM_MEMBER', 'light', 'petroleum', 'pt-BR', now)
    sqlite.query('INSERT INTO users (id, tenant_id, email, password_hash, name, global_group, theme, light_shell_theme, language, auto_theme_by_time, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)')
      .run('gid-u2', 'gid-b', 'dup@example.com', 'h', 'U', 'TEAM_MEMBER', 'light', 'petroleum', 'pt-BR', now)

    migrate(database, { migrationsFolder: source })
    const persisted = await database.select().from(schema.users)
    expect(persisted).toHaveLength(2)
    expect(persisted.filter(user => user.email === 'dup@example.com')).toHaveLength(1)
    expect(persisted.some(user => user.email.startsWith('dup@example.com+dup'))).toBe(true)
    expect(sqlite.query('PRAGMA foreign_key_check').all()).toEqual([])
    sqlite.close()
  })
})

describe('migration de tentativas de login (Item 28)', () => {
  const migrationsFolder = fileURLToPath(new URL('./migrations', import.meta.url))

  test('cria login_attempts com índices, check de outcome e sem colunas sensíveis', () => {
    const sqlite = new Database(':memory:')
    const database = drizzle(sqlite, { schema })
    migrate(database, { migrationsFolder })
    migrate(database, { migrationsFolder })

    const tables = sqlite.query("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>
    expect(tables.map(table => table.name)).toContain('login_attempts')

    const indexes = sqlite.query("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'login_attempts'").all() as Array<{ name: string }>
    for (const name of ['login_attempts_created_idx', 'login_attempts_ip_created_idx', 'login_attempts_email_created_idx']) {
      expect(indexes.map(index => index.name)).toContain(name)
    }

    const columns = (sqlite.query("PRAGMA table_info('login_attempts')").all() as Array<{ name: string }>).map(column => column.name)
    expect(columns).toEqual(['id', 'ip', 'email_canonical', 'outcome', 'created_at'])
    expect(columns.some(column => /password|hash|token/i.test(column))).toBe(false)

    const now = new Date().toISOString()
    const insert = sqlite.query('INSERT INTO login_attempts (id, ip, email_canonical, outcome, created_at) VALUES (?, ?, ?, ?, ?)')
    expect(() => insert.run('bad', '1.2.3.4', 'a@b.com', 'INVALID', now)).toThrow()
    insert.run('ok', '1.2.3.4', 'a@b.com', 'FAILURE', now)

    expect(sqlite.query('PRAGMA foreign_key_check').all()).toEqual([])
    sqlite.close()
  })
})

describe('migration de aparência de projeto e item (Card T14)', () => {
  const migrationsFolder = fileURLToPath(new URL('./migrations', import.meta.url))

  test('adiciona icon/color nullable em projects e items com foreign_key_check limpo', () => {
    const sqlite = new Database(':memory:')
    const database = drizzle(sqlite, { schema })
    migrate(database, { migrationsFolder })
    migrate(database, { migrationsFolder })

    const projectColumns = (sqlite.query("PRAGMA table_info('projects')").all() as Array<{ name: string }>).map(column => column.name)
    const itemColumns = (sqlite.query("PRAGMA table_info('items')").all() as Array<{ name: string }>).map(column => column.name)
    for (const name of ['icon', 'color']) {
      expect(projectColumns).toContain(name)
      expect(itemColumns).toContain(name)
    }
    expect(sqlite.query('PRAGMA foreign_key_check').all()).toEqual([])
    sqlite.close()
  })

  test('persiste os campos de aparência do projeto', async () => {
    const sqlite = new Database(':memory:')
    const database = drizzle(sqlite, { schema })
    await migrate(database, { migrationsFolder })
    const now = new Date().toISOString()
    await database.insert(schema.tenants).values({ id: 'appearance-tenant', name: 'Appearance', slug: 'appearance', createdAt: now })
    await database.insert(schema.projects).values({ id: 'appearance-project', tenantId: 'appearance-tenant', name: 'Appearance', icon: 'rocket', color: '#22c55e', createdAt: now })
    const [project] = await database.select().from(schema.projects).where(eq(schema.projects.id, 'appearance-project'))
    expect(project?.icon).toBe('rocket')
    expect(project?.color).toBe('#22c55e')
    sqlite.close()
  })

  // Regressão: o migrator do Drizzle só aplica entries com `when` maior que o
  // último `created_at` gravado. A 0038 nasceu com `when` menor que o da 0037 e
  // era pulada ao atualizar uma base existente (colunas icon/color ausentes).
  test('aplica a 0038 ao atualizar uma base já na 0037', async () => {
    const sqlite = new Database(':memory:')
    const database = drizzle(sqlite, { schema })
    const source = fileURLToPath(new URL('./migrations', import.meta.url))
    const journal = JSON.parse(await Bun.file(`${source}/meta/_journal.json`).text()) as { version: string; dialect: string; entries: Array<{ idx: number; tag: string }> }
    const upTo0037 = journal.entries.filter(entry => entry.idx <= 37)
    const pre = `/tmp/azyboard-t14-regression-${crypto.randomUUID()}`
    await mkdir(`${pre}/meta`, { recursive: true })
    for (const entry of upTo0037) await Bun.write(`${pre}/${entry.tag}.sql`, await Bun.file(`${source}/${entry.tag}.sql`).text())
    await Bun.write(`${pre}/meta/_journal.json`, JSON.stringify({ ...journal, entries: upTo0037 }))

    migrate(database, { migrationsFolder: pre })
    const before = (sqlite.query("PRAGMA table_info('items')").all() as Array<{ name: string }>).map(column => column.name)
    expect(before).not.toContain('icon')

    migrate(database, { migrationsFolder: source })
    const after = (sqlite.query("PRAGMA table_info('items')").all() as Array<{ name: string }>).map(column => column.name)
    expect(after).toContain('icon')
    expect(after).toContain('color')
    sqlite.close()
  })
})

describe('migration do índice de última alteração (Card T57)', () => {
  const migrationsFolder = fileURLToPath(new URL('./migrations', import.meta.url))

  test('cria items_tenant_project_updated_idx com foreign_key_check limpo', () => {
    const sqlite = new Database(':memory:')
    const database = drizzle(sqlite, { schema })
    migrate(database, { migrationsFolder })
    migrate(database, { migrationsFolder })
    const indexes = sqlite.query("PRAGMA index_list('items')").all() as Array<{ name: string }>
    expect(indexes.map(index => index.name)).toContain('items_tenant_project_updated_idx')
    expect(sqlite.query('PRAGMA foreign_key_check').all()).toEqual([])
    sqlite.close()
  })
})

describe('migration de dependências entre itens (Card T46)', () => {
  const migrationsFolder = fileURLToPath(new URL('./migrations', import.meta.url))

  test('cria item_dependencies com FKs compostas, unicidade por par e checks', () => {
    const sqlite = new Database(':memory:')
    const database = drizzle(sqlite, { schema })
    migrate(database, { migrationsFolder })
    migrate(database, { migrationsFolder })

    const tables = sqlite.query("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>
    expect(tables.map(table => table.name)).toContain('item_dependencies')

    const fks = sqlite.query("PRAGMA foreign_key_list('item_dependencies')").all() as Array<{ table: string; from: string }>
    expect(fks.some(fk => fk.table === 'items' && fk.from === 'item_id')).toBe(true)
    expect(fks.some(fk => fk.table === 'items' && fk.from === 'depends_on_item_id')).toBe(true)

    const indexes = sqlite.query("PRAGMA index_list('item_dependencies')").all() as Array<{ name: string; unique: number }>
    expect(indexes.some(index => index.name === 'item_dependencies_pair_unique' && index.unique === 1)).toBe(true)
    expect(indexes.map(index => index.name)).toContain('item_dependencies_tenant_project_item_idx')
    expect(indexes.map(index => index.name)).toContain('item_dependencies_depends_on_idx')

    expect(sqlite.query('PRAGMA foreign_key_check').all()).toEqual([])
    sqlite.close()
  })

  test('aplica o self-check e o check de tipo de dependência', async () => {
    const sqlite = new Database(':memory:')
    const database = drizzle(sqlite, { schema })
    await migrate(database, { migrationsFolder })
    const now = new Date().toISOString()
    await database.insert(schema.tenants).values({ id: 'dep-tenant', name: 'Dep', slug: 'dep', createdAt: now })
    await database.insert(schema.projects).values({ id: 'dep-project', tenantId: 'dep-tenant', name: 'Dep', createdAt: now })
    await database.insert(schema.items).values([
      { id: 'dep-a', tenantId: 'dep-tenant', projectId: 'dep-project', type: 'TASK', title: 'A', ancestryPath: '[]', status: 'NOT_STARTED', priority: 'MEDIUM', position: 0, createdAt: now, updatedAt: now },
      { id: 'dep-b', tenantId: 'dep-tenant', projectId: 'dep-project', type: 'TASK', title: 'B', ancestryPath: '[]', status: 'NOT_STARTED', priority: 'MEDIUM', position: 0, createdAt: now, updatedAt: now },
    ])
    const insert = sqlite.query('INSERT INTO item_dependencies (id, tenant_id, project_id, item_id, depends_on_item_id, dependency_type, lag_days) VALUES (?, ?, ?, ?, ?, ?, ?)')
    // Um item não depende de si mesmo
    expect(() => insert.run('dep-self', 'dep-tenant', 'dep-project', 'dep-a', 'dep-a', 'FS', 0)).toThrow()
    // Tipo de dependência fora do vocabulário é rejeitado
    expect(() => insert.run('dep-bad-type', 'dep-tenant', 'dep-project', 'dep-a', 'dep-b', 'XX', 0)).toThrow()
    insert.run('dep-ok', 'dep-tenant', 'dep-project', 'dep-a', 'dep-b', 'FS', 0)
    expect((await database.select().from(schema.itemDependencies)).map(row => row.id)).toContain('dep-ok')
    expect(sqlite.query('PRAGMA foreign_key_check').all()).toEqual([])
    sqlite.close()
  })
})

describe('migração de ciclo de vida do usuário e presença', () => {
  const migrationsFolder = fileURLToPath(new URL('./migrations', import.meta.url))

  test('aplica em base vazia, é idempotente e cria colunas, tabela, FKs e índice', () => {
    const sqlite = new Database(':memory:')
    const database = drizzle(sqlite, { schema })
    migrate(database, { migrationsFolder })
    migrate(database, { migrationsFolder })

    const userColumns = sqlite.query("PRAGMA table_info('users')").all() as Array<{ name: string }>
    for (const name of ['is_active', 'last_login_at', 'sessions_invalidated_at']) {
      expect(userColumns.map(column => column.name)).toContain(name)
    }
    const tables = sqlite.query("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>
    expect(tables.map(table => table.name)).toContain('project_presence')
    const indexes = sqlite.query("PRAGMA index_list('project_presence')").all() as Array<{ name: string }>
    expect(indexes.map(index => index.name)).toContain('project_presence_tenant_project_last_seen_idx')
    const fks = sqlite.query("PRAGMA foreign_key_list('project_presence')").all() as Array<{ table: string; from: string }>
    expect(fks.some(fk => fk.table === 'projects' && fk.from === 'project_id')).toBe(true)
    expect(fks.some(fk => fk.table === 'users' && fk.from === 'user_id')).toBe(true)
    expect(sqlite.query('PRAGMA foreign_key_check').all()).toEqual([])
    sqlite.close()
  })

  test('migra usuários existentes como ativos e campos novos nulos', async () => {
    const sqlite = new Database(':memory:')
    const database = drizzle(sqlite, { schema })
    const fullJournal = JSON.parse(await Bun.file(`${migrationsFolder}/meta/_journal.json`).text()) as { version: string; dialect: string; entries: Array<{ idx: number; tag: string }> }
    const prior = fullJournal.entries.filter(entry => entry.idx <= 64)
    const pre = `/tmp/azyboard-user-lifecycle-${crypto.randomUUID()}`
    await mkdir(`${pre}/meta`, { recursive: true })
    for (const entry of prior) await Bun.write(`${pre}/${entry.tag}.sql`, await Bun.file(`${migrationsFolder}/${entry.tag}.sql`).text())
    await Bun.write(`${pre}/meta/_journal.json`, JSON.stringify({ ...fullJournal, entries: prior }))
    migrate(database, { migrationsFolder: pre })

    const now = new Date().toISOString()
    sqlite.query("INSERT INTO tenants (id, name, slug, created_at) VALUES ('life-tenant', 'Life', 'life', ?)").run(now)
    sqlite.query(`INSERT INTO users (id, tenant_id, email, password_hash, name, global_group, theme, light_shell_theme, language, auto_theme_by_time, created_at)
      VALUES ('life-user', 'life-tenant', 'life@test.local', 'hash', 'Life', 'TEAM_MEMBER', 'light', 'petroleum', 'pt-BR', 0, ?)`).run(now)

    migrate(database, { migrationsFolder })
    const migrated = sqlite.query("SELECT is_active, last_login_at, sessions_invalidated_at FROM users WHERE id = 'life-user'").get() as { is_active: number; last_login_at: string | null; sessions_invalidated_at: string | null }
    expect(migrated).toEqual({ is_active: 1, last_login_at: null, sessions_invalidated_at: null })
    expect(sqlite.query('PRAGMA foreign_key_check').all()).toEqual([])
    sqlite.close()
  })
})

describe('migration das preferências do usuário no servidor (P2)', () => {
  const source = fileURLToPath(new URL('./migrations', import.meta.url))
  const MIGRATION_PREFIX = '0066_'

  async function migrarAteAntesDaP2(sqlite: Database) {
    const database = drizzle(sqlite, { schema })
    const pre = `/tmp/azyboard-p2-prefs-${crypto.randomUUID()}`
    await mkdir(`${pre}/meta`, { recursive: true })
    const journal = JSON.parse(await Bun.file(`${source}/meta/_journal.json`).text()) as { version: string; dialect: string; entries: Array<{ tag: string; idx: number }> }
    expect(journal.entries.some(entry => entry.tag.startsWith(MIGRATION_PREFIX))).toBe(true)
    const antes = journal.entries.filter(entry => !entry.tag.startsWith(MIGRATION_PREFIX))
    for (const entry of antes) await Bun.write(`${pre}/${entry.tag}.sql`, await Bun.file(`${source}/${entry.tag}.sql`).text())
    await Bun.write(`${pre}/meta/_journal.json`, JSON.stringify({ ...journal, entries: antes }))
    migrate(database, { migrationsFolder: pre })
    return database
  }

  test('usuário existente recebe modal e atalhos nulos (= padrão), sem backfill', async () => {
    const sqlite = new Database(':memory:')
    const database = await migrarAteAntesDaP2(sqlite)
    const colunasAntes = (sqlite.query("PRAGMA table_info('users')").all() as Array<{ name: string }>).map(column => column.name)
    expect(colunasAntes).not.toContain('card_open_mode')
    const now = new Date().toISOString()
    sqlite.query('INSERT INTO tenants (id, name, slug, created_at) VALUES (?, ?, ?, ?)').run('p2-t', 'P2', 'p2', now)
    sqlite.query('INSERT INTO users (id, tenant_id, email, password_hash, name, global_group, theme, light_shell_theme, language, auto_theme_by_time, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)')
      .run('p2-u', 'p2-t', 'p2@example.com', 'h', 'Legado', 'TEAM_MEMBER', 'dark', 'ruby', 'en', now)

    migrate(database, { migrationsFolder: source })
    migrate(database, { migrationsFolder: source })

    const colunas = sqlite.query("PRAGMA table_info('users')").all() as Array<{ name: string; notnull: number; dflt_value: string | null }>
    const modo = colunas.find(column => column.name === 'card_open_mode')
    const atalhos = colunas.find(column => column.name === 'keyboard_shortcuts')
    expect(modo).toMatchObject({ notnull: 1, dflt_value: "'modal'" })
    expect(atalhos).toMatchObject({ notnull: 0, dflt_value: null })
    expect(sqlite.query("SELECT theme, light_shell_theme, language, card_open_mode, keyboard_shortcuts FROM users WHERE id = 'p2-u'").get())
      .toEqual({ theme: 'dark', light_shell_theme: 'ruby', language: 'en', card_open_mode: 'modal', keyboard_shortcuts: null })
    expect(sqlite.query('PRAGMA foreign_key_check').all()).toEqual([])
    sqlite.close()
  })

  test('o banco recusa modo de abertura fora de modal/drawer', async () => {
    const sqlite = new Database(':memory:')
    const database = drizzle(sqlite, { schema })
    migrate(database, { migrationsFolder: source })
    const now = new Date().toISOString()
    sqlite.query('INSERT INTO tenants (id, name, slug, created_at) VALUES (?, ?, ?, ?)').run('p2-t', 'P2', 'p2', now)
    const inserir = sqlite.query('INSERT INTO users (id, tenant_id, email, password_hash, name, card_open_mode, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    inserir.run('p2-ok', 'p2-t', 'ok@example.com', 'h', 'Ok', 'drawer', now)
    expect(() => inserir.run('p2-ruim', 'p2-t', 'ruim@example.com', 'h', 'Ruim', 'side', now)).toThrow()
    sqlite.close()
  })

  test('PostgreSQL tem a migration equivalente, aditiva e com o mesmo padrão', async () => {
    const pgDir = fileURLToPath(new URL('./postgres/migrations', import.meta.url))
    const { readdirSync } = await import('node:fs')
    const arquivos = readdirSync(pgDir).filter(name => name.endsWith('.sql'))
    const conteudos = await Promise.all(arquivos.map(name => Bun.file(`${pgDir}/${name}`).text()))
    const sql = conteudos.find(text => /card_open_mode/.test(text)) ?? ''
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS "?card_open_mode"? text NOT NULL DEFAULT 'modal'/)
    expect(sql).toMatch(/card_open_mode"? IN \('modal',\s*'drawer'\)/)
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS "?keyboard_shortcuts"? text(?! NOT NULL)/)
  })
})

describe('snapshot do drizzle da última migração', () => {
  // Sem o snapshot da última migração, o próximo `db:generate` recria as colunas
  // dela numa migração nova que falha com "duplicate column" (refutação do P2).
  test('a última entrada do journal tem meta/<tag>_snapshot.json encadeado ao anterior', async () => {
    const folder = fileURLToPath(new URL('./migrations', import.meta.url))
    const journal = JSON.parse(await Bun.file(`${folder}/meta/_journal.json`).text()) as { entries: Array<{ idx: number; tag: string }> }
    const [previous, last] = journal.entries.slice(-2)
    const prefix = (tag: string) => tag.slice(0, 4)
    const snapshot = Bun.file(`${folder}/meta/${prefix(last!.tag)}_snapshot.json`)
    expect(await snapshot.exists()).toBe(true)
    const previousSnapshot = JSON.parse(await Bun.file(`${folder}/meta/${prefix(previous!.tag)}_snapshot.json`).text()) as { id: string }
    expect((JSON.parse(await snapshot.text()) as { prevId: string }).prevId).toBe(previousSnapshot.id)
  })
})
