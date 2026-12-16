import { describe, expect, test } from 'bun:test'
import { Client } from 'pg'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { shouldRunPostgresTests } from './pgTestSupport'

const PG_URL = process.env.TEST_PG_URL ?? 'postgresql://postgres:postgres@localhost:5432/azyboard_test'
const runPostgres = await shouldRunPostgresTests(PG_URL)

async function getClient(): Promise<Client> {
  const client = new Client({ connectionString: PG_URL })
  await client.connect()
  return client
}

async function resetDatabase(client: Client) {
  await client.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;')
}

async function runMigrations(client: Client) {
  const migrationsDir = join(import.meta.dir, 'migrations')
  const files = ['0000_pale_warlock.sql', '0001_composite_fks.sql', '0003_items_tenant_project_parent_index.sql', '0004_assistant_model_configs.sql', '0005_assistant_run_context.sql', '0009_project_and_item_icons.sql', '0014_dashboard_ordered_history_indexes.sql', '0015_dashboard_dimension_projections.sql', '0016_dashboard_transition_lookup_index.sql']
  for (const file of files) {
    const sql = readFileSync(join(migrationsDir, file), 'utf8')
    await client.query(sql)
  }
}

describe.skipIf(!runPostgres)('Migrations PostgreSQL', () => {
  test('executa em banco vazio sem erro', async () => {
    const client = await getClient()
    try {
      await resetDatabase(client)
      await runMigrations(client)
      const tables = await client.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")
      const names = tables.rows.map(r => (r as Record<string, unknown>).tablename)
      expect(names).toContain('tenants')
      expect(names).toContain('users')
      expect(names).toContain('projects')
      expect(names).toContain('items')
      expect(names).toContain('assistant_runs')
      expect(names).toContain('assistant_model_configs')
      const index = await client.query("SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'items_tenant_project_parent_idx'")
      expect(index.rows[0]?.indexdef).toContain('(tenant_id, project_id, parent_id)')
      const eventIndex = await client.query("SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'item_events_tenant_project_date_idx'")
      const hoursIndex = await client.query("SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'item_logs_tenant_created_idx'")
      const transitionIndex = await client.query("SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'item_events_transition_lookup_idx'")
      expect(eventIndex.rows[0]?.indexdef).toContain('(tenant_id, project_id, occurred_at, sequence, id)')
      expect(hoursIndex.rows[0]?.indexdef).toContain('(tenant_id, type, created_at, id)')
      expect(transitionIndex.rows[0]?.indexdef).toContain('(tenant_id, project_id, item_id, event_type, occurred_at DESC, sequence DESC, id DESC)')
    } finally {
      await client.end()
    }
  })

  test('armazena bytes binários de avatar em bytea sem conversão UTF-8', async () => {
    const client = await getClient()
    try {
      await resetDatabase(client)
      const migrationsDir = join(import.meta.dir, 'migrations')
      for (const file of ['0000_pale_warlock.sql', '0001_composite_fks.sql', '0021_user_avatar_data_bytea.sql']) {
        await client.query(readFileSync(join(migrationsDir, file), 'utf8'))
      }
      await client.query("INSERT INTO tenants (id, name, slug) VALUES ('avatar-tenant', 'Avatar', 'avatar')")
      await client.query("INSERT INTO users (id, tenant_id, email, password_hash, name) VALUES ('avatar-user', 'avatar-tenant', 'avatar@example.test', 'hash', 'Avatar')")
      const image = Buffer.from([0, 255, 1, 128, 10, 13])
      await client.query(`INSERT INTO user_avatars (tenant_id, user_id, mime_type, size_bytes, width, height, content_hash, data)
        VALUES ('avatar-tenant', 'avatar-user', 'image/png', $1, 1, 1, 'binary-test', $2)`, [image.length, image])
      const stored = await client.query("SELECT data FROM user_avatars WHERE tenant_id = 'avatar-tenant' AND user_id = 'avatar-user'")
      expect(Buffer.from(stored.rows[0]!.data)).toEqual(image)
      const column = await client.query("SELECT data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'user_avatars' AND column_name = 'data'")
      expect(column.rows[0]?.data_type).toBe('bytea')
    } finally {
      await client.end()
    }
  })

  test('migra provider singleton para o primeiro modelo e mantém isolamento da credencial', async () => {
    const client = await getClient()
    try {
      await resetDatabase(client)
      const migrationsDir = join(import.meta.dir, 'migrations')
      for (const file of ['0000_pale_warlock.sql', '0001_composite_fks.sql', '0003_items_tenant_project_parent_index.sql']) {
        await client.query(readFileSync(join(migrationsDir, file), 'utf8'))
      }
      await client.query("INSERT INTO tenants (id, name, slug) VALUES ('model-tenant', 'Models', 'models')")
      await client.query("INSERT INTO users (id, tenant_id, email, password_hash, name) VALUES ('model-root', 'model-tenant', 'root@models.test', 'hash', 'Root')")
      await client.query(`INSERT INTO assistant_credentials (id, tenant_id, provider, credential_mode, ciphertext, ciphertext_version, key_prefix, scopes_json, created_by, created_at)
        VALUES ('model-credential', 'model-tenant', 'OPENROUTER', 'API_KEY', 'ciphertext', 1, 'sk-model...', '[]', 'model-root', '2026-01-01T00:00:00.000Z')`)
      await client.query(`INSERT INTO assistant_settings (tenant_id, enabled, provider, model, credential_mode, credential_id, validation_status, validated_at, updated_at)
        VALUES ('model-tenant', true, 'OPENROUTER', 'anthropic/claude-sonnet-4', 'API_KEY', 'model-credential', 'VALID', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`)
      for (const file of ['0004_assistant_model_configs.sql', '0005_assistant_run_context.sql']) {
        await client.query(readFileSync(join(migrationsDir, file), 'utf8'))
      }
      const migrated = await client.query(`SELECT tenant_id, provider, model, credential_id, position, enabled, validation_status
        FROM assistant_model_configs WHERE tenant_id = 'model-tenant'`)
      expect(migrated.rows).toHaveLength(1)
      expect(migrated.rows[0]).toMatchObject({
        tenant_id: 'model-tenant', provider: 'OPENROUTER', model: 'anthropic/claude-sonnet-4',
        credential_id: 'model-credential', position: 0, enabled: true, validation_status: 'VALID',
      })
      await client.query("INSERT INTO tenants (id, name, slug) VALUES ('other-tenant', 'Other', 'other')")
      await expect(client.query(`INSERT INTO assistant_model_configs
        (id, tenant_id, provider, model, credential_id, position, enabled, validation_status, created_at, updated_at)
        VALUES ('cross-model', 'other-tenant', 'OPENROUTER', 'model', 'model-credential', 0, true, 'VALID', 'now', 'now')`)).rejects.toThrow()
    } finally {
      await client.end()
    }
  })

  test('é idempotente: reexecutar não causa erro nem altera dados', async () => {
    const client = await getClient()
    try {
      await resetDatabase(client)
      await runMigrations(client)
      // Inserir dados de teste
      await client.query("INSERT INTO tenants (id, name, slug) VALUES ('t1', 'Test', 'test')")
      // Reexecutar primeira migration (CREATE TABLE IF NOT EXISTS)
      const sql0 = readFileSync(join(import.meta.dir, 'migrations', '0000_pale_warlock.sql'), 'utf8')
      await client.query(sql0)
      // Dados preservados
      const result = await client.query("SELECT name FROM tenants WHERE id = 't1'")
      expect(result.rows[0]).toBeDefined()
    } finally {
      await client.end()
    }
  })

  test('chaves tenant-composite rejeitam vínculo cross-tenant', async () => {
    const client = await getClient()
    try {
      await resetDatabase(client)
      await runMigrations(client)
      await client.query("INSERT INTO tenants (id, name, slug) VALUES ('t1', 'Tenant 1', 't1')")
      await client.query("INSERT INTO tenants (id, name, slug) VALUES ('t2', 'Tenant 2', 't2')")
      await client.query("INSERT INTO users (id, tenant_id, email, password_hash, name) VALUES ('u1', 't1', 'u1@test.com', 'hash', 'User 1')")
      // Tentar criar item em t2 com parent em t1 — deve falhar
      await client.query("INSERT INTO projects (id, tenant_id, name) VALUES ('p2', 't2', 'Project 2')")
      await expect(
        client.query("INSERT INTO items (id, tenant_id, project_id, type, title, parent_id) VALUES ('i1', 't2', 'p2', 'TASK', 'Item', 'u1')")
      ).rejects.toThrow()
    } finally {
      await client.end()
    }
  })

  test('e-mail global é único (case-insensitive)', async () => {
    const client = await getClient()
    try {
      await resetDatabase(client)
      await runMigrations(client)
      await client.query("INSERT INTO tenants (id, name, slug) VALUES ('t1', 'T1', 't1')")
      await client.query("INSERT INTO users (id, tenant_id, email, password_hash, name) VALUES ('u1', 't1', 'user@test.com', 'hash', 'U1')")
      // Mesmo e-mail com case diferente deve falhar
      await expect(
        client.query("INSERT INTO users (id, tenant_id, email, password_hash, name) VALUES ('u2', 't1', 'USER@test.com', 'hash', 'U2')")
      ).rejects.toThrow()
    } finally {
      await client.end()
    }
  })

  test('CHECK constraints são aplicados', async () => {
    const client = await getClient()
    try {
      await resetDatabase(client)
      await runMigrations(client)
      await client.query("INSERT INTO tenants (id, name, slug) VALUES ('t1', 'T1', 't1')")
      // boardMode inválido deve falhar
      await expect(
        client.query("INSERT INTO projects (id, tenant_id, name, board_mode) VALUES ('p1', 't1', 'P1', 'INVALID')")
      ).rejects.toThrow()
      // priority inválida deve falhar
      await client.query("INSERT INTO projects (id, tenant_id, name) VALUES ('p1', 't1', 'P1')")
      await expect(
        client.query("INSERT INTO items (id, tenant_id, project_id, type, title, priority) VALUES ('i1', 't1', 'p1', 'TASK', 'T', 'INVALID')")
      ).rejects.toThrow()
    } finally {
      await client.end()
    }
  })

  test('timestamps são gerados automaticamente', async () => {
    const client = await getClient()
    try {
      await resetDatabase(client)
      await runMigrations(client)
      await client.query("INSERT INTO tenants (id, name, slug) VALUES ('t1', 'T1', 't1')")
      const result = await client.query("SELECT created_at FROM tenants WHERE id = 't1'")
      expect((result.rows[0] as Record<string, unknown>).created_at).toBeTruthy()
    } finally {
      await client.end()
    }
  })

  test('migração de ciclo de vida e presença mantém usuários ativos e impõe FKs/cascata', async () => {
    const client = await getClient()
    try {
      await resetDatabase(client)
      const migrationsDir = join(import.meta.dir, 'migrations')
      const files = readdirSync(migrationsDir).filter(name => name.endsWith('.sql')).sort()
      for (const file of files) await client.query(readFileSync(join(migrationsDir, file), 'utf8'))

      const columns = await client.query("SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users'")
      const columnNames = columns.rows.map(row => (row as { column_name: string }).column_name)
      for (const name of ['is_active', 'last_login_at', 'sessions_invalidated_at']) expect(columnNames).toContain(name)

      const tables = await client.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")
      expect(tables.rows.map(row => (row as { tablename: string }).tablename)).toContain('project_presence')
      const index = await client.query("SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'project_presence_tenant_project_last_seen_idx'")
      expect(index.rows[0]?.indexdef).toContain('(tenant_id, project_id, last_seen_at)')

      await client.query("INSERT INTO tenants (id, name, slug) VALUES ('t1', 'T1', 't1'), ('t2', 'T2', 't2')")
      await client.query("INSERT INTO users (id, tenant_id, email, password_hash, name) VALUES ('u1', 't1', 'u1@test.com', 'hash', 'U1'), ('u2', 't1', 'u2@test.com', 'hash', 'U2')")
      const user = await client.query("SELECT is_active, last_login_at, sessions_invalidated_at FROM users WHERE id = 'u1'")
      expect(user.rows[0]).toMatchObject({ is_active: true, last_login_at: null, sessions_invalidated_at: null })
      await client.query("INSERT INTO projects (id, tenant_id, name) VALUES ('p1', 't1', 'P1'), ('p2', 't2', 'P2')")

      await client.query("INSERT INTO project_presence (tenant_id, project_id, user_id, last_seen_at) VALUES ('t1', 'p1', 'u1', '2026-12-16T12:00:00.000Z')")
      await expect(client.query("INSERT INTO project_presence (tenant_id, project_id, user_id, last_seen_at) VALUES ('t1', 'p1', 'u1', '2026-12-16T12:00:10.000Z')")).rejects.toThrow()
      await expect(client.query("INSERT INTO project_presence (tenant_id, project_id, user_id, last_seen_at) VALUES ('t1', 'p2', 'u1', '2026-12-16T12:00:00.000Z')")).rejects.toThrow()
      await client.query("DELETE FROM users WHERE id = 'u1'")
      expect((await client.query('SELECT count(*)::int AS count FROM project_presence')).rows[0]).toMatchObject({ count: 0 })
      await client.query("INSERT INTO project_presence (tenant_id, project_id, user_id, last_seen_at) VALUES ('t1', 'p1', 'u2', '2026-12-16T12:00:00.000Z')")
      await client.query("DELETE FROM projects WHERE id = 'p1'")
      expect((await client.query('SELECT count(*)::int AS count FROM project_presence')).rows[0]).toMatchObject({ count: 0 })
    } finally {
      await client.end()
    }
  })
})
