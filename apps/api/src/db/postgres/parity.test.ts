import { describe, expect, test as bunTest } from 'bun:test'
import type { Pool } from 'pg'
import { Database } from 'bun:sqlite'
import { drizzle } from 'drizzle-orm/bun-sqlite'
import * as schema from '../schema'
import { createSqlitePersistencePorts } from '../sqlite/adapter'
import { createPostgresPersistencePorts } from './adapter'
import { runPgMigrations } from './index'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { PersistencePorts } from '../../persistence/ports'
import type { MutationContext, PersistenceContext } from '../../persistence/models'
import { shouldRunPostgresTests } from './pgTestSupport'
import { buildDuplicationPlan, buildPlanItem, DEFAULT_DUPLICATION_POLICY, itemFacts } from '../../services/structureDuplication'
import { COMMAND_NAMESPACES, isIdempotentReplay, parseEnvelope } from '../../persistence/idempotency'
import { buildSprintTransitionPlan, candidateFromItem, isEligibleCandidate } from '../../services/sprintTransition'
import type { ProjectRecord, StructureDuplicationPolicy } from '../../persistence/models'

const PG_URL = process.env.TEST_PG_URL ?? 'postgresql://postgres:postgres@localhost:5432/azyboard_parity'
const runPostgres = await shouldRunPostgresTests(PG_URL)

// Cada teste de paridade recria o schema completo nos dois adapters (DROP SCHEMA +
// todas as migrations), que leva ~2s em repouso e estoura o timeout padrão de 5s do
// Bun quando a suíte completa roda sob carga. O teste abortado deixa queries órfãs
// abertas e o DROP SCHEMA do teste seguinte morre em deadlock (40P01/42P01) — falha
// em cascata que não existe no CI, onde os jobs rodam arquivos PG isolados.
// Integração com banco não cabe no orçamento de 5s do unit test.
const PG_PARITY_TIMEOUT_MS = 60_000
const test = (name: string, fn: () => Promise<void> | void, timeout: number = PG_PARITY_TIMEOUT_MS) => bunTest(name, fn, timeout)

function makeContext(tenantId: string): PersistenceContext {
  return { tenantId, actorUserId: 'user-1', actorKind: 'USER', globalGroup: 'ADMIN' }
}

function makeMutationContext(tenantId: string): MutationContext {
  return {
    ...makeContext(tenantId),
    mutation: { origin: 'REST', actorType: 'HUMAN', actorSource: 'REST', actorLabel: null },
  }
}

async function buildDuplicationPlanForTest(
  ports: PersistencePorts, ctx: PersistenceContext, project: ProjectRecord,
  sourceRootId: string, destinationParentId: string | null, override: Partial<StructureDuplicationPolicy> = {},
) {
  const policy: StructureDuplicationPolicy = { ...DEFAULT_DUPLICATION_POLICY, points: 'COPY', links: 'COPY', ...override }
  const subtree = await ports.items.listSubtree(ctx, project.id, sourceRootId)
  const relations = new Map((await ports.items.listItemsWithRelations(ctx, project.id)).map(row => [row.id, row]))
  const leafIds = new Set(subtree.map(item => item.id).filter(id => !subtree.some(child => child.parentId === id)))
  const items = []
  const checklistFacts = []
  const linkFacts = []
  for (const item of subtree) {
    const lists = await ports.checklists.listChecklists(ctx, project.id, item.id)
    const links = await ports.itemLinks.list(ctx, project.id, item.id)
    items.push(buildPlanItem({ item, relations: relations.get(item.id), policy, checklists: lists, links, advancedChecklists: project.advancedChecklists, rootSourceId: sourceRootId, rootTitle: null, isLeaf: leafIds.has(item.id) }))
    for (const list of lists) checklistFacts.push({ itemId: item.id, name: list.name, position: list.position, steps: list.items.map(step => ({ text: step.text, checked: step.checked, position: step.position, description: step.description })) })
    for (const link of links) linkFacts.push({ itemId: item.id, name: link.name, url: link.url, description: link.description })
  }
  const destinationParent = destinationParentId ? await ports.items.getItem(ctx, project.id, destinationParentId) : null
  return buildDuplicationPlan({
    project: { id: project.id, boardMode: project.boardMode, simpleStoryId: project.simpleStoryId },
    sourceRoot: subtree[0]!, destinationParent, policies: policy, items,
    facts: { items: subtree.map(itemFacts), checklists: checklistFacts, links: linkFacts },
    excluded: { attachments: 0, hours: 0 },
  })
}

async function seedDuplication(ports: PersistencePorts, mode: 'HIERARCHICAL' | 'SIMPLE') {
  const tenant = await ports.tenants.createTenant({ name: `Dup ${mode}`, slug: `dup-${mode}-${crypto.randomUUID()}` })
  const ctx: PersistenceContext = { tenantId: tenant.id, actorUserId: null, actorKind: 'SYSTEM', globalGroup: 'ADMIN' }
  const user = await ports.identity.createUser(ctx, { email: `dup-${crypto.randomUUID()}@test.local`, passwordHash: 'h', name: 'Dup', globalGroup: 'ADMIN' })
  const scope: PersistenceContext = { tenantId: tenant.id, actorUserId: user.id, actorKind: 'USER', globalGroup: 'ADMIN' }
  const mut = { ...scope, mutation: { origin: 'REST', actorType: 'HUMAN' as const, actorSource: 'REST' as const, actorLabel: null } }
  const project = await ports.unitOfWork.createProjectAggregate(mut, {
    project: { name: `Dup ${mode}`, boardMode: mode }, defaultColumns: [{ name: 'Backlog', baseStatus: 'NOT_STARTED' }], defaultModuleName: 'G', simpleStoryTitle: 'Fixada',
  })
  const operations = mode === 'SIMPLE'
    ? [
        { tool: 'create_task' as const, ref: 'task', title: 'Task', type: 'TASK' as const, points: 3 },
        { tool: 'create_task' as const, ref: 'sub', title: 'Sub', type: 'BUG' as const, parentRef: 'task' },
      ]
    : [
        { tool: 'create_task' as const, ref: 'epic', title: 'Epic', type: 'EPIC' as const, moduleName: 'G' },
        { tool: 'create_task' as const, ref: 'story', title: 'Story', type: 'STORY' as const, parentRef: 'epic' },
        { tool: 'create_task' as const, ref: 'task', title: 'Task', type: 'TASK' as const, parentRef: 'story', points: 3 },
        { tool: 'create_task' as const, ref: 'sub', title: 'Sub', type: 'BUG' as const, parentRef: 'task' },
      ]
  const batch = await ports.unitOfWork.createItemsBatch(mut, project.id, operations, { atomic: true })
  const refs = ['epic', 'story', 'task', 'sub']
  const ids: Record<string, string> = {}
  batch.results.forEach((result, index) => { if (result.data) ids[refs[mode === 'SIMPLE' ? index + 2 : index]!] = result.data.id })
  const sourceRootId = mode === 'SIMPLE' ? project.simpleStoryId! : ids.story!
  const destinationParentId = mode === 'SIMPLE' ? project.simpleStoryId! : ids.epic!
  const checklist = await ports.checklists.createChecklist(mut, project.id, ids.task!, 'L')
  await ports.checklists.createChecklistItem(mut, project.id, ids.task!, checklist.id, { text: 'done', checked: true, dueDate: '2026-10-20', description: 'd' })
  await ports.itemLinks.create(mut, project.id, ids.story ?? sourceRootId, { name: 'ref', url: 'https://x.test/a' })
  const sprint = await ports.planning.createSprint(scope, project.id, { name: 'S', startDate: '2026-10-01', endDate: '2026-10-31', status: 'OPEN' })
  await ports.planning.addItemSprint(scope, project.id, ids.task!, sprint.id)
  const projectRecord = await ports.projects.getProject(scope, project.id)
  const plan = await buildDuplicationPlanForTest(ports, scope, projectRecord!, sourceRootId, destinationParentId)
  const idempotent = { ...mut, idempotency: { namespace: COMMAND_NAMESPACES.duplicateStructure, projectScope: project.id, key: `k-${tenant.id}`, payloadHash: 'hash', expiresAt: new Date(Date.now() + 3_600_000).toISOString() } }
  const result = await ports.unitOfWork.duplicateStructure(idempotent, plan)
  let replay: unknown = null
  try { await ports.unitOfWork.duplicateStructure(idempotent, plan) } catch (error) { if (isIdempotentReplay(error)) replay = parseEnvelope(error.record.responseJson)?.body ?? null }
  const copies = await Promise.all(result.createdItemIds.map(id => ports.items.getItem(scope, project.id, id)))
  const copiedTaskId = result.itemMap.find(entry => entry.sourceId === ids.task!)?.copyId
  const copiedStoryId = result.itemMap.find(entry => entry.sourceId === (mode === 'SIMPLE' ? sourceRootId : ids.story!))?.copyId
  const copiedChecklists = copiedTaskId ? await ports.checklists.listChecklists(scope, project.id, copiedTaskId) : []
  const copiedLinks = copiedStoryId ? await ports.itemLinks.list(scope, project.id, copiedStoryId) : []
  const copiedTaskLogs = copiedTaskId ? await ports.workLogs.listItemLogs(scope, project.id, copiedTaskId, { page: 1, limit: 10 }) : { total: 0 }
  const relationsAfter = new Map((await ports.items.listItemsWithRelations(scope, project.id)).map(row => [row.id, row]))
  return {
    mode, project, sourceRootId, destinationParentId, ids, result, replay, scope, mut,
    copiedSprintCount: result.createdItemIds.reduce((count, id) => count + (relationsAfter.get(id)?.itemSprints.length ?? 0), 0),
    // Sem IDs físicos e ordenado de forma estável: a ordem de irmãos criados
    // depende de UUIDs aleatórios, então a paridade compara forma, não ordem.
    copies: copies
      .map(item => item && ({ type: item.type, status: item.status, points: item.points, versionId: item.versionId, assigneeId: item.assigneeId, hasColumn: item.columnId !== null, hasParent: item.parentId !== null }))
      .sort((a, b) => `${a?.type}|${a?.points}|${a?.hasParent}`.localeCompare(`${b?.type}|${b?.points}|${b?.hasParent}`)),
    copiedChecklists: copiedChecklists
      .map(list => ({ name: list.name, steps: list.items.map(step => ({ text: step.text, checked: step.checked, dueDate: step.dueDate, description: step.description })) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    copiedLinks: copiedLinks.map(link => ({ name: link.name, url: link.url })).sort((a, b) => a.url.localeCompare(b.url)),
    copiedTaskLogCount: copiedTaskLogs.total,
    copyIds: result.createdItemIds,
  }
}

async function setupSqlite(): Promise<{ ports: PersistencePorts; cleanup: () => void }> {
  const sqlite = new Database(':memory:')
  sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
  // Aplicar schema SQLite mínimo para testes
  const migrationsDir = join(import.meta.dir, '..', 'migrations')
  const journal = JSON.parse(readFileSync(join(migrationsDir, 'meta', '_journal.json'), 'utf8'))
  for (const entry of journal.entries) {
    const sql = readFileSync(join(migrationsDir, `${entry.tag}.sql`), 'utf8')
    sqlite.exec(sql)
  }
  const db = drizzle(sqlite, { schema })
  const ports = createSqlitePersistencePorts(db, sqlite)
  return { ports, cleanup: () => sqlite.close() }
}

async function setupPostgres(): Promise<{ ports: PersistencePorts; pool: Pool; cleanup: () => Promise<void> }> {
  const { Pool } = await import('pg')
  const setupPool = new Pool({ connectionString: PG_URL })
  await setupPool.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;')
  const migrationsDir = join(import.meta.dir, 'migrations')
  // Aplica TODAS as migrations do dialect, em ordem, para não manter lista fixa.
  const migrationFiles = readdirSync(migrationsDir).filter(name => name.endsWith('.sql')).sort()
  for (const file of migrationFiles) {
    await runPgMigrations(setupPool, [readFileSync(join(migrationsDir, file), 'utf8')])
  }
  await setupPool.end()
  const pool = new Pool({ connectionString: PG_URL })
  const ports = createPostgresPersistencePorts(pool)
  return { ports, pool, cleanup: () => pool.end() }
}

describe.skipIf(!runPostgres)('Paridade SIMPLE ↔ ADVANCED', () => {
  test('limites de governança persistem e são lidos com nomes de coluna PostgreSQL', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      const tenantSqlite = await sqlite.ports.tenants.createTenant({ name: 'Tenant Governança', slug: `governance-sqlite-${crypto.randomUUID()}` })
      const tenantPg = await pg.ports.tenants.createTenant({ name: 'Tenant Governança', slug: `governance-pg-${crypto.randomUUID()}` })
      const patch = {
        requestsPerMinute: 42,
        maxActivePerUser: 4,
        maxActivePerTenant: 12,
        dailyBudgetMicros: 2_500_000,
        tenantDailyBudgetMicros: 9_000_000,
        maxSteps: 18,
        maxToolCalls: 55,
        maxInputTokens: 90_000,
        maxOutputTokens: 12_000,
        maxPayloadBytes: 750_000,
        timeoutMs: 120_000,
      }
      const now = new Date().toISOString()
      await Promise.all([
        sqlite.ports.agent.saveGovernance(makeContext(tenantSqlite.id), patch, now),
        pg.ports.agent.saveGovernance(makeContext(tenantPg.id), patch, now),
      ])
      const [sqliteSettings, pgSettings] = await Promise.all([
        sqlite.ports.agent.getSettings(makeContext(tenantSqlite.id)),
        pg.ports.agent.getSettings(makeContext(tenantPg.id)),
      ])
      expect(sqliteSettings).toMatchObject(patch)
      expect(pgSettings).toMatchObject(patch)
    } finally {
      sqlite.cleanup()
      await pg.cleanup()
    }
  })

  test('atualização do nome de exibição é equivalente e escopada por tenant', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      const tenantSqlite = await sqlite.ports.tenants.createTenant({ name: 'T', slug: `name-sqlite-${crypto.randomUUID()}` })
      const tenantPg = await pg.ports.tenants.createTenant({ name: 'T', slug: `name-pg-${crypto.randomUUID()}` })
      const userSqlite = await sqlite.ports.identity.createUser({ tenantId: tenantSqlite.id, actorUserId: null, actorKind: 'SYSTEM' }, { email: `n-${crypto.randomUUID()}@test.local`, passwordHash: 'h', name: 'Nome Antigo', globalGroup: 'TEAM_MEMBER' })
      const userPg = await pg.ports.identity.createUser({ tenantId: tenantPg.id, actorUserId: null, actorKind: 'SYSTEM' }, { email: `n-${crypto.randomUUID()}@test.local`, passwordHash: 'h', name: 'Nome Antigo', globalGroup: 'TEAM_MEMBER' })
      const ctxSqlite = { tenantId: tenantSqlite.id, actorUserId: userSqlite.id, actorKind: 'USER' as const }
      const ctxPg = { tenantId: tenantPg.id, actorUserId: userPg.id, actorKind: 'USER' as const }
      const updatedSqlite = await sqlite.ports.identity.updateUserName(ctxSqlite, userSqlite.id, 'Nome Novo')
      const updatedPg = await pg.ports.identity.updateUserName(ctxPg, userPg.id, 'Nome Novo')
      expect(updatedSqlite?.name).toBe('Nome Novo')
      expect(updatedPg?.name).toBe('Nome Novo')
      expect((await sqlite.ports.identity.findUser(ctxSqlite, userSqlite.id))?.name).toBe('Nome Novo')
      expect((await pg.ports.identity.findUser(ctxPg, userPg.id))?.name).toBe('Nome Novo')
      // Escopo por tenant: contexto de outro tenant não altera o usuário.
      const stranger = await sqlite.ports.identity.updateUserName({ ...ctxSqlite, tenantId: 'outro-tenant' }, userSqlite.id, 'Invasor')
      expect(stranger).toBeNull()
      expect((await sqlite.ports.identity.findUser(ctxSqlite, userSqlite.id))?.name).toBe('Nome Novo')
    } finally {
      sqlite.cleanup()
      await pg.cleanup()
    }
  })

  test('troca de senha grava o hash, é escopada por tenant e não expõe passwordHash', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      const tenantSqlite = await sqlite.ports.tenants.createTenant({ name: 'T', slug: `pw-sqlite-${crypto.randomUUID()}` })
      const tenantPg = await pg.ports.tenants.createTenant({ name: 'T', slug: `pw-pg-${crypto.randomUUID()}` })
      const userSqlite = await sqlite.ports.identity.createUser({ tenantId: tenantSqlite.id, actorUserId: null, actorKind: 'SYSTEM' }, { email: `p-${crypto.randomUUID()}@test.local`, passwordHash: 'antigo', name: 'Senha', globalGroup: 'TEAM_MEMBER' })
      const userPg = await pg.ports.identity.createUser({ tenantId: tenantPg.id, actorUserId: null, actorKind: 'SYSTEM' }, { email: `p-${crypto.randomUUID()}@test.local`, passwordHash: 'antigo', name: 'Senha', globalGroup: 'TEAM_MEMBER' })
      const ctxSqlite = { tenantId: tenantSqlite.id, actorUserId: userSqlite.id, actorKind: 'USER' as const }
      const ctxPg = { tenantId: tenantPg.id, actorUserId: userPg.id, actorKind: 'USER' as const }
      const updatedSqlite = await sqlite.ports.identity.updateUserPassword(ctxSqlite, userSqlite.id, 'novo-hash')
      const updatedPg = await pg.ports.identity.updateUserPassword(ctxPg, userPg.id, 'novo-hash')
      // Retorno público: nunca expõe o hash.
      expect((updatedSqlite as Record<string, unknown>).passwordHash).toBeUndefined()
      expect((updatedPg as Record<string, unknown>).passwordHash).toBeUndefined()
      expect((await sqlite.ports.identity.findUserByCanonicalEmail(userSqlite.email))?.passwordHash).toBe('novo-hash')
      expect((await pg.ports.identity.findUserByCanonicalEmail(userPg.email))?.passwordHash).toBe('novo-hash')
      // Escopo por tenant: contexto de outro tenant não altera o usuário.
      const stranger = await sqlite.ports.identity.updateUserPassword({ ...ctxSqlite, tenantId: 'outro-tenant' }, userSqlite.id, 'invasor')
      expect(stranger).toBeNull()
      expect((await sqlite.ports.identity.findUserByCanonicalEmail(userSqlite.email))?.passwordHash).toBe('novo-hash')
    } finally {
      sqlite.cleanup()
      await pg.cleanup()
    }
  })

  test('status, último login e presença têm o mesmo comportamento nos dois adapters', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      const tenantSqlite = await sqlite.ports.tenants.createTenant({ name: 'Life', slug: `life-sqlite-${crypto.randomUUID()}` })
      const tenantPg = await pg.ports.tenants.createTenant({ name: 'Life', slug: `life-pg-${crypto.randomUUID()}` })
      const systemSqlite = { tenantId: tenantSqlite.id, actorUserId: null, actorKind: 'SYSTEM' as const }
      const systemPg = { tenantId: tenantPg.id, actorUserId: null, actorKind: 'SYSTEM' as const }
      const userSqlite = await sqlite.ports.identity.createUser(systemSqlite, { email: `l1-${crypto.randomUUID()}@test.local`, passwordHash: 'h', name: 'Ana', globalGroup: 'TEAM_MEMBER' })
      const userPg = await pg.ports.identity.createUser(systemPg, { email: `l1-${crypto.randomUUID()}@test.local`, passwordHash: 'h', name: 'Ana', globalGroup: 'TEAM_MEMBER' })
      expect(userSqlite).toMatchObject({ isActive: true, lastLoginAt: null, sessionsInvalidatedAt: null })
      expect(userPg).toMatchObject({ isActive: true, lastLoginAt: null, sessionsInvalidatedAt: null })

      const ctxSqlite = { tenantId: tenantSqlite.id, actorUserId: userSqlite.id, actorKind: 'USER' as const }
      const ctxPg = { tenantId: tenantPg.id, actorUserId: userPg.id, actorKind: 'USER' as const }
      const loginAt = '2026-12-16T10:00:00.000Z'
      await sqlite.ports.identity.recordUserLogin(ctxSqlite, userSqlite.id, loginAt)
      await pg.ports.identity.recordUserLogin(ctxPg, userPg.id, loginAt)
      expect((await sqlite.ports.identity.findUser(ctxSqlite, userSqlite.id))?.lastLoginAt).toBe(loginAt)
      expect((await pg.ports.identity.findUser(ctxPg, userPg.id))?.lastLoginAt).toBe(loginAt)
      // Contexto de outro tenant não altera o último login.
      await sqlite.ports.identity.recordUserLogin({ ...ctxSqlite, tenantId: 'outro' }, userSqlite.id, '2030-01-01T00:00:00.000Z')
      expect((await sqlite.ports.identity.findUser(ctxSqlite, userSqlite.id))?.lastLoginAt).toBe(loginAt)

      const disabledAt = '2026-12-16T11:00:00.000Z'
      await sqlite.ports.identity.updateUserStatus(ctxSqlite, userSqlite.id, false, disabledAt)
      await pg.ports.identity.updateUserStatus(ctxPg, userPg.id, false, disabledAt)
      expect(await sqlite.ports.identity.findUser(ctxSqlite, userSqlite.id)).toMatchObject({ isActive: false, sessionsInvalidatedAt: disabledAt })
      expect(await pg.ports.identity.findUser(ctxPg, userPg.id)).toMatchObject({ isActive: false, sessionsInvalidatedAt: disabledAt })
      await sqlite.ports.identity.updateUserStatus(ctxSqlite, userSqlite.id, true, '2026-12-16T12:00:00.000Z')
      await pg.ports.identity.updateUserStatus(ctxPg, userPg.id, true, '2026-12-16T12:00:00.000Z')
      expect(await sqlite.ports.identity.findUser(ctxSqlite, userSqlite.id)).toMatchObject({ isActive: true, sessionsInvalidatedAt: disabledAt })
      expect(await pg.ports.identity.findUser(ctxPg, userPg.id)).toMatchObject({ isActive: true, sessionsInvalidatedAt: disabledAt })

      const projectSqlite = await sqlite.ports.projects.createProject(ctxSqlite, { name: 'Presença', boardMode: 'HIERARCHICAL' })
      const projectPg = await pg.ports.projects.createProject(ctxPg, { name: 'Presença', boardMode: 'HIERARCHICAL' })
      const otherSqlite = await sqlite.ports.identity.createUser(systemSqlite, { email: `l2-${crypto.randomUUID()}@test.local`, passwordHash: 'h', name: 'Bruno', globalGroup: 'TEAM_MEMBER' })
      const otherPg = await pg.ports.identity.createUser(systemPg, { email: `l2-${crypto.randomUUID()}@test.local`, passwordHash: 'h', name: 'Bruno', globalGroup: 'TEAM_MEMBER' })
      const otherCtxSqlite = { tenantId: tenantSqlite.id, actorUserId: otherSqlite.id, actorKind: 'USER' as const }
      const otherCtxPg = { tenantId: tenantPg.id, actorUserId: otherPg.id, actorKind: 'USER' as const }

      const seenAt = '2026-12-16T13:00:00.000Z'
      const since = '2026-12-16T12:59:00.000Z'
      const pruneBefore = '2026-12-15T13:00:00.000Z'
      await sqlite.ports.presence.heartbeat(ctxSqlite, projectSqlite.id, seenAt, pruneBefore)
      await pg.ports.presence.heartbeat(ctxPg, projectPg.id, seenAt, pruneBefore)
      await sqlite.ports.presence.heartbeat(ctxSqlite, projectSqlite.id, seenAt, pruneBefore)
      await pg.ports.presence.heartbeat(ctxPg, projectPg.id, seenAt, pruneBefore)
      await sqlite.ports.presence.heartbeat(otherCtxSqlite, projectSqlite.id, seenAt, pruneBefore)
      await pg.ports.presence.heartbeat(otherCtxPg, projectPg.id, seenAt, pruneBefore)

      const listSqlite = await sqlite.ports.presence.listOnline(ctxSqlite, projectSqlite.id, since)
      const listPg = await pg.ports.presence.listOnline(ctxPg, projectPg.id, since)
      expect(listSqlite).toEqual([{ id: userSqlite.id, name: 'Ana', avatarUrl: null }, { id: otherSqlite.id, name: 'Bruno', avatarUrl: null }])
      expect(listPg).toEqual([{ id: userPg.id, name: 'Ana', avatarUrl: null }, { id: otherPg.id, name: 'Bruno', avatarUrl: null }])

      await sqlite.ports.identity.updateUserStatus(ctxSqlite, otherSqlite.id, false, disabledAt)
      await pg.ports.identity.updateUserStatus(ctxPg, otherPg.id, false, disabledAt)
      expect((await sqlite.ports.presence.listOnline(ctxSqlite, projectSqlite.id, since)).map(user => user.name)).toEqual(['Ana'])
      expect((await pg.ports.presence.listOnline(ctxPg, projectPg.id, since)).map(user => user.name)).toEqual(['Ana'])

      // Limpeza best-effort: batida com corte remove a linha antiga do mesmo projeto.
      const cleanupSqlite = await sqlite.ports.identity.createUser(systemSqlite, { email: `l3-${crypto.randomUUID()}@test.local`, passwordHash: 'h', name: 'Carla', globalGroup: 'TEAM_MEMBER' })
      const cleanupPg = await pg.ports.identity.createUser(systemPg, { email: `l3-${crypto.randomUUID()}@test.local`, passwordHash: 'h', name: 'Carla', globalGroup: 'TEAM_MEMBER' })
      const cleanupCtxSqlite = { tenantId: tenantSqlite.id, actorUserId: cleanupSqlite.id, actorKind: 'USER' as const }
      const cleanupCtxPg = { tenantId: tenantPg.id, actorUserId: cleanupPg.id, actorKind: 'USER' as const }
      const futurePrune = '2026-12-16T12:30:00.000Z'
      const earlier = '2026-12-16T12:00:00.000Z'
      await sqlite.ports.presence.heartbeat(cleanupCtxSqlite, projectSqlite.id, earlier, pruneBefore)
      await pg.ports.presence.heartbeat(cleanupCtxPg, projectPg.id, earlier, pruneBefore)
      await sqlite.ports.presence.heartbeat(ctxSqlite, projectSqlite.id, seenAt, futurePrune)
      await pg.ports.presence.heartbeat(ctxPg, projectPg.id, seenAt, futurePrune)
      expect(await sqlite.ports.presence.listOnline(ctxSqlite, projectSqlite.id, '2020-01-01T00:00:00.000Z')).toEqual([{ id: userSqlite.id, name: 'Ana', avatarUrl: null }])
      expect(await pg.ports.presence.listOnline(ctxPg, projectPg.id, '2020-01-01T00:00:00.000Z')).toEqual([{ id: userPg.id, name: 'Ana', avatarUrl: null }])
    } finally {
      sqlite.cleanup()
      await pg.cleanup()
    }
  })

  test('modelos do agente têm a mesma ordem, disponibilidade e revogação nos dois adapters', async () => {    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      const tenantSqlite = await sqlite.ports.tenants.createTenant({ name: 'Tenant Modelos', slug: 'tenant-modelos' })
      const tenantPg = await pg.ports.tenants.createTenant({ name: 'Tenant Modelos', slug: 'tenant-modelos' })
      const userSqlite = await sqlite.ports.identity.createUser({ tenantId: tenantSqlite.id, actorUserId: null, actorKind: 'SYSTEM' }, { email: 'models@test.local', passwordHash: 'hash', name: 'Root', globalGroup: 'ROOT' })
      const userPg = await pg.ports.identity.createUser({ tenantId: tenantPg.id, actorUserId: null, actorKind: 'SYSTEM' }, { email: 'models@test.local', passwordHash: 'hash', name: 'Root', globalGroup: 'ROOT' })
      const makeModel = async (ports: PersistencePorts, tenantId: string, userId: string, suffix: string, position: number) => {
        const context = { tenantId, actorUserId: userId, actorKind: 'USER' as const }
        const now = new Date().toISOString(), credentialId = crypto.randomUUID()
        await ports.agent.createCredential(context, { id: credentialId, provider: 'OPENAI', ciphertext: `cipher-${suffix}`, ciphertextVersion: 1, keyPrefix: `sk-${suffix}...`, createdBy: userId, createdAt: now })
        await ports.agent.createModelConfig(context, { id: `model-${suffix}`, provider: 'OPENAI', model: `gpt-${suffix}`, credentialId, position, enabled: true, validationStatus: 'VALID', validatedAt: now, createdAt: now, updatedAt: now })
        return credentialId
      }
      await Promise.all([
        makeModel(sqlite.ports, tenantSqlite.id, userSqlite.id, 'primary', 0),
        makeModel(pg.ports, tenantPg.id, userPg.id, 'primary', 0),
      ])
      const [credentialSqlite, credentialPg] = await Promise.all([
        makeModel(sqlite.ports, tenantSqlite.id, userSqlite.id, 'fallback', 1),
        makeModel(pg.ports, tenantPg.id, userPg.id, 'fallback', 1),
      ])
      const read = async (ports: PersistencePorts, tenantId: string, userId: string) => {
        const context = { tenantId, actorUserId: userId, actorKind: 'USER' as const }
        return {
          models: (await ports.agent.listModelConfigs(context)).map(model => [model.id, model.model, model.position, model.enabled]),
          primary: (await ports.agent.getSettings(context))?.model,
        }
      }
      expect(await read(sqlite.ports, tenantSqlite.id, userSqlite.id)).toEqual(await read(pg.ports, tenantPg.id, userPg.id))

      const now = new Date().toISOString()
      await Promise.all([
        sqlite.ports.agent.reorderModelConfigs({ tenantId: tenantSqlite.id, actorUserId: userSqlite.id, actorKind: 'USER' }, ['model-fallback', 'model-primary'], now),
        pg.ports.agent.reorderModelConfigs({ tenantId: tenantPg.id, actorUserId: userPg.id, actorKind: 'USER' }, ['model-fallback', 'model-primary'], now),
      ])
      expect((await read(sqlite.ports, tenantSqlite.id, userSqlite.id)).primary).toBe('gpt-fallback')
      expect((await read(pg.ports, tenantPg.id, userPg.id)).primary).toBe('gpt-fallback')
      await Promise.all([
        sqlite.ports.agent.updateModelConfig({ tenantId: tenantSqlite.id, actorUserId: userSqlite.id, actorKind: 'USER' }, 'model-fallback', { enabled: false, updatedAt: now }),
        pg.ports.agent.updateModelConfig({ tenantId: tenantPg.id, actorUserId: userPg.id, actorKind: 'USER' }, 'model-fallback', { enabled: false, updatedAt: now }),
      ])
      expect((await read(sqlite.ports, tenantSqlite.id, userSqlite.id)).primary).toBe('gpt-primary')
      expect((await read(pg.ports, tenantPg.id, userPg.id)).primary).toBe('gpt-primary')
      await Promise.all([
        sqlite.ports.agent.deleteModelConfig({ tenantId: tenantSqlite.id, actorUserId: userSqlite.id, actorKind: 'USER' }, 'model-fallback', now),
        pg.ports.agent.deleteModelConfig({ tenantId: tenantPg.id, actorUserId: userPg.id, actorKind: 'USER' }, 'model-fallback', now),
      ])
      expect(await sqlite.ports.agent.getActiveCredential({ tenantId: tenantSqlite.id, actorUserId: null, actorKind: 'SYSTEM' }, credentialSqlite)).toBeNull()
      expect(await pg.ports.agent.getActiveCredential({ tenantId: tenantPg.id, actorUserId: null, actorKind: 'SYSTEM' }, credentialPg)).toBeNull()
    } finally {
      sqlite.cleanup()
      await pg.cleanup()
    }
  })

  test('criação de tenant, usuário e projeto produz resultados equivalentes', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      const ctx = makeContext('tenant-1')
      const mutCtx = makeMutationContext('tenant-1')

      // Criar tenant
      const tenantSqlite = await sqlite.ports.tenants.createTenant({ name: 'Test', slug: 'test' })
      const tenantPg = await pg.ports.tenants.createTenant({ name: 'Test', slug: 'test' })
      expect(tenantSqlite.name).toBe(tenantPg.name)
      expect(tenantSqlite.slug).toBe(tenantPg.slug)

      // Criar usuário
      const userSqlite = await sqlite.ports.identity.createUser({ ...ctx, tenantId: tenantSqlite.id }, {
        email: 'test@example.com', passwordHash: 'hash', name: 'Test User', globalGroup: 'ADMIN',
      })
      const userPg = await pg.ports.identity.createUser({ ...ctx, tenantId: tenantPg.id }, {
        email: 'test@example.com', passwordHash: 'hash', name: 'Test User', globalGroup: 'ADMIN',
      })
      expect(userSqlite.email).toBe(userPg.email)
      expect(userSqlite.globalGroup).toBe(userPg.globalGroup)

      // Criar projeto
      const projectSqlite = await sqlite.ports.unitOfWork.createProjectAggregate(
        { ...mutCtx, tenantId: tenantSqlite.id, actorUserId: userSqlite.id },
        { project: { name: 'Projeto', boardMode: 'SIMPLE' }, defaultColumns: [{ name: 'A Fazer', baseStatus: 'NOT_STARTED' }], defaultModuleName: 'Geral', simpleStoryTitle: 'Fluxo' },
      )
      const projectPg = await pg.ports.unitOfWork.createProjectAggregate(
        { ...mutCtx, tenantId: tenantPg.id, actorUserId: userPg.id },
        { project: { name: 'Projeto', boardMode: 'SIMPLE' }, defaultColumns: [{ name: 'A Fazer', baseStatus: 'NOT_STARTED' }], defaultModuleName: 'Geral', simpleStoryTitle: 'Fluxo' },
      )
      expect(projectSqlite.name).toBe(projectPg.name)
      expect(projectSqlite.boardMode).toBe(projectPg.boardMode)

      // Listar projetos
      const projectsSqlite = await sqlite.ports.projects.listProjects({ ...ctx, tenantId: tenantSqlite.id }, { includeHidden: false })
      const projectsPg = await pg.ports.projects.listProjects({ ...ctx, tenantId: tenantPg.id }, { includeHidden: false })
      expect(projectsSqlite.length).toBe(projectsPg.length)

      // Listar colunas
      const columnsSqlite = await sqlite.ports.projects.listColumns({ ...ctx, tenantId: tenantSqlite.id }, projectSqlite.id)
      const columnsPg = await pg.ports.projects.listColumns({ ...ctx, tenantId: tenantPg.id }, projectPg.id)
      expect(columnsSqlite.length).toBe(columnsPg.length)
      expect(columnsSqlite[0]?.name).toBe(columnsPg[0]?.name)
    } finally {
      sqlite.cleanup()
      pg.cleanup()
    }
  })

  test('criação de item com relações produz resultados equivalentes', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      const ctx = makeContext('tenant-1')
      const mutCtx = makeMutationContext('tenant-1')

      // Setup
      const tenantSqlite = await sqlite.ports.tenants.createTenant({ name: 'T', slug: 't' })
      const tenantPg = await pg.ports.tenants.createTenant({ name: 'T', slug: 't' })
      const userSqlite = await sqlite.ports.identity.createUser({ ...ctx, tenantId: tenantSqlite.id }, { email: 'a@a.com', passwordHash: 'h', name: 'A', globalGroup: 'ADMIN' })
      const userPg = await pg.ports.identity.createUser({ ...ctx, tenantId: tenantPg.id }, { email: 'a@a.com', passwordHash: 'h', name: 'A', globalGroup: 'ADMIN' })
      const projectSqlite = await sqlite.ports.unitOfWork.createProjectAggregate(
        { ...mutCtx, tenantId: tenantSqlite.id, actorUserId: userSqlite.id },
        { project: { name: 'P', boardMode: 'SIMPLE' }, defaultColumns: [{ name: 'To Do', baseStatus: 'NOT_STARTED' }], defaultModuleName: 'G', simpleStoryTitle: 'S' },
      )
      const projectPg = await pg.ports.unitOfWork.createProjectAggregate(
        { ...mutCtx, tenantId: tenantPg.id, actorUserId: userPg.id },
        { project: { name: 'P', boardMode: 'SIMPLE' }, defaultColumns: [{ name: 'To Do', baseStatus: 'NOT_STARTED' }], defaultModuleName: 'G', simpleStoryTitle: 'S' },
      )

      // Criar item
      const itemSqlite = await sqlite.ports.unitOfWork.createItemWithRelations(
        { ...mutCtx, tenantId: tenantSqlite.id, actorUserId: userSqlite.id },
        { projectId: projectSqlite.id, type: 'TASK', title: 'Minha Task', priority: 'HIGH', points: 5 },
        { activity: 'Criado' },
      )
      const itemPg = await pg.ports.unitOfWork.createItemWithRelations(
        { ...mutCtx, tenantId: tenantPg.id, actorUserId: userPg.id },
        { projectId: projectPg.id, type: 'TASK', title: 'Minha Task', priority: 'HIGH', points: 5 },
        { activity: 'Criado' },
      )
      expect(itemSqlite.title).toBe(itemPg.title)
      expect(itemSqlite.type).toBe(itemPg.type)
      expect(itemSqlite.priority).toBe(itemPg.priority)
      expect(itemSqlite.points).toBe(itemPg.points)
      expect(itemSqlite.status).toBe(itemPg.status)

      // Metadados do tracker: mesmas colunas e mesmos valores nos dois adapters.
      const trackerInput = {
        type: 'TASK' as const,
        title: 'Tracker',
        status: 'IN_PROGRESS' as const,
        assigneeLabel: 'Infra Vivo',
        actualStartDate: '2026-01-10',
        actualDueDate: '2026-01-20',
        externalSource: 'planilha',
        externalRef: 'parity-1',
      }
      const trackerSqlite = await sqlite.ports.unitOfWork.createItemWithRelations(
        { ...mutCtx, tenantId: tenantSqlite.id, actorUserId: userSqlite.id },
        { projectId: projectSqlite.id, ...trackerInput },
      )
      const trackerPg = await pg.ports.unitOfWork.createItemWithRelations(
        { ...mutCtx, tenantId: tenantPg.id, actorUserId: userPg.id },
        { projectId: projectPg.id, ...trackerInput },
      )
      for (const field of ['assigneeLabel', 'actualStartDate', 'actualDueDate', 'externalSource', 'externalRef', 'status'] as const) {
        expect(trackerSqlite[field]).toBe(trackerPg[field])
      }

      // Regressão: o update também precisa persistir os metadados do tracker.
      const trackerPatch = {
        actualStartDate: '2026-02-01',
        actualDueDate: '2026-02-10',
        assigneeLabel: 'Squad Técnica NT',
        externalSource: 'jira',
        externalRef: 'parity-1-updated',
      }
      const trackerUpdatedSqlite = await sqlite.ports.unitOfWork.updateItemWithRelations(
        { ...mutCtx, tenantId: tenantSqlite.id, actorUserId: userSqlite.id },
        projectSqlite.id, trackerSqlite.id, trackerPatch,
      )
      const trackerUpdatedPg = await pg.ports.unitOfWork.updateItemWithRelations(
        { ...mutCtx, tenantId: tenantPg.id, actorUserId: userPg.id },
        projectPg.id, trackerPg.id, trackerPatch,
      )
      expect(trackerUpdatedSqlite).not.toBeNull()
      expect(trackerUpdatedPg).not.toBeNull()
      for (const field of ['actualStartDate', 'actualDueDate', 'assigneeLabel', 'externalSource', 'externalRef'] as const) {
        expect(trackerUpdatedSqlite![field]).toBe(trackerPatch[field])
        expect(trackerUpdatedPg![field]).toBe(trackerPatch[field])
      }

      const childSqlite = await sqlite.ports.unitOfWork.createItemWithRelations(
        { ...mutCtx, tenantId: tenantSqlite.id, actorUserId: userSqlite.id },
        { projectId: projectSqlite.id, type: 'BUG', parentId: itemSqlite.id, title: 'Filho' },
      )
      const childPg = await pg.ports.unitOfWork.createItemWithRelations(
        { ...mutCtx, tenantId: tenantPg.id, actorUserId: userPg.id },
        { projectId: projectPg.id, type: 'BUG', parentId: itemPg.id, title: 'Filho' },
      )
      const newParentSqlite = await sqlite.ports.unitOfWork.createItemWithRelations(
        { ...mutCtx, tenantId: tenantSqlite.id, actorUserId: userSqlite.id },
        { projectId: projectSqlite.id, type: 'TASK', parentId: projectSqlite.simpleStoryId, ancestryPath: JSON.stringify([{ id: projectSqlite.simpleStoryId!, title: 'S', type: 'STORY' }]), title: 'Novo pai' },
      )
      const newParentPg = await pg.ports.unitOfWork.createItemWithRelations(
        { ...mutCtx, tenantId: tenantPg.id, actorUserId: userPg.id },
        { projectId: projectPg.id, type: 'TASK', parentId: projectPg.simpleStoryId, ancestryPath: JSON.stringify([{ id: projectPg.simpleStoryId!, title: 'S', type: 'STORY' }]), title: 'Novo pai' },
      )
      const secondParentSqlite = await sqlite.ports.unitOfWork.createItemWithRelations(
        { ...mutCtx, tenantId: tenantSqlite.id, actorUserId: userSqlite.id },
        { projectId: projectSqlite.id, type: 'TASK', parentId: projectSqlite.simpleStoryId, ancestryPath: JSON.stringify([{ id: projectSqlite.simpleStoryId!, title: 'S', type: 'STORY' }]), title: 'Segundo pai' },
      )
      const secondParentPg = await pg.ports.unitOfWork.createItemWithRelations(
        { ...mutCtx, tenantId: tenantPg.id, actorUserId: userPg.id },
        { projectId: projectPg.id, type: 'TASK', parentId: projectPg.simpleStoryId, ancestryPath: JSON.stringify([{ id: projectPg.simpleStoryId!, title: 'S', type: 'STORY' }]), title: 'Segundo pai' },
      )
      expect(await sqlite.ports.items.hasChildren({ ...ctx, tenantId: tenantSqlite.id }, projectSqlite.id, itemSqlite.id)).toBe(true)
      expect(await pg.ports.items.hasChildren({ ...ctx, tenantId: tenantPg.id }, projectPg.id, itemPg.id)).toBe(true)
      expect((await sqlite.ports.items.listSubtree({ ...ctx, tenantId: tenantSqlite.id }, projectSqlite.id, itemSqlite.id)).map(row => row.id))
        .toEqual([itemSqlite.id, childSqlite.id])
      expect((await pg.ports.items.listSubtree({ ...ctx, tenantId: tenantPg.id }, projectPg.id, itemPg.id)).map(row => row.id))
        .toEqual([itemPg.id, childPg.id])
      expect(await pg.ports.items.listSubtree({ ...ctx, tenantId: 'other-tenant' }, projectPg.id, itemPg.id)).toEqual([])
      await expect(pg.ports.items.listSubtree({ ...ctx, tenantId: tenantPg.id }, projectPg.id, itemPg.id, 0))
        .rejects.toThrow('MAX_ANCESTRY_DEPTH')
      await sqlite.ports.unitOfWork.reparentSubtree({ ...mutCtx, tenantId: tenantSqlite.id, actorUserId: userSqlite.id }, projectSqlite.id, itemSqlite.id, newParentSqlite.id)
      await pg.ports.unitOfWork.reparentSubtree({ ...mutCtx, tenantId: tenantPg.id, actorUserId: userPg.id }, projectPg.id, itemPg.id, newParentPg.id)
      const movedSqlite = await sqlite.ports.items.listSubtree({ ...ctx, tenantId: tenantSqlite.id }, projectSqlite.id, itemSqlite.id)
      const movedPg = await pg.ports.items.listSubtree({ ...ctx, tenantId: tenantPg.id }, projectPg.id, itemPg.id)
      const displayPath = (path: string) => (JSON.parse(path) as Array<{ id: string; title: string; type: string }>).map(node => [node.title, node.type])
      expect(movedSqlite.map(row => displayPath(row.ancestryPath))).toEqual(movedPg.map(row => displayPath(row.ancestryPath)))
      expect((JSON.parse(movedPg[1]!.ancestryPath) as Array<{ id: string }>).map(node => node.id))
        .toEqual([projectPg.simpleStoryId!, newParentPg.id, itemPg.id])
      await sqlite.ports.unitOfWork.updateItemWithRelations(
        { ...mutCtx, tenantId: tenantSqlite.id, actorUserId: userSqlite.id }, projectSqlite.id, itemSqlite.id, { parentId: secondParentSqlite.id },
      )
      await pg.ports.unitOfWork.updateItemWithRelations(
        { ...mutCtx, tenantId: tenantPg.id, actorUserId: userPg.id }, projectPg.id, itemPg.id, { parentId: secondParentPg.id },
      )
      const updatedSqlite = await sqlite.ports.items.getItem({ ...ctx, tenantId: tenantSqlite.id }, projectSqlite.id, childSqlite.id)
      const updatedPg = await pg.ports.items.getItem({ ...ctx, tenantId: tenantPg.id }, projectPg.id, childPg.id)
      expect(displayPath(updatedSqlite!.ancestryPath)).toEqual(displayPath(updatedPg!.ancestryPath))
      // Listar itens
      const itemsSqlite = await sqlite.ports.items.listItems({ ...ctx, tenantId: tenantSqlite.id }, projectSqlite.id)
      const itemsPg = await pg.ports.items.listItems({ ...ctx, tenantId: tenantPg.id }, projectPg.id)
      expect(itemsSqlite.length).toBe(itemsPg.length)
      expect(await pg.ports.unitOfWork.deleteItemSubtree(
        { ...mutCtx, tenantId: tenantPg.id, actorUserId: userPg.id }, projectPg.id, itemPg.id,
      )).toEqual([itemPg.id, childPg.id])
      expect((await pg.ports.items.listItems({ ...ctx, tenantId: tenantPg.id }, projectPg.id)).map(row => row.id))
        .not.toContain(itemPg.id)
    } finally {
      sqlite.cleanup()
      pg.cleanup()
    }
  })

  // Reordenação vertical: o endpoint PATCH /items/reorder usa o port `items`
  // (não o unitOfWork), então o ADVANCED precisa da mesma implementação do SIMPLE.
  test('reordenação de itens persiste a mesma ordem nos dois adapters', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      const ctx = makeContext('tenant-1')
      const mutCtx = makeMutationContext('tenant-1')

      const tenantSqlite = await sqlite.ports.tenants.createTenant({ name: 'T', slug: `reorder-sqlite-${crypto.randomUUID()}` })
      const tenantPg = await pg.ports.tenants.createTenant({ name: 'T', slug: `reorder-pg-${crypto.randomUUID()}` })
      const userSqlite = await sqlite.ports.identity.createUser({ ...ctx, tenantId: tenantSqlite.id }, { email: 'r@a.com', passwordHash: 'h', name: 'R', globalGroup: 'ADMIN' })
      const userPg = await pg.ports.identity.createUser({ ...ctx, tenantId: tenantPg.id }, { email: 'r@a.com', passwordHash: 'h', name: 'R', globalGroup: 'ADMIN' })
      const projectSqlite = await sqlite.ports.unitOfWork.createProjectAggregate(
        { ...mutCtx, tenantId: tenantSqlite.id, actorUserId: userSqlite.id },
        { project: { name: 'P', boardMode: 'SIMPLE' }, defaultColumns: [{ name: 'To Do', baseStatus: 'NOT_STARTED' }], defaultModuleName: 'G', simpleStoryTitle: 'S' },
      )
      const projectPg = await pg.ports.unitOfWork.createProjectAggregate(
        { ...mutCtx, tenantId: tenantPg.id, actorUserId: userPg.id },
        { project: { name: 'P', boardMode: 'SIMPLE' }, defaultColumns: [{ name: 'To Do', baseStatus: 'NOT_STARTED' }], defaultModuleName: 'G', simpleStoryTitle: 'S' },
      )
      const columnSqlite = (await sqlite.ports.projects.listColumns({ ...ctx, tenantId: tenantSqlite.id }, projectSqlite.id))[0]!
      const columnPg = (await pg.ports.projects.listColumns({ ...ctx, tenantId: tenantPg.id }, projectPg.id))[0]!

      const criar = async (ports: PersistencePorts, tenantId: string, userId: string, projectId: string, columnId: string, title: string) =>
        ports.unitOfWork.createItemWithRelations(
          { ...mutCtx, tenantId, actorUserId: userId },
          { projectId, type: 'TASK', title, columnId },
          { activity: 'Criado' },
        )
      const itemASqlite = await criar(sqlite.ports, tenantSqlite.id, userSqlite.id, projectSqlite.id, columnSqlite.id, 'A')
      const itemBSqlite = await criar(sqlite.ports, tenantSqlite.id, userSqlite.id, projectSqlite.id, columnSqlite.id, 'B')
      const itemCSqlite = await criar(sqlite.ports, tenantSqlite.id, userSqlite.id, projectSqlite.id, columnSqlite.id, 'C')
      const itemAPg = await criar(pg.ports, tenantPg.id, userPg.id, projectPg.id, columnPg.id, 'A')
      const itemBPg = await criar(pg.ports, tenantPg.id, userPg.id, projectPg.id, columnPg.id, 'B')
      const itemCPg = await criar(pg.ports, tenantPg.id, userPg.id, projectPg.id, columnPg.id, 'C')

      await Promise.all([
        sqlite.ports.items.reorderItems({ ...ctx, tenantId: tenantSqlite.id }, projectSqlite.id, columnSqlite.id, [itemCSqlite.id, itemASqlite.id, itemBSqlite.id]),
        pg.ports.items.reorderItems({ ...ctx, tenantId: tenantPg.id }, projectPg.id, columnPg.id, [itemCPg.id, itemAPg.id, itemBPg.id]),
      ])

      const ordem = async (ports: PersistencePorts, tenantId: string, projectId: string, columnId: string) =>
        (await ports.items.listItems({ ...ctx, tenantId }, projectId))
          .filter(item => item.columnId === columnId)
          .sort((left, right) => left.position - right.position)
          .map(item => [item.title, item.position])
      expect(await ordem(sqlite.ports, tenantSqlite.id, projectSqlite.id, columnSqlite.id))
        .toEqual(await ordem(pg.ports, tenantPg.id, projectPg.id, columnPg.id))
      expect((await ordem(pg.ports, tenantPg.id, projectPg.id, columnPg.id)).map(([title]) => title))
        .toEqual(['C', 'A', 'B'])

      // Card fora da coluna invalida a operação inteira, sem reescrever posições.
      await expect(pg.ports.items.reorderItems({ ...ctx, tenantId: tenantPg.id }, projectPg.id, columnPg.id, [itemAPg.id, projectPg.simpleStoryId!]))
        .rejects.toThrow('ITEM_NOT_IN_COLUMN')
      expect((await ordem(pg.ports, tenantPg.id, projectPg.id, columnPg.id)).map(([title]) => title))
        .toEqual(['C', 'A', 'B'])
    } finally {
      sqlite.cleanup()
      await pg.cleanup()
    }
  })

  // Os agregados de mutação (exclusão de projeto/módulo, arquivamento e conversão
  // de modo) eram stubs `NOT_IMPLEMENTED` no ADVANCED. Estes testes fixam a paridade
  // de comportamento com o adapter SQLite.
  test('arquivar e restaurar subárvore preservam status e relações nos dois adapters', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      const ctx = makeContext('tenant-1')
      const mutCtx = makeMutationContext('tenant-1')
      const tenantSqlite = await sqlite.ports.tenants.createTenant({ name: 'T', slug: `archive-sqlite-${crypto.randomUUID()}` })
      const tenantPg = await pg.ports.tenants.createTenant({ name: 'T', slug: `archive-pg-${crypto.randomUUID()}` })
      const userSqlite = await sqlite.ports.identity.createUser({ ...ctx, tenantId: tenantSqlite.id }, { email: 'a@a.com', passwordHash: 'h', name: 'A', globalGroup: 'ADMIN' })
      const userPg = await pg.ports.identity.createUser({ ...ctx, tenantId: tenantPg.id }, { email: 'a@a.com', passwordHash: 'h', name: 'A', globalGroup: 'ADMIN' })
      const projectSqlite = await sqlite.ports.unitOfWork.createProjectAggregate(
        { ...mutCtx, tenantId: tenantSqlite.id, actorUserId: userSqlite.id },
        { project: { name: 'P', boardMode: 'SIMPLE' }, defaultColumns: [{ name: 'To Do', baseStatus: 'NOT_STARTED' }], defaultModuleName: 'G', simpleStoryTitle: 'S' },
      )
      const projectPg = await pg.ports.unitOfWork.createProjectAggregate(
        { ...mutCtx, tenantId: tenantPg.id, actorUserId: userPg.id },
        { project: { name: 'P', boardMode: 'SIMPLE' }, defaultColumns: [{ name: 'To Do', baseStatus: 'NOT_STARTED' }], defaultModuleName: 'G', simpleStoryTitle: 'S' },
      )

      const criar = async (ports: PersistencePorts, tenantId: string, userId: string, projectId: string, input: { title: string; parentId?: string }) =>
        ports.unitOfWork.createItemWithRelations(
          { ...mutCtx, tenantId, actorUserId: userId },
          { projectId, type: 'TASK', title: input.title, parentId: input.parentId },
          { activity: 'Criado' },
        )
      const paiSqlite = await criar(sqlite.ports, tenantSqlite.id, userSqlite.id, projectSqlite.id, { title: 'Pai' })
      await criar(sqlite.ports, tenantSqlite.id, userSqlite.id, projectSqlite.id, { title: 'Filho', parentId: paiSqlite.id })
      const paiPg = await criar(pg.ports, tenantPg.id, userPg.id, projectPg.id, { title: 'Pai' })
      await criar(pg.ports, tenantPg.id, userPg.id, projectPg.id, { title: 'Filho', parentId: paiPg.id })

      const statusPorTitulo = async (ports: PersistencePorts, tenantId: string, projectId: string) =>
        Object.fromEntries((await ports.items.listItems({ ...ctx, tenantId }, projectId))
          .map(item => [item.title, item.status]))
      expect(await sqlite.ports.unitOfWork.archiveItemSubtree({ ...mutCtx, tenantId: tenantSqlite.id, actorUserId: userSqlite.id }, projectSqlite.id, paiSqlite.id))
        .toEqual([paiSqlite.id, expect.any(String)])
      expect(await pg.ports.unitOfWork.archiveItemSubtree({ ...mutCtx, tenantId: tenantPg.id, actorUserId: userPg.id }, projectPg.id, paiPg.id))
        .toEqual([paiPg.id, expect.any(String)])
      expect(await statusPorTitulo(sqlite.ports, tenantSqlite.id, projectSqlite.id))
        .toEqual(await statusPorTitulo(pg.ports, tenantPg.id, projectPg.id))
      expect(await statusPorTitulo(pg.ports, tenantPg.id, projectPg.id)).toEqual({ S: 'NOT_STARTED', Pai: 'ARCHIVED', Filho: 'ARCHIVED' })

      await sqlite.ports.unitOfWork.unarchiveItemSubtree({ ...mutCtx, tenantId: tenantSqlite.id, actorUserId: userSqlite.id }, projectSqlite.id, paiSqlite.id)
      await pg.ports.unitOfWork.unarchiveItemSubtree({ ...mutCtx, tenantId: tenantPg.id, actorUserId: userPg.id }, projectPg.id, paiPg.id)
      expect(await statusPorTitulo(sqlite.ports, tenantSqlite.id, projectSqlite.id))
        .toEqual(await statusPorTitulo(pg.ports, tenantPg.id, projectPg.id))
      expect(await statusPorTitulo(pg.ports, tenantPg.id, projectPg.id)).toEqual({ S: 'NOT_STARTED', Pai: 'NOT_STARTED', Filho: 'NOT_STARTED' })
    } finally {
      sqlite.cleanup()
      await pg.cleanup()
    }
  })

  test('excluir módulo em cascata remove épicos e descendentes nos dois adapters', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      const ctx = makeContext('tenant-1')
      const mutCtx = makeMutationContext('tenant-1')
      const tenantSqlite = await sqlite.ports.tenants.createTenant({ name: 'T', slug: `module-sqlite-${crypto.randomUUID()}` })
      const tenantPg = await pg.ports.tenants.createTenant({ name: 'T', slug: `module-pg-${crypto.randomUUID()}` })
      const userSqlite = await sqlite.ports.identity.createUser({ ...ctx, tenantId: tenantSqlite.id }, { email: 'a@a.com', passwordHash: 'h', name: 'A', globalGroup: 'ADMIN' })
      const userPg = await pg.ports.identity.createUser({ ...ctx, tenantId: tenantPg.id }, { email: 'a@a.com', passwordHash: 'h', name: 'A', globalGroup: 'ADMIN' })
      const projetoHierarquico = { project: { name: 'P', boardMode: 'HIERARCHICAL' as const }, defaultColumns: [], defaultModuleName: 'Geral', simpleStoryTitle: 'S' }
      const projectSqlite = await sqlite.ports.unitOfWork.createProjectAggregate({ ...mutCtx, tenantId: tenantSqlite.id, actorUserId: userSqlite.id }, projetoHierarquico)
      const projectPg = await pg.ports.unitOfWork.createProjectAggregate({ ...mutCtx, tenantId: tenantPg.id, actorUserId: userPg.id }, projetoHierarquico)
      const moduleSqlite = (await sqlite.ports.projects.listModules({ ...ctx, tenantId: tenantSqlite.id }, projectSqlite.id))[0]!
      const modulePg = (await pg.ports.projects.listModules({ ...ctx, tenantId: tenantPg.id }, projectPg.id))[0]!

      const criar = async (ports: PersistencePorts, tenantId: string, userId: string, projectId: string, input: { type: 'EPIC' | 'STORY' | 'TASK'; title: string; parentId?: string; moduleId?: string }) =>
        ports.unitOfWork.createItemWithRelations(
          { ...mutCtx, tenantId, actorUserId: userId },
          { projectId, type: input.type, title: input.title, parentId: input.parentId, moduleId: input.moduleId },
          { activity: 'Criado' },
        )
      for (const [ports, tenantId, userId, projectId, moduleId] of [
        [sqlite.ports, tenantSqlite.id, userSqlite.id, projectSqlite.id, moduleSqlite.id] as const,
        [pg.ports, tenantPg.id, userPg.id, projectPg.id, modulePg.id] as const,
      ]) {
        const epic = await criar(ports, tenantId, userId, projectId, { type: 'EPIC', title: 'Épico', moduleId })
        const story = await criar(ports, tenantId, userId, projectId, { type: 'STORY', title: 'História', parentId: epic.id })
        await criar(ports, tenantId, userId, projectId, { type: 'TASK', title: 'Tarefa', parentId: story.id })
      }

      const remover = async (ports: PersistencePorts, tenantId: string, userId: string, projectId: string, moduleId: string) =>
        ports.unitOfWork.deleteModuleAggregate({ ...mutCtx, tenantId, actorUserId: userId }, projectId, moduleId, { cascade: true })
      expect(await remover(sqlite.ports, tenantSqlite.id, userSqlite.id, projectSqlite.id, moduleSqlite.id))
        .toEqual(await remover(pg.ports, tenantPg.id, userPg.id, projectPg.id, modulePg.id))
      expect(await pg.ports.items.listItems({ ...ctx, tenantId: tenantPg.id }, projectPg.id)).toEqual([])
      expect(await pg.ports.projects.listModules({ ...ctx, tenantId: tenantPg.id }, projectPg.id)).toEqual([])
    } finally {
      sqlite.cleanup()
      await pg.cleanup()
    }
  })

  test('excluir projeto remove itens, módulos e o próprio projeto nos dois adapters', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      const ctx = makeContext('tenant-1')
      const mutCtx = makeMutationContext('tenant-1')
      const tenantSqlite = await sqlite.ports.tenants.createTenant({ name: 'T', slug: `project-del-sqlite-${crypto.randomUUID()}` })
      const tenantPg = await pg.ports.tenants.createTenant({ name: 'T', slug: `project-del-pg-${crypto.randomUUID()}` })
      const userSqlite = await sqlite.ports.identity.createUser({ ...ctx, tenantId: tenantSqlite.id }, { email: 'a@a.com', passwordHash: 'h', name: 'A', globalGroup: 'ADMIN' })
      const userPg = await pg.ports.identity.createUser({ ...ctx, tenantId: tenantPg.id }, { email: 'a@a.com', passwordHash: 'h', name: 'A', globalGroup: 'ADMIN' })
      const entrada = { project: { name: 'P', boardMode: 'HIERARCHICAL' as const }, defaultColumns: [{ name: 'To Do', baseStatus: 'NOT_STARTED' as const }], defaultModuleName: 'Geral', simpleStoryTitle: 'S' }
      const projectSqlite = await sqlite.ports.unitOfWork.createProjectAggregate({ ...mutCtx, tenantId: tenantSqlite.id, actorUserId: userSqlite.id }, entrada)
      const projectPg = await pg.ports.unitOfWork.createProjectAggregate({ ...mutCtx, tenantId: tenantPg.id, actorUserId: userPg.id }, entrada)
      for (const [ports, tenantId, userId, projectId] of [
        [sqlite.ports, tenantSqlite.id, userSqlite.id, projectSqlite.id] as const,
        [pg.ports, tenantPg.id, userPg.id, projectPg.id] as const,
      ]) {
        await ports.unitOfWork.createItemWithRelations({ ...mutCtx, tenantId, actorUserId: userId }, { projectId, type: 'TASK', title: 'Card' }, { activity: 'Criado' })
      }

      await sqlite.ports.unitOfWork.deleteProjectAggregate({ ...mutCtx, tenantId: tenantSqlite.id, actorUserId: userSqlite.id }, projectSqlite.id)
      await pg.ports.unitOfWork.deleteProjectAggregate({ ...mutCtx, tenantId: tenantPg.id, actorUserId: userPg.id }, projectPg.id)
      expect(await sqlite.ports.projects.getProject({ ...ctx, tenantId: tenantSqlite.id }, projectSqlite.id)).toBeNull()
      expect(await pg.ports.projects.getProject({ ...ctx, tenantId: tenantPg.id }, projectPg.id)).toBeNull()
      expect(await pg.ports.items.listItems({ ...ctx, tenantId: tenantPg.id }, projectPg.id)).toEqual([])
      expect(await pg.ports.projects.listModules({ ...ctx, tenantId: tenantPg.id }, projectPg.id)).toEqual([])
    } finally {
      sqlite.cleanup()
      await pg.cleanup()
    }
  })

  test('conversão de modo do board reorganiza hierarquia nos dois adapters', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      const ctx = makeContext('tenant-1')
      const mutCtx = makeMutationContext('tenant-1')
      const tenantSqlite = await sqlite.ports.tenants.createTenant({ name: 'T', slug: `convert-sqlite-${crypto.randomUUID()}` })
      const tenantPg = await pg.ports.tenants.createTenant({ name: 'T', slug: `convert-pg-${crypto.randomUUID()}` })
      const userSqlite = await sqlite.ports.identity.createUser({ ...ctx, tenantId: tenantSqlite.id }, { email: 'a@a.com', passwordHash: 'h', name: 'A', globalGroup: 'ADMIN' })
      const userPg = await pg.ports.identity.createUser({ ...ctx, tenantId: tenantPg.id }, { email: 'a@a.com', passwordHash: 'h', name: 'A', globalGroup: 'ADMIN' })

      const resumo = async (ports: PersistencePorts, tenantId: string, projectId: string) => {
        const itens = await ports.items.listItems({ ...ctx, tenantId }, projectId)
        const porId = new Map(itens.map(item => [item.id, item]))
        return {
          modo: (await ports.projects.getProject({ ...ctx, tenantId }, projectId))?.boardMode,
          tipos: itens.map(item => `${item.type}:${item.title}`).sort(),
          pais: itens.map(item => `${item.title}<-${item.parentId ? porId.get(item.parentId)?.title ?? '?' : 'null'}`).sort(),
          modulos: (await ports.projects.listModules({ ...ctx, tenantId }, projectId)).length,
        }
      }
      const criar = async (ports: PersistencePorts, tenantId: string, userId: string, projectId: string, input: { type: 'EPIC' | 'STORY' | 'TASK'; title: string; parentId?: string; moduleId?: string }) =>
        ports.unitOfWork.createItemWithRelations(
          { ...mutCtx, tenantId, actorUserId: userId },
          { projectId, type: input.type, title: input.title, parentId: input.parentId, moduleId: input.moduleId },
          { activity: 'Criado' },
        )

      // HIERARCHICAL → SIMPLE
      const entradaHierarquica = { project: { name: 'P', boardMode: 'HIERARCHICAL' as const }, defaultColumns: [], defaultModuleName: 'Geral', simpleStoryTitle: 'S' }
      const hierSqlite = await sqlite.ports.unitOfWork.createProjectAggregate({ ...mutCtx, tenantId: tenantSqlite.id, actorUserId: userSqlite.id }, entradaHierarquica)
      const hierPg = await pg.ports.unitOfWork.createProjectAggregate({ ...mutCtx, tenantId: tenantPg.id, actorUserId: userPg.id }, entradaHierarquica)
      for (const [ports, tenantId, userId, projectId] of [
        [sqlite.ports, tenantSqlite.id, userSqlite.id, hierSqlite.id] as const,
        [pg.ports, tenantPg.id, userPg.id, hierPg.id] as const,
      ]) {
        const moduleId = (await ports.projects.listModules({ ...ctx, tenantId }, projectId))[0]!.id
        const epic = await criar(ports, tenantId, userId, projectId, { type: 'EPIC', title: 'Épico', moduleId })
        const story = await criar(ports, tenantId, userId, projectId, { type: 'STORY', title: 'História', parentId: epic.id })
        await criar(ports, tenantId, userId, projectId, { type: 'TASK', title: 'Tarefa', parentId: story.id })
      }
      await sqlite.ports.unitOfWork.convertProjectBoardMode({ ...mutCtx, tenantId: tenantSqlite.id, actorUserId: userSqlite.id }, hierSqlite.id, 'SIMPLE')
      await pg.ports.unitOfWork.convertProjectBoardMode({ ...mutCtx, tenantId: tenantPg.id, actorUserId: userPg.id }, hierPg.id, 'SIMPLE')
      expect(await resumo(sqlite.ports, tenantSqlite.id, hierSqlite.id))
        .toEqual(await resumo(pg.ports, tenantPg.id, hierPg.id))
      expect(await resumo(pg.ports, tenantPg.id, hierPg.id)).toMatchObject({
        modo: 'SIMPLE',
        modulos: 0,
        tipos: ['STORY:Fluxo contínuo', 'TASK:Tarefa'],
        pais: ['Fluxo contínuo<-null', 'Tarefa<-Fluxo contínuo'],
      })

      // SIMPLE → HIERARCHICAL
      const entradaSimples = { project: { name: 'P2', boardMode: 'SIMPLE' as const }, defaultColumns: [], defaultModuleName: 'Geral', simpleStoryTitle: 'Fluxo' }
      const simplesSqlite = await sqlite.ports.unitOfWork.createProjectAggregate({ ...mutCtx, tenantId: tenantSqlite.id, actorUserId: userSqlite.id }, entradaSimples)
      const simplesPg = await pg.ports.unitOfWork.createProjectAggregate({ ...mutCtx, tenantId: tenantPg.id, actorUserId: userPg.id }, entradaSimples)
      await criar(sqlite.ports, tenantSqlite.id, userSqlite.id, simplesSqlite.id, { type: 'TASK', title: 'Tarefa' })
      await criar(pg.ports, tenantPg.id, userPg.id, simplesPg.id, { type: 'TASK', title: 'Tarefa' })
      await sqlite.ports.unitOfWork.convertProjectBoardMode({ ...mutCtx, tenantId: tenantSqlite.id, actorUserId: userSqlite.id }, simplesSqlite.id, 'HIERARCHICAL')
      await pg.ports.unitOfWork.convertProjectBoardMode({ ...mutCtx, tenantId: tenantPg.id, actorUserId: userPg.id }, simplesPg.id, 'HIERARCHICAL')
      expect(await resumo(sqlite.ports, tenantSqlite.id, simplesSqlite.id))
        .toEqual(await resumo(pg.ports, tenantPg.id, simplesPg.id))
      const hierarquico = await resumo(pg.ports, tenantPg.id, simplesPg.id)
      expect(hierarquico.modo).toBe('HIERARCHICAL')
      expect(hierarquico.modulos).toBe(1)
      expect(hierarquico.tipos).toEqual(['EPIC:Fluxo contínuo', 'STORY:Fluxo', 'TASK:Tarefa'])
      expect(hierarquico.pais).toEqual(['Fluxo contínuo<-null', 'Fluxo<-Fluxo contínuo', 'Tarefa<-Fluxo'])
    } finally {
      sqlite.cleanup()
      await pg.cleanup()
    }
  })

  // P2 — preferências do usuário no servidor: mesmo padrão, mesma gravação e
  // mesma leitura (só overrides; nulo = padrão) nos dois adapters.
  test('preferências de abertura do card e atalhos persistem igual nos dois adapters', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      const ctx = makeContext('tenant-1')
      const tenantSqlite = await sqlite.ports.tenants.createTenant({ name: 'T', slug: `prefs-sqlite-${crypto.randomUUID()}` })
      const tenantPg = await pg.ports.tenants.createTenant({ name: 'T', slug: `prefs-pg-${crypto.randomUUID()}` })
      const entrada = { name: 'Prefs', email: `prefs-${crypto.randomUUID()}@test.local`, globalGroup: 'TEAM_MEMBER' as const, passwordHash: 'hash' }
      const userSqlite = await sqlite.ports.identity.createUser({ ...ctx, tenantId: tenantSqlite.id }, entrada)
      const userPg = await pg.ports.identity.createUser({ ...ctx, tenantId: tenantPg.id }, { ...entrada, email: `pg-${entrada.email}` })
      const resumo = (user: { cardOpenMode: unknown; keyboardShortcuts: unknown } | null) => user && ({ cardOpenMode: user.cardOpenMode, keyboardShortcuts: user.keyboardShortcuts })

      expect(resumo(userSqlite)).toEqual({ cardOpenMode: 'modal', keyboardShortcuts: { enabled: true, keys: {} } })
      expect(resumo(userPg)).toEqual(resumo(userSqlite))

      const patch = { cardOpenMode: 'drawer' as const, keyboardShortcuts: { enabled: false, keys: { create: 'N' } } }
      const atualizadoSqlite = await sqlite.ports.identity.updateUserPreferences({ ...ctx, tenantId: tenantSqlite.id }, userSqlite.id, patch)
      const atualizadoPg = await pg.ports.identity.updateUserPreferences({ ...ctx, tenantId: tenantPg.id }, userPg.id, patch)
      expect(resumo(atualizadoSqlite)).toEqual(patch)
      expect(resumo(atualizadoPg)).toEqual(patch)
      expect(resumo(await pg.ports.identity.findUser({ ...ctx, tenantId: tenantPg.id }, userPg.id))).toEqual(patch)

      const padrao = { keyboardShortcuts: { enabled: true, keys: {} } }
      await sqlite.ports.identity.updateUserPreferences({ ...ctx, tenantId: tenantSqlite.id }, userSqlite.id, padrao)
      await pg.ports.identity.updateUserPreferences({ ...ctx, tenantId: tenantPg.id }, userPg.id, padrao)
      const bruto = await pg.pool.query('SELECT keyboard_shortcuts FROM users WHERE id = $1', [userPg.id])
      expect(bruto.rows[0]?.keyboard_shortcuts).toBeNull()
      expect(resumo(await pg.ports.identity.findUser({ ...ctx, tenantId: tenantPg.id }, userPg.id)))
        .toEqual(resumo(await sqlite.ports.identity.findUser({ ...ctx, tenantId: tenantSqlite.id }, userSqlite.id)))
    } finally {
      sqlite.cleanup()
      await pg.cleanup()
    }
  })

  test('listagem administrativa de usuários ordena, filtra e pagina igual nos dois adapters', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      const ctx = makeContext('tenant-1')
      const tenantSqlite = await sqlite.ports.tenants.createTenant({ name: 'T', slug: `users-sqlite-${crypto.randomUUID()}` })
      const tenantPg = await pg.ports.tenants.createTenant({ name: 'T', slug: `users-pg-${crypto.randomUUID()}` })
      const entrada = [
        { name: 'Álvaro Silva', email: 'alvaro@test.local', globalGroup: 'TEAM_MEMBER' as const },
        { name: 'ana Souza', email: 'ana@test.local', globalGroup: 'MANAGER' as const },
        { name: 'Bruno Lima', email: 'bruno@test.local', globalGroup: 'MANAGER' as const },
        { name: 'Zélia Prado', email: 'zelia@test.local', globalGroup: 'TEAM_MEMBER' as const },
      ]
      for (const user of entrada) {
        await sqlite.ports.identity.createUser({ ...ctx, tenantId: tenantSqlite.id }, { ...user, passwordHash: 'hash' })
        await pg.ports.identity.createUser({ ...ctx, tenantId: tenantPg.id }, { ...user, passwordHash: 'hash' })
      }

      const consultar = (ports: PersistencePorts, tenantId: string, query: { q?: string; globalGroup?: 'MANAGER'; limit: number; offset: number }) =>
        ports.identity.listUsersPage({ ...ctx, tenantId }, query)
      const resumo = async (ports: PersistencePorts, tenantId: string, query: { q?: string; globalGroup?: 'MANAGER'; limit: number; offset: number }) => {
        const page = await consultar(ports, tenantId, query)
        return { nomes: page.items.map(user => user.name), total: page.total }
      }
      const queries = [
        { limit: 4, offset: 0 },
        { limit: 2, offset: 2 },
        { q: 'alvaro', limit: 10, offset: 0 },
        { q: 'ana', limit: 10, offset: 0 },
        { globalGroup: 'MANAGER' as const, limit: 10, offset: 0 },
      ]
      for (const query of queries) {
        expect(await resumo(sqlite.ports, tenantSqlite.id, query))
          .toEqual(await resumo(pg.ports, tenantPg.id, query))
      }
      expect(await resumo(pg.ports, tenantPg.id, { limit: 4, offset: 0 }))
        .toEqual({ nomes: ['Álvaro Silva', 'ana Souza', 'Bruno Lima', 'Zélia Prado'], total: 4 })
    } finally {
      sqlite.cleanup()
      await pg.cleanup()
    }
  })

  test('PostgreSQL carrega subárvore profunda em número constante de leituras', async () => {
    const pg = await setupPostgres()
    try {
      const tenant = await pg.ports.tenants.createTenant({ name: 'Tenant query-count', slug: 'tenant-query-count' })
      const ctx = makeContext(tenant.id)
      const mutation = makeMutationContext(tenant.id)
      const user = await pg.ports.identity.createUser(ctx, { email: 'query-count@example.test', name: 'Query count', passwordHash: 'hash', globalGroup: 'ADMIN' })
      const project = await pg.ports.unitOfWork.createProjectAggregate({ ...mutation, actorUserId: user.id }, {
        project: { name: 'Árvore profunda', boardMode: 'SIMPLE' },
        defaultColumns: [], defaultModuleName: 'Geral', simpleStoryTitle: 'Raiz',
      })
      const rootId = project.simpleStoryId!
      const now = new Date().toISOString()
      let parentId = rootId
      for (let depth = 1; depth <= 40; depth += 1) {
        const id = `query-node-${depth}`
        await pg.pool.query(
          `INSERT INTO items (id, tenant_id, project_id, type, parent_id, ancestry_path, title, status, priority, position, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, '[]', $6, 'NOT_STARTED', 'MEDIUM', $7, $8, $8)`,
          [id, tenant.id, project.id, depth % 2 ? 'TASK' : 'BUG', parentId, id, depth, now],
        )
        parentId = id
      }

      let queryCount = 0
      const instrumented = pg.pool as unknown as { query: (...args: unknown[]) => Promise<unknown> }
      const originalQuery = instrumented.query.bind(pg.pool)
      instrumented.query = async (...args: unknown[]) => {
        queryCount += 1
        return originalQuery(...args)
      }
      const subtree = await pg.ports.items.listSubtree(ctx, project.id, rootId)
      expect(subtree).toHaveLength(41)
      expect(queryCount).toBeLessThanOrEqual(2)

      queryCount = 0
      expect(await pg.ports.items.hasChildren(ctx, project.id, rootId)).toBe(true)
      expect(queryCount).toBe(1)
    } finally {
      await pg.cleanup()
    }
  })

  test('abrir sprint PostgreSQL captura folhas com número constante de queries', async () => {
    const pg = await setupPostgres()
    try {
      const tenant = await pg.ports.tenants.createTenant({ name: 'Tenant sprint-batch', slug: 'tenant-sprint-batch' })
      const ctx = makeContext(tenant.id)
      const mutation = makeMutationContext(tenant.id)
      const user = await pg.ports.identity.createUser(ctx, { email: 'sprint-batch@example.test', name: 'Sprint batch', passwordHash: 'hash', globalGroup: 'ADMIN' })
      const project = await pg.ports.unitOfWork.createProjectAggregate({ ...mutation, actorUserId: user.id }, {
        project: { name: 'Sprint batch', boardMode: 'SIMPLE' },
        defaultColumns: [], defaultModuleName: 'Geral', simpleStoryTitle: 'Raiz',
      })
      const sprint = await pg.ports.planning.createSprint(ctx, project.id, {
        name: 'Abertura set-based', startDate: '2026-01-01', endDate: '2026-01-14', status: 'PROPOSED',
      })
      const now = new Date().toISOString()
      const leafIds: string[] = []
      for (let index = 0; index < 30; index += 1) {
        const itemId = `sprint-batch-${index}`
        leafIds.push(itemId)
        await pg.pool.query(
          `INSERT INTO items (id, tenant_id, project_id, type, parent_id, ancestry_path, title, status, priority, position, created_at, updated_at)
           VALUES ($1, $2, $3, 'TASK', $4, '[]', $1, 'NOT_STARTED', 'MEDIUM', $5, $6, $6)`,
          [itemId, tenant.id, project.id, project.simpleStoryId, index + 1, now],
        )
        await pg.ports.planning.addItemSprint(ctx, project.id, itemId, sprint.id)
      }
      const parentId = 'sprint-batch-parent'
      const childId = 'sprint-batch-child'
      await pg.pool.query(
        `INSERT INTO items (id, tenant_id, project_id, type, parent_id, ancestry_path, title, status, priority, position, created_at, updated_at)
         VALUES ($1, $2, $3, 'TASK', $4, '[]', 'Parent', 'NOT_STARTED', 'MEDIUM', 40, $5, $5),
                ($6, $2, $3, 'BUG', $1, '[]', 'Child', 'NOT_STARTED', 'MEDIUM', 41, $5, $5)`,
        [parentId, tenant.id, project.id, project.simpleStoryId, now, childId],
      )
      await pg.ports.planning.addItemSprint(ctx, project.id, parentId, sprint.id)
      await pg.ports.planning.addItemSprint(ctx, project.id, childId, sprint.id)

      await pg.ports.planning.transitionSprint(ctx, project.id, sprint.id, 'OPEN')
      const rows = await pg.pool.query('SELECT item_id FROM sprint_cycle_items WHERE tenant_id = $1 AND project_id = $2', [tenant.id, project.id])
      const captured = (rows.rows as Array<{ item_id: string }>).map(row => row.item_id)
      expect(captured.sort()).toEqual([...leafIds, childId].sort())
      expect(captured).not.toContain(parentId)
    } finally {
      await pg.cleanup()
    }
  })

  test('consulta de lacunas produz o mesmo total e grupos nos dois adapters e isola o resultado por ator', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      const where = { field: null, operator: 'ANY' as const, value: null, conditions: [
        { field: 'dueDate' as const, operator: 'IS_EMPTY' as const, value: null, conditions: null },
        { field: 'points' as const, operator: 'IS_EMPTY' as const, value: null, conditions: null },
      ] }
      const seed = async (ports: PersistencePorts, tenantId: string, userId: string, suffix: string) => {
        const ctx = { tenantId, actorUserId: userId, actorKind: 'USER' as const }
        const mut = { ...ctx, mutation: { origin: 'REST', actorType: 'HUMAN' as const, actorSource: 'REST' as const, actorLabel: null } }
        const project = await ports.unitOfWork.createProjectAggregate(mut, {
          project: { name: `P-${suffix}`, boardMode: 'SIMPLE' }, defaultColumns: [{ name: 'To Do', baseStatus: 'NOT_STARTED' }], defaultModuleName: 'G', simpleStoryTitle: 'S',
        })
        const empty = await ports.unitOfWork.createItemWithRelations(mut, { projectId: project.id, type: 'TASK', title: 'empty' })
        const zero = await ports.unitOfWork.createItemWithRelations(mut, { projectId: project.id, type: 'TASK', title: 'zero', points: 0 })
        await ports.unitOfWork.updateItemWithRelations(mut, project.id, zero.id, { dueDate: '2026-10-20' })
        const half = await ports.unitOfWork.createItemWithRelations(mut, { projectId: project.id, type: 'BUG', title: 'half' })
        await ports.unitOfWork.updateItemWithRelations(mut, project.id, half.id, { dueDate: '2026-10-20' })
        const snapshot = await ports.planningGapSnapshots.capture(ctx, { projectId: project.id, scope: null, where, limit: 50, referenceDate: null, timeZone: null })
        return { ctx, project, snapshot, ids: [empty.id, zero.id, half.id].sort() }
      }
      const tenantSqlite = await sqlite.ports.tenants.createTenant({ name: 'T', slug: `t-${crypto.randomUUID()}` })
      const tenantPg = await pg.ports.tenants.createTenant({ name: 'T', slug: `t-${crypto.randomUUID()}` })
      const userSqlite = await sqlite.ports.identity.createUser({ tenantId: tenantSqlite.id, actorUserId: null, actorKind: 'SYSTEM' }, { email: 'gaps@test.local', passwordHash: 'h', name: 'A', globalGroup: 'ADMIN' })
      const userPg = await pg.ports.identity.createUser({ tenantId: tenantPg.id, actorUserId: null, actorKind: 'SYSTEM' }, { email: 'gaps@test.local', passwordHash: 'h', name: 'A', globalGroup: 'ADMIN' })
      const left = await seed(sqlite.ports, tenantSqlite.id, userSqlite.id, 'sqlite')
      const right = await seed(pg.ports, tenantPg.id, userPg.id, 'pg')

      expect(left.snapshot.totalDistinct).toBe(2)
      expect(right.snapshot.totalDistinct).toBe(2)
      expect(left.snapshot.groups).toEqual(right.snapshot.groups)
      expect(left.snapshot.items.map(item => item.title).sort()).toEqual(right.snapshot.items.map(item => item.title).sort())

      // O resultado é vinculado ao ator: outro usuário não o acessa.
      const other = await pg.ports.identity.createUser({ tenantId: tenantPg.id, actorUserId: null, actorKind: 'SYSTEM' }, { email: 'other@test.local', passwordHash: 'h', name: 'B', globalGroup: 'ADMIN' })
      const otherCtx = { tenantId: tenantPg.id, actorUserId: other.id, actorKind: 'USER' as const }
      expect(await pg.ports.planningGapSnapshots.get(otherCtx, right.project.id, right.snapshot.resultId)).toBeNull()
      // E o acesso revogado de tenant distinto também não expõe o resultado.
      expect(await pg.ports.planningGapSnapshots.get({ ...otherCtx, tenantId: 'other-tenant' }, right.project.id, right.snapshot.resultId)).toBeNull()
    } finally {
      sqlite.cleanup()
      await pg.cleanup()
    }
  })

  test('duplicação HIERARCHICAL copia a subárvore limpa, sem defaults, e replay devolve os mesmos IDs', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      const left = await seedDuplication(sqlite.ports, 'HIERARCHICAL')
      const right = await seedDuplication(pg.ports, 'HIERARCHICAL')
      // Equivalência de forma entre adapters (IDs diferem por natureza).
      expect(left.copies).toEqual(right.copies)
      expect(left.copiedChecklists).toEqual(right.copiedChecklists)
      expect(left.copiedLinks).toEqual(right.copiedLinks)
      expect(left.result.createdItemIds).toHaveLength(3)
      expect(left.copies.every(copy => copy?.status === 'NOT_STARTED')).toBe(true)
      expect(left.copies.every(copy => copy?.hasColumn === true)).toBe(true)
      expect(left.copiedTaskLogCount).toBe(0)
      // Sprint CLEAR: nenhum vínculo de sprint foi copiado mesmo com sprint vigente.
      expect(left.copiedSprintCount).toBe(0)
      // Checklist reiniciada, mantendo descrição e limpando data/estado.
      expect(left.copiedChecklists[0]?.steps[0]).toEqual({ text: 'done', checked: false, dueDate: null, description: 'd' })
      // Links copiados como metadados.
      expect(left.copiedLinks).toEqual([{ name: 'ref', url: 'https://x.test/a' }])
      // Replay idempotente devolve o mesmo mapa sem criar estrutura nova.
      expect((left.replay as typeof left.result).itemMap).toEqual(left.result.itemMap)
    } finally {
      sqlite.cleanup()
      await pg.cleanup()
    }
  })

  test('duplicação SIMPLE copia descendentes para a STORY fixa sem criar nova história', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      const left = await seedDuplication(sqlite.ports, 'SIMPLE')
      const right = await seedDuplication(pg.ports, 'SIMPLE')
      expect(left.copies).toEqual(right.copies)
      expect(left.result.createdItemIds).toHaveLength(2)
      expect(left.copies.every(copy => copy?.type !== 'STORY' && copy?.type !== 'EPIC')).toBe(true)
      expect(left.copies.every(copy => copy?.hasParent === true)).toBe(true)
    } finally {
      sqlite.cleanup()
      await pg.cleanup()
    }
  })

  test('transição de sprint é equivalente entre adapters (carry-over aditivo + fechamento)', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      const run = async (ports: PersistencePorts) => {
        const tenant = await ports.tenants.createTenant({ name: 'Tr', slug: `tr-${crypto.randomUUID()}` })
        const system: PersistenceContext = { tenantId: tenant.id, actorUserId: null, actorKind: 'SYSTEM', globalGroup: 'ADMIN' }
        const user = await ports.identity.createUser(system, { email: `tr-${crypto.randomUUID()}@test.local`, passwordHash: 'h', name: 'T', globalGroup: 'ADMIN' })
        const scope: PersistenceContext = { tenantId: tenant.id, actorUserId: user.id, actorKind: 'USER', globalGroup: 'ADMIN' }
        const mut = { ...scope, mutation: { origin: 'REST', actorType: 'HUMAN' as const, actorSource: 'REST' as const, actorLabel: null } }
        const project = await ports.unitOfWork.createProjectAggregate(mut, { project: { name: 'Tr', boardMode: 'SIMPLE' }, defaultColumns: [{ name: 'Backlog', baseStatus: 'NOT_STARTED' }], defaultModuleName: 'G', simpleStoryTitle: 'S' })
        let source = await ports.planning.createSprint(scope, project.id, { name: 'Atual', startDate: '2026-10-01', endDate: '2026-10-14', status: 'PROPOSED' })
        const destination = await ports.planning.createSprint(scope, project.id, { name: 'Próxima', startDate: '2026-10-15', endDate: '2026-10-28', status: 'PROPOSED' })
        const third = await ports.planning.createSprint(scope, project.id, { name: 'Terceira', startDate: '2026-11-01', endDate: '2026-11-14', status: 'PROPOSED' })
        await ports.planning.transitionSprint(scope, project.id, source.id, 'OPEN')
        source = (await ports.planning.listSprints(scope, project.id)).find(candidate => candidate.id === source.id)!
        const batch = await ports.unitOfWork.createItemsBatch(mut, project.id, [
          { tool: 'create_task', ref: 'blocked', title: 'Bloqueado', type: 'TASK', points: 3 },
          { tool: 'create_task', ref: 'done', title: 'Concluído', type: 'TASK', points: 5 },
        ], { atomic: true })
        const blocked = batch.results[0]!.data!.id
        const done = batch.results[1]!.data!.id
        await ports.planning.addItemSprint(scope, project.id, blocked, source.id)
        await ports.planning.addItemSprint(scope, project.id, blocked, third.id)
        await ports.planning.addItemSprint(scope, project.id, done, source.id)
        await ports.unitOfWork.updateItemWithRelations(mut, project.id, blocked, { status: 'BLOCKED' })
        await ports.unitOfWork.updateItemWithRelations(mut, project.id, done, { status: 'DONE' })
        const items = await ports.items.listItemsWithRelations(scope, project.id)
        const parentIds = new Set(items.map(item => item.parentId).filter(Boolean) as string[])
        const candidates = items.filter(item => item.itemSprints.some(link => link.sprintId === source.id)).filter(item => isEligibleCandidate(item, !parentIds.has(item.id), true)).map(candidateFromItem).sort((a, b) => a.itemId.localeCompare(b.itemId))
        const cycle = (await ports.dashboard.listSprintCycles(scope, project.id)).find(item => item.sprintId === source.id && item.endedAt === null)!
        const plan = buildSprintTransitionPlan({ projectId: project.id, source, sourceCycleId: cycle.id, destination, candidates, excluded: { done: 1, cancelled: 0, archived: 0, aggregators: 0 } })
        const result = await ports.unitOfWork.applySprintTransition(mut, plan)
        const relations = new Map((await ports.items.listItemsWithRelations(scope, project.id)).map(row => [row.id, row]))
        const sprints = await ports.planning.listSprints(scope, project.id)
        return {
          appliedCount: result.appliedItemIds.length,
          blockedLinks: relations.get(blocked)!.itemSprints.map(link => link.sprintId).sort(),
          doneLinks: relations.get(done)!.itemSprints.map(link => link.sprintId),
          sourceStatus: sprints.find(s => s.id === source.id)!.status,
          destinationStatus: sprints.find(s => s.id === destination.id)!.status,
          activeCycle: (await ports.dashboard.listSprintCycles(scope, project.id)).some(c => c.sprintId === source.id && c.endedAt === null),
        }
      }
      const left = await run(sqlite.ports)
      const right = await run(pg.ports)
      expect(left.appliedCount).toBe(1)
      expect(left.blockedLinks).toHaveLength(3)
      expect(left.doneLinks).toHaveLength(1)
      expect(left.sourceStatus).toBe('CLOSED')
      expect(left.destinationStatus).toBe('PROPOSED')
      expect(left.activeCycle).toBe(false)
      expect({ ...left, blockedLinks: left.blockedLinks.length, doneLinks: left.doneLinks.length }).toEqual({ ...right, blockedLinks: right.blockedLinks.length, doneLinks: right.doneLinks.length })
    } finally {
      sqlite.cleanup()
      await pg.cleanup()
    }
  })

  test('mudança na origem após a prévia retorna conflito sem criar itens', async () => {
    const sqlite = await setupSqlite()
    try {
      const scenario = await seedDuplicationPlanOnly(sqlite.ports)
      await sqlite.ports.unitOfWork.updateItemWithRelations(scenario.mut, scenario.project.id, scenario.ids.task!, { title: 'Alterado' })
      await expect(sqlite.ports.unitOfWork.duplicateStructure(scenario.mut, scenario.plan)).rejects.toThrow('DUPLICATION_SOURCE_CHANGED')
      const items = await sqlite.ports.items.listItems(scenario.scope, scenario.project.id)
      expect(items.filter(item => item.title === 'Alterado')).toHaveLength(1)
    } finally {
      sqlite.cleanup()
    }
  })
})

async function seedDuplicationPlanOnly(ports: PersistencePorts) {
  const tenant = await ports.tenants.createTenant({ name: 'Plan only', slug: `plan-${crypto.randomUUID()}` })
  const ctx: PersistenceContext = { tenantId: tenant.id, actorUserId: null, actorKind: 'SYSTEM', globalGroup: 'ADMIN' }
  const user = await ports.identity.createUser(ctx, { email: `plan-${crypto.randomUUID()}@test.local`, passwordHash: 'h', name: 'P', globalGroup: 'ADMIN' })
  const scope: PersistenceContext = { tenantId: tenant.id, actorUserId: user.id, actorKind: 'USER', globalGroup: 'ADMIN' }
  const mut = { ...scope, mutation: { origin: 'REST', actorType: 'HUMAN' as const, actorSource: 'REST' as const, actorLabel: null } }
  const project = await ports.unitOfWork.createProjectAggregate(mut, {
    project: { name: 'Plan only', boardMode: 'HIERARCHICAL' }, defaultColumns: [{ name: 'Backlog', baseStatus: 'NOT_STARTED' }], defaultModuleName: 'G', simpleStoryTitle: 'S',
  })
  const batch = await ports.unitOfWork.createItemsBatch(mut, project.id, [
    { tool: 'create_task', ref: 'epic', title: 'Epic', type: 'EPIC', moduleName: 'G' },
    { tool: 'create_task', ref: 'story', title: 'Story', type: 'STORY', parentRef: 'epic' },
    { tool: 'create_task', ref: 'task', title: 'Task', type: 'TASK', parentRef: 'story' },
  ], { atomic: true })
  const ids = { epic: batch.results[0]!.data!.id, story: batch.results[1]!.data!.id, task: batch.results[2]!.data!.id }
  const projectRecord = await ports.projects.getProject(scope, project.id)
  const plan = await buildDuplicationPlanForTest(ports, scope, projectRecord!, ids.story, ids.epic)
  return { scope, mut, project, ids, plan }
}

async function seedHierarchy(ports: PersistencePorts) {
  const tenant = await ports.tenants.createTenant({ name: 'Niveis', slug: `niveis-${crypto.randomUUID()}` })
  const ctx: PersistenceContext = { tenantId: tenant.id, actorUserId: null, actorKind: 'SYSTEM', globalGroup: 'ADMIN' }
  const user = await ports.identity.createUser(ctx, { email: `niveis-${crypto.randomUUID()}@test.local`, passwordHash: 'h', name: 'N', globalGroup: 'ADMIN' })
  const scope: PersistenceContext = { tenantId: tenant.id, actorUserId: user.id, actorKind: 'USER', globalGroup: 'ADMIN' }
  const mut = { ...scope, mutation: { origin: 'REST', actorType: 'HUMAN' as const, actorSource: 'REST' as const, actorLabel: null } }
  const project = await ports.projects.createProject(scope, { name: 'Niveis', boardMode: 'HIERARCHICAL' })
  await ports.projects.createModule(scope, project.id, { name: 'A' })
  await ports.projects.createModule(scope, project.id, { name: 'B' })
  // Em PostgreSQL o paridade de criação usa o lote; mantém-se o mesmo caminho no SQLite.
  await ports.unitOfWork.createItemsBatch(mut, project.id, [
    { tool: 'create_task', ref: 'a1', title: 'A1', type: 'EPIC', moduleName: 'A' },
    { tool: 'create_task', ref: 'a2', title: 'A2', type: 'EPIC', moduleName: 'A' },
    { tool: 'create_task', ref: 'b1', title: 'B1', type: 'EPIC', moduleName: 'B' },
    { tool: 'create_task', ref: 'sa1', title: 'SA1', type: 'STORY', parentRef: 'a1' },
    { tool: 'create_task', ref: 'sa2', title: 'SA2', type: 'STORY', parentRef: 'a2' },
    { tool: 'create_task', ref: 'sb1', title: 'SB1', type: 'STORY', parentRef: 'b1' },
  ], { atomic: true })
  return { scope, mut, project }
}

async function collapseFacts(ports: PersistencePorts, scope: PersistenceContext, mut: MutationContext, projectId: string) {
  await ports.unitOfWork.collapseProjectHierarchy(mut, projectId, { hideModules: false, hideEpics: true }, { hideEpics: true })
  const modules = await ports.projects.listModules(scope, projectId)
  const items = await ports.items.listItems(scope, projectId)
  const epics = items.filter(item => item.type === 'EPIC')
  const stories = items.filter(item => item.type === 'STORY')
  return {
    modules: modules.length,
    epics: epics.length,
    modulesWithEpic: new Set(epics.map(epic => epic.moduleId)).size,
    stories: stories.length,
    storiesWithEpicParent: stories.filter(story => epics.some(epic => epic.id === story.parentId)).length,
  }
}

// change member-batch-add-grid — semeia pessoas com acento e um membro já ativo para
// comparar candidatos (busca/ordenação/paginação) e adição em lote entre os adapters.
async function seedMemberCandidates(ports: PersistencePorts) {
  const tenant = await ports.tenants.createTenant({ name: 'Membros', slug: `membros-${crypto.randomUUID()}` })
  const ctx: PersistenceContext = { tenantId: tenant.id, actorUserId: null, actorKind: 'SYSTEM', globalGroup: 'ADMIN' }
  const project = await ports.projects.createProject(ctx, { name: 'Membros', boardMode: 'SIMPLE' })
  const squad = await ports.projects.createSquad(ctx, project.id, { name: 'Squad Alfa' })
  const names = ['Zeca Prado', 'Álvaro Nunes', 'Bruno Lima', 'Érica Sá', 'Ana Souza']
  const users = []
  for (const name of names) {
    users.push(await ports.identity.createUser(ctx, {
      email: `${name.normalize('NFD').replace(/[^a-zA-Z]+/g, '.').toLowerCase()}@empresa.com`,
      passwordHash: 'h', name, globalGroup: 'TEAM_MEMBER',
    }))
  }
  await ports.projects.addProjectMember(ctx, project.id, { userId: users[0]!.id, role: 'MEMBER' })
  return { ctx, project, squad, users, ana: users[4]!, bruno: users[2]! }
}

describe.skipIf(!runPostgres)('Paridade de candidatos a membro e adição em lote', () => {
  test('busca, ordenação pt-BR e paginação são equivalentes entre adapters', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      const sqliteSeed = await seedMemberCandidates(sqlite.ports)
      const pgSeed = await seedMemberCandidates(pg.ports)

      const page = (ports: PersistencePorts, seed: typeof sqliteSeed, query: { q?: string; eligibleOnly?: boolean; limit: number; offset: number }) =>
        ports.projects.listMemberCandidates(seed.ctx, seed.project.id, query)

      const [sqliteAll, pgAll] = await Promise.all([
        page(sqlite.ports, sqliteSeed, { limit: 50, offset: 0 }),
        page(pg.ports, pgSeed, { limit: 50, offset: 0 }),
      ])
      expect(sqliteAll.total).toBe(5)
      expect(pgAll.total).toBe(5)
      expect(sqliteAll.items.map(item => item.name)).toEqual(pgAll.items.map(item => item.name))
      expect(sqliteAll.items.map(item => item.name))
        .toEqual(['Álvaro Nunes', 'Ana Souza', 'Bruno Lima', 'Érica Sá', 'Zeca Prado'])

      const [sqliteEligible, pgEligible] = await Promise.all([
        page(sqlite.ports, sqliteSeed, { limit: 50, offset: 0, eligibleOnly: true }),
        page(pg.ports, pgSeed, { limit: 50, offset: 0, eligibleOnly: true }),
      ])
      expect(sqliteEligible.total).toBe(4)
      expect(pgEligible.total).toBe(4)
      expect(sqliteEligible.items.some(item => item.isMember)).toBe(false)
      expect(pgEligible.items.map(item => [item.name, item.isMember]))
        .toEqual(sqliteEligible.items.map(item => [item.name, item.isMember]))

      const [sqliteSearch, pgSearch] = await Promise.all([
        page(sqlite.ports, sqliteSeed, { q: 'alvaro', limit: 50, offset: 0 }),
        page(pg.ports, pgSeed, { q: 'alvaro', limit: 50, offset: 0 }),
      ])
      expect(sqliteSearch.items.map(item => item.name)).toEqual(['Álvaro Nunes'])
      expect(pgSearch.items.map(item => item.name)).toEqual(['Álvaro Nunes'])

      const [sqliteSecond, pgSecond] = await Promise.all([
        page(sqlite.ports, sqliteSeed, { limit: 2, offset: 2 }),
        page(pg.ports, pgSeed, { limit: 2, offset: 2 }),
      ])
      expect(sqliteSecond.items.map(item => item.name)).toEqual(pgSecond.items.map(item => item.name))
      expect(sqliteSecond.total).toBe(5)
      expect(pgSecond.total).toBe(5)
    } finally {
      sqlite.cleanup()
      await pg.cleanup()
    }
  })

  test('adição em lote cria os mesmos vínculos e ignora quem já é membro nos dois adapters', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      const sqliteSeed = await seedMemberCandidates(sqlite.ports)
      const pgSeed = await seedMemberCandidates(pg.ports)

      const run = (ports: PersistencePorts, seed: typeof sqliteSeed) => ports.projects.addProjectMembers(seed.ctx, seed.project.id, [
        { userId: seed.users[0]!.id, role: 'ADMIN' },
        { userId: seed.ana.id, role: 'MEMBER', squadId: seed.squad.id },
        { userId: seed.bruno.id, role: 'VIEWER' },
      ])

      const [sqliteCreated, pgCreated] = await Promise.all([
        run(sqlite.ports, sqliteSeed),
        run(pg.ports, pgSeed),
      ])
      // O primeiro usuário já era membro (VIEWER do seed) e não é recriado.
      expect(sqliteCreated).toEqual([sqliteSeed.ana.id, sqliteSeed.bruno.id])
      expect(pgCreated).toEqual([pgSeed.ana.id, pgSeed.bruno.id])

      const members = async (ports: PersistencePorts, seed: typeof sqliteSeed) =>
        (await ports.projects.listProjectMembers(seed.ctx, seed.project.id))
          .map(member => [member.name, member.role, member.squadName]).sort()

      expect(await members(sqlite.ports, sqliteSeed)).toEqual(await members(pg.ports, pgSeed))

      // Squad de outro projeto aborta o lote inteiro sem vínculo parcial.
      const other = await pg.ports.projects.createProject(pgSeed.ctx, { name: 'Outro', boardMode: 'SIMPLE' })
      const foreignSquad = await pg.ports.projects.createSquad(pgSeed.ctx, other.id, { name: 'Squad externo' })
      await expect(pg.ports.projects.addProjectMembers(pgSeed.ctx, pgSeed.project.id, [
        { userId: pgSeed.users[3]!.id, role: 'MEMBER' },
        { userId: pgSeed.users[4]!.id, role: 'MEMBER', squadId: foreignSquad.id },
      ])).rejects.toThrow('SQUAD_NOT_IN_PROJECT')
      expect((await pg.ports.projects.listProjectMembers(pgSeed.ctx, pgSeed.project.id)).some(member => member.userId === pgSeed.users[3]!.id)).toBe(false)
    } finally {
      sqlite.cleanup()
      await pg.cleanup()
    }
  })
})

describe.skipIf(!runPostgres)('Paridade do recolhimento de níveis (T61)', () => {
  test('hideEpics recolhe a um épico por módulo de forma equivalente entre adapters', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      const s = await seedHierarchy(sqlite.ports)
      const p = await seedHierarchy(pg.ports)
      const factsSqlite = await collapseFacts(sqlite.ports, s.scope, s.mut, s.project.id)
      const factsPg = await collapseFacts(pg.ports, p.scope, p.mut, p.project.id)
      expect(factsSqlite).toEqual(factsPg)
      expect(factsSqlite).toEqual({ modules: 2, epics: 2, modulesWithEpic: 2, stories: 3, storiesWithEpicParent: 3 })
    } finally {
      sqlite.cleanup()
      await pg.cleanup()
    }
  })
})

describe.skipIf(!runPostgres)('Paridade do progresso agregado por projeto', () => {
  async function seedProgress(ports: PersistencePorts) {
    const tenant = await ports.tenants.createTenant({ name: `Prog ${crypto.randomUUID()}`, slug: `prog-${crypto.randomUUID()}` })
    const ctx = makeContext(tenant.id)
    const user = await ports.identity.createUser(ctx, {
      email: `prog-${crypto.randomUUID()}@test.local`, passwordHash: 'h', name: 'Prog', globalGroup: 'ADMIN',
    })
    const scope: PersistenceContext = { ...ctx, actorUserId: user.id, globalGroup: 'ADMIN' }
    const mut: MutationContext = { ...makeMutationContext(tenant.id), actorUserId: user.id }
    const project = await ports.unitOfWork.createProjectAggregate(mut, {
      project: { name: 'Projeto Progresso', boardMode: 'SIMPLE' },
      defaultColumns: [
        { name: 'Backlog', baseStatus: 'NOT_STARTED' },
        { name: 'Fazendo', baseStatus: 'IN_PROGRESS' },
        { name: 'A Testar', baseStatus: 'IN_PROGRESS' },
        { name: 'Testando', baseStatus: 'IN_PROGRESS' },
        { name: 'Concluídas', baseStatus: 'DONE' },
      ],
      defaultModuleName: 'Geral',
      simpleStoryTitle: 'Fluxo',
    })
    const batch = await ports.unitOfWork.createItemsBatch(mut, project.id, [
      { tool: 'create_task', ref: 'a', title: 'A', type: 'TASK' },
      { tool: 'create_task', ref: 'b', title: 'B', type: 'TASK' },
      { tool: 'create_task', ref: 'c', title: 'C', type: 'TASK' },
    ], { atomic: true })
    const ids = batch.results.map(result => result.data!.id)
    const projectColumns = await ports.projects.listColumns(scope, project.id)
    const byName = (name: string) => projectColumns.find(column => column.name === name)!
    const doing = byName('Fazendo')
    const done = byName('Concluídas')
    await ports.unitOfWork.moveItem(mut, project.id, ids[1]!, { id: doing.id, name: doing.name, baseStatus: 'IN_PROGRESS' }, '')
    await ports.unitOfWork.moveItem(mut, project.id, ids[2]!, { id: done.id, name: done.name, baseStatus: 'DONE' }, '')
    const aggregate = await ports.projects.listProjectProgress(scope, [project.id])
    const columns = await ports.projects.listColumnsForProjects(scope, [project.id])
    return {
      aggregate: aggregate
        .map(row => ({ status: row.status, count: row.count, base: row.columnBaseStatus, position: row.columnPosition }))
        .sort((a, b) => `${a.position}|${a.status}`.localeCompare(`${b.position}|${b.status}`)),
      columns: columns
        .map(column => ({ name: column.name, base: column.baseStatus, position: column.position, weight: column.progressWeight }))
        .sort((a, b) => a.position - b.position),
    }
  }

  test('agregado e colunas em massa são equivalentes entre adapters', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      const s = await seedProgress(sqlite.ports)
      const p = await seedProgress(pg.ports)
      expect(s.aggregate).toEqual(p.aggregate)
      expect(s.columns).toEqual(p.columns)
      expect(s.aggregate).toEqual([
        { status: 'NOT_STARTED', count: 1, base: 'NOT_STARTED', position: 0 },
        { status: 'IN_PROGRESS', count: 1, base: 'IN_PROGRESS', position: 1 },
        { status: 'DONE', count: 1, base: 'DONE', position: 4 },
      ])
    } finally {
      sqlite.cleanup()
      await pg.cleanup()
    }
  })

  // Conversão LEGACY → MAPPED e volta ao clássico: modo e colunas na mesma transação, com
  // as mesmas pré-condições (modo esperado e conjunto de colunas) nos dois adapters.
  async function runModeConversion(ports: PersistencePorts) {
    const tenant = await ports.tenants.createTenant({ name: `Conv ${crypto.randomUUID()}`, slug: `conv-${crypto.randomUUID()}` })
    const ctx = makeContext(tenant.id)
    const user = await ports.identity.createUser(ctx, {
      email: `conv-${crypto.randomUUID()}@test.local`, passwordHash: 'h', name: 'Conv', globalGroup: 'ADMIN',
    })
    const scope: PersistenceContext = { ...ctx, actorUserId: user.id, globalGroup: 'ADMIN' }
    const mut: MutationContext = { ...makeMutationContext(tenant.id), actorUserId: user.id }
    const project = await ports.unitOfWork.createProjectAggregate(mut, {
      project: { name: 'Projeto Conversão', boardMode: 'SIMPLE' },
      defaultColumns: [
        { name: 'Backlog', baseStatus: 'NOT_STARTED' },
        { name: 'A Testar', baseStatus: 'IN_HOMOLOGATION' },
        { name: 'Testando', baseStatus: 'IN_HOMOLOGATION' },
      ],
      defaultModuleName: 'Geral',
      simpleStoryTitle: 'Fluxo',
    })
    const snapshot = async () => ({
      mode: (await ports.projects.getProject(scope, project.id))?.statusMappingMode,
      columns: (await ports.projects.listColumns(scope, project.id)).map(column => ({ name: column.name, baseStatus: column.baseStatus, statuses: column.statuses })),
    })
    const columns = await ports.projects.listColumns(scope, project.id)
    const before = await snapshot()
    const failure = async (run: () => Promise<unknown>) => { try { await run(); return null } catch (error) { return (error as Error).message } }
    const write = (from: 'LEGACY' | 'MAPPED', to: 'LEGACY' | 'MAPPED', list = columns, mapped = to === 'MAPPED') =>
      ports.projects.replaceStatusMapping(mut, project.id, {
        columns: list.map(column => ({
          columnId: column.id, baseStatus: column.baseStatus,
          statuses: mapped ? (column.name === 'Testando' ? [] : [column.baseStatus]) : null,
        })),
        relocations: [],
        modeChange: { from, to },
      })
    const testing = columns.find(column => column.name === 'Testando')!
    const card = await ports.unitOfWork.createItemWithRelations(mut, { projectId: project.id, type: 'TASK', title: 'Em Testando', columnId: testing.id, status: 'IN_HOMOLOGATION' }, { activity: 'Card criado' })
    const missingColumn = await failure(() => write('LEGACY', 'MAPPED', columns.slice(0, 2)))
    await write('LEGACY', 'MAPPED')
    const converted = await snapshot()
    const twice = await failure(() => write('LEGACY', 'MAPPED'))
    // Gravação seguinte, com realocação: o card vai para a coluna do status e ganha a entrada no histórico.
    const testingTarget = columns.find(column => column.name === 'A Testar')!
    const relocation = await ports.projects.replaceStatusMapping(mut, project.id, {
      columns: columns.map(column => ({ columnId: column.id, baseStatus: column.baseStatus, statuses: column.name === 'Testando' ? [] : [column.baseStatus] })),
      relocations: [{ itemId: card.id, status: 'IN_HOMOLOGATION', toColumnId: testingTarget.id }, { itemId: card.id, status: 'DONE', toColumnId: testing.id }],
    })
    const relocatedCard = await ports.items.getItem(scope, project.id, card.id)
    const history = (await ports.workLogs.listItemLogs(scope, project.id, card.id, { type: 'auto', page: 1, limit: 10 })).data.map(log => log.activity).sort()
    await write('MAPPED', 'LEGACY')
    return {
      before, missingColumn, converted, twice,
      relocated: relocation.relocated, relocatedColumn: relocatedCard?.columnId === testingTarget.id, history,
      reverted: await snapshot(),
    }
  }

  test('conversão de modo do mapeamento de status é equivalente entre adapters', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      const s = await runModeConversion(sqlite.ports)
      const p = await runModeConversion(pg.ports)
      expect(s).toEqual(p)
      expect(s.before.mode).toBe('LEGACY')
      expect(s.missingColumn).toBe('STATUS_MAPPING_COLUMNS_CHANGED')
      expect(s.converted.mode).toBe('MAPPED')
      expect(s.converted.columns.map(column => column.statuses)).toEqual([['NOT_STARTED'], ['IN_HOMOLOGATION'], []])
      expect(s.twice).toBe('STATUS_MAPPING_MODE_CHANGED')
      // A realocação com status desatualizado (DONE) não move nem registra nada.
      expect(s.relocated).toBe(1)
      expect(s.relocatedColumn).toBe(true)
      expect(s.history).toContain("Movido de 'Testando' para 'A Testar' pelo mapeamento de status")
      expect(s.history.filter(activity => activity.includes('mapeamento de status'))).toHaveLength(1)
      expect(s.reverted).toEqual(s.before)
    } finally {
      sqlite.cleanup()
      await pg.cleanup()
    }
  })

  // [B20] O histórico só consegue exibir o autor se a leitura resolver o usuário.
  // O adapter ADVANCED devolvia `author: null` e o painel caía no rótulo "Humano".
  test('logs de item hidratam o autor igual nos dois adapters', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    const nome = 'Camila C. A. Martins'
    try {
      const ctx = makeContext('tenant-logs')
      const mutCtx = makeMutationContext('tenant-logs')

      const tenantSqlite = await sqlite.ports.tenants.createTenant({ name: 'Logs', slug: 'logs' })
      const tenantPg = await pg.ports.tenants.createTenant({ name: 'Logs', slug: 'logs' })
      const userSqlite = await sqlite.ports.identity.createUser({ ...ctx, tenantId: tenantSqlite.id }, { email: 'camila@test.local', passwordHash: 'h', name: nome, globalGroup: 'ADMIN' })
      const userPg = await pg.ports.identity.createUser({ ...ctx, tenantId: tenantPg.id }, { email: 'camila@test.local', passwordHash: 'h', name: nome, globalGroup: 'ADMIN' })
      const projectSqlite = await sqlite.ports.unitOfWork.createProjectAggregate(
        { ...mutCtx, tenantId: tenantSqlite.id, actorUserId: userSqlite.id },
        { project: { name: 'P', boardMode: 'SIMPLE' }, defaultColumns: [{ name: 'A Fazer', baseStatus: 'NOT_STARTED' }], defaultModuleName: 'G', simpleStoryTitle: 'S' },
      )
      const projectPg = await pg.ports.unitOfWork.createProjectAggregate(
        { ...mutCtx, tenantId: tenantPg.id, actorUserId: userPg.id },
        { project: { name: 'P', boardMode: 'SIMPLE' }, defaultColumns: [{ name: 'A Fazer', baseStatus: 'NOT_STARTED' }], defaultModuleName: 'G', simpleStoryTitle: 'S' },
      )
      const itemSqlite = await sqlite.ports.unitOfWork.createItemWithRelations(
        { ...mutCtx, tenantId: tenantSqlite.id, actorUserId: userSqlite.id },
        { projectId: projectSqlite.id, type: 'TASK', title: 'Com histórico' },
        { activity: 'Card criado' },
      )
      const itemPg = await pg.ports.unitOfWork.createItemWithRelations(
        { ...mutCtx, tenantId: tenantPg.id, actorUserId: userPg.id },
        { projectId: projectPg.id, type: 'TASK', title: 'Com histórico' },
        { activity: 'Card criado' },
      )
      // Log de sistema: sem autor humano, o painel não pode inventar um nome.
      await sqlite.ports.workLogs.createItemLog(
        { ...mutCtx, tenantId: tenantSqlite.id, actorUserId: null, actorKind: 'SYSTEM', mutation: { origin: 'SYSTEM', actorType: 'SYSTEM', actorSource: 'SYSTEM', actorLabel: null } },
        projectSqlite.id, itemSqlite.id, { type: 'auto', activity: 'Rotina do sistema' },
      )
      await pg.ports.workLogs.createItemLog(
        { ...mutCtx, tenantId: tenantPg.id, actorUserId: null, actorKind: 'SYSTEM', mutation: { origin: 'SYSTEM', actorType: 'SYSTEM', actorSource: 'SYSTEM', actorLabel: null } },
        projectPg.id, itemPg.id, { type: 'auto', activity: 'Rotina do sistema' },
      )

      const scopeSqlite = { ...ctx, tenantId: tenantSqlite.id, actorUserId: userSqlite.id }
      const scopePg = { ...ctx, tenantId: tenantPg.id, actorUserId: userPg.id }
      const sqliteLogs = await sqlite.ports.workLogs.listItemLogs(scopeSqlite, projectSqlite.id, itemSqlite.id, { page: 1, limit: 10 })
      const pgLogs = await pg.ports.workLogs.listItemLogs(scopePg, projectPg.id, itemPg.id, { page: 1, limit: 10 })

      expect(sqliteLogs.total).toBe(2)
      expect(pgLogs.total).toBe(2)
      // Ordem e IDs independentes: compara a forma do autor de cada registro.
      const authorShape = (logs: Array<{ author: { name: string; avatarUrl: string | null } | null }>) =>
        logs.map(log => ({ name: log.author?.name ?? null, avatarUrl: log.author?.avatarUrl ?? null }))
          .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))
      expect(authorShape(pgLogs.data)).toEqual(authorShape(sqliteLogs.data))

      const humanSqlite = sqliteLogs.data.find(log => log.authorId === userSqlite.id)
      const humanPgLog = pgLogs.data.find(log => log.authorId === userPg.id)
      expect(humanSqlite?.author).toEqual({ id: userSqlite.id, name: nome, avatarUrl: null })
      expect(humanPgLog?.author).toEqual({ id: userPg.id, name: nome, avatarUrl: null })

      // Log sem autor humano continua sem autor: nada de inventar identidade.
      expect(sqliteLogs.data.find(log => log.authorId === null)?.author).toBeNull()
      expect(pgLogs.data.find(log => log.authorId === null)?.author).toBeNull()

      const singlePg = await pg.ports.workLogs.getItemLog(scopePg, projectPg.id, itemPg.id, humanPgLog!.id)
      expect(singlePg?.author).toEqual({ id: userPg.id, name: nome, avatarUrl: null })
      const singleSqlite = await sqlite.ports.workLogs.getItemLog(scopeSqlite, projectSqlite.id, itemSqlite.id, humanSqlite!.id)
      expect(singleSqlite?.author).toEqual({ id: userSqlite.id, name: nome, avatarUrl: null })
      expect({ name: singlePg?.author?.name, avatarUrl: singlePg?.author?.avatarUrl })
        .toEqual({ name: singleSqlite?.author?.name, avatarUrl: singleSqlite?.author?.avatarUrl })
    } finally {
      sqlite.cleanup()
      await pg.cleanup()
    }
  }, 60_000)

  test('comentários têm resumo, respostas, curtidas, notificações e cascata equivalentes', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      async function exercise(ports: PersistencePorts, suffix: string) {
        const tenant = await ports.tenants.createTenant({ name: `Comments ${suffix}`, slug: `comments-${suffix}-${crypto.randomUUID()}` })
        const system: PersistenceContext = { tenantId: tenant.id, actorUserId: null, actorKind: 'SYSTEM', globalGroup: 'ADMIN' }
        const author = await ports.identity.createUser(system, { email: `c-author-${suffix}-${crypto.randomUUID()}@test.local`, passwordHash: 'h', name: 'Ana', globalGroup: 'ADMIN' })
        const reader = await ports.identity.createUser(system, { email: `c-reader-${suffix}-${crypto.randomUUID()}@test.local`, passwordHash: 'h', name: 'Bruno', globalGroup: 'ADMIN' })
        const scope: PersistenceContext = { tenantId: tenant.id, actorUserId: author.id, actorKind: 'USER', globalGroup: 'ADMIN' }
        const mut: MutationContext = { ...scope, mutation: { origin: 'REST', actorType: 'HUMAN', actorSource: 'REST', actorLabel: null } }
        const project = await ports.unitOfWork.createProjectAggregate(mut, {
          project: { name: 'PC', boardMode: 'SIMPLE' },
          defaultColumns: [{ name: 'A Fazer', baseStatus: 'NOT_STARTED' }],
          defaultModuleName: 'G', simpleStoryTitle: 'S',
        })
        await ports.projects.addProjectMember(system, project.id, { userId: reader.id, role: 'MEMBER' })
        const item = await ports.unitOfWork.createItemWithRelations(mut, { projectId: project.id, type: 'TASK', title: 'Card' })
        const target = { userId: reader.id, email: 'bruno@parity.local', name: 'Bruno' }
        const root = await ports.comments.createComment(
          mut, project.id, item.id, { body: `Oi @[Bruno](mention:${reader.id})` },
          { authorName: 'Ana', mentions: [target], mentionedUserIds: [reader.id] },
        )
        const reply = await ports.comments.createComment(
          mut, project.id, item.id, { body: 'Resposta', parentId: root.id },
          { authorName: 'Ana', mentions: [], mentionedUserIds: [] },
        )
        await ports.comments.setCommentLike({ ...scope, actorUserId: reader.id }, project.id, item.id, reply.id, reader.id, true)
        const page = await ports.comments.listCommentThreads({ ...scope, actorUserId: reader.id }, project.id, item.id, { page: 1, limit: 3, viewerId: reader.id })
        const replies = await ports.comments.listCommentReplies({ ...scope, actorUserId: reader.id }, project.id, item.id, root.id, { page: 1, limit: 10, viewerId: reader.id })
        const deleted = await ports.comments.deleteComment(scope, project.id, item.id, root.id)
        const after = await ports.comments.listCommentThreads(scope, project.id, item.id, { page: 1, limit: 10, viewerId: author.id })
        return {
          summary: page.summary,
          total: page.total,
          rootReplyCount: page.data[0]?.replyCount,
          replyTotal: replies?.total,
          replyLiked: replies?.data[0]?.likedByMe,
          deleted,
          afterSummary: after.summary,
          events: (await ports.notificationEvents.listPendingForExpansion(100))
            .filter(event => event.tenantId === tenant.id && (event.eventKey === 'mention.created' || event.eventKey === 'card.followed.comment'))
            .map(event => event.eventKey).sort(),
        }
      }
      const sqliteResult = await exercise(sqlite.ports, 'sqlite')
      const pgResult = await exercise(pg.ports, 'pg')
      expect(sqliteResult).toEqual({
        summary: { commentsCount: 2, repliesCount: 1, likesCount: 1 },
        total: 1,
        rootReplyCount: 1,
        replyTotal: 1,
        replyLiked: true,
        deleted: true,
        afterSummary: { commentsCount: 0, repliesCount: 0, likesCount: 0 },
        events: ['card.followed.comment', 'card.followed.comment', 'mention.created'],
      })
      expect(pgResult).toEqual(sqliteResult)
    } finally {
      sqlite.cleanup()
      await pg.cleanup()
    }
  }, 60_000)

  test('captura de eventos notificáveis tem paridade entre SQLite e PostgreSQL', async () => {
    const sqlite = await setupSqlite()
    const pg = await setupPostgres()
    try {
      async function normalizeValue(value: unknown, ids: Map<string, string>): Promise<unknown> {
        if (typeof value === 'string') return ids.get(value) ?? value
        if (Array.isArray(value)) return Promise.all(value.map(entry => normalizeValue(entry, ids)))
        if (value && typeof value === 'object') {
          const entries = await Promise.all(Object.entries(value as Record<string, unknown>)
            .map(async ([key, entry]) => [key, await normalizeValue(entry, ids)] as const))
          return Object.fromEntries(entries)
        }
        return value
      }

      async function exercise(ports: PersistencePorts) {
        const tenant = await ports.tenants.createTenant({ name: `Notifications ${Math.random()}`, slug: `notifications-${crypto.randomUUID()}` })
        const system: PersistenceContext = { tenantId: tenant.id, actorUserId: null, actorKind: 'SYSTEM', globalGroup: 'ADMIN' }
        const author = await ports.identity.createUser(system, { email: 'notif-author@parity.local', passwordHash: 'h', name: 'Autor', globalGroup: 'ADMIN' })
        const assignee = await ports.identity.createUser(system, { email: 'notif-assignee@parity.local', passwordHash: 'h', name: 'Responsável', globalGroup: 'ADMIN' })
        const other = await ports.identity.createUser(system, { email: 'notif-other@parity.local', passwordHash: 'h', name: 'Outro', globalGroup: 'ADMIN' })
        const memberA = await ports.identity.createUser(system, { email: 'notif-member-a@parity.local', passwordHash: 'h', name: 'Membro A', globalGroup: 'ADMIN' })
        const memberB = await ports.identity.createUser(system, { email: 'notif-member-b@parity.local', passwordHash: 'h', name: 'Membro B', globalGroup: 'ADMIN' })
        const scope: PersistenceContext = { tenantId: tenant.id, actorUserId: author.id, actorKind: 'USER', globalGroup: 'ADMIN' }
        const mut: MutationContext = {
          ...scope,
          mutation: { origin: 'TEST', actorType: 'HUMAN', actorSource: 'REST', actorLabel: null },
        }
        const project = await ports.unitOfWork.createProjectAggregate(mut, {
          project: { name: 'Projeto Notificações', boardMode: 'SIMPLE' },
          defaultColumns: [{ name: 'A Fazer', baseStatus: 'NOT_STARTED' }],
          defaultModuleName: 'G',
          simpleStoryTitle: 'S',
        })
        // Descarta qualquer evento residual do seed antes de exercitar as ações.
        for (const event of await ports.notificationEvents.listPendingForExpansion(1000)) {
          await ports.notificationEvents.markExpanded(system, event.id, new Date().toISOString())
        }
        const columns = await ports.projects.listColumns(scope, project.id)
        const column = columns[0]!
        const item = await ports.unitOfWork.createItemWithRelations(mut, {
          projectId: project.id, type: 'TASK', title: 'Card notificado', assigneeId: assignee.id,
          description: 'Falar com @novato@parity.local',
        })
        const item2 = await ports.unitOfWork.createItemWithRelations(mut, { projectId: project.id, type: 'TASK', title: 'Dependência' })

        await ports.unitOfWork.updateItemWithRelations(mut, project.id, item.id, { assigneeId: other.id })
        await ports.unitOfWork.updateItemWithRelations(mut, project.id, item.id, { points: 3 })
        await ports.unitOfWork.updateItemWithRelations(mut, project.id, item.id, { description: 'Agora com @novato@parity.local' })
        await ports.unitOfWork.releaseItem(mut, project.id, item.id, 'Liberado')
        await ports.unitOfWork.claimItem(mut, project.id, item.id, assignee.id)
        await ports.unitOfWork.moveItem(
          mut, project.id, item.id,
          { id: column.id, name: column.name, baseStatus: column.baseStatus }, 'A Fazer', 'IN_PROGRESS',
        )
        const checklist = await ports.checklists.createChecklist(mut, project.id, item.id, 'Checklist')
        await ports.checklists.createChecklistItem(mut, project.id, item.id, checklist.id, { text: 'Passo' })
        await ports.itemLinks.create(mut, project.id, item.id, { name: 'Doc', url: 'https://example.com/doc' })
        await ports.itemDependencies.create(mut, project.id, item.id, { dependsOnItemId: item2.id })
        await ports.files.createAttachment(scope, project.id, item.id, {
          fileName: 'nota.txt', originalName: 'nota.txt', mimeType: 'text/plain', sizeBytes: 3,
          storagePath: `attachments/${tenant.id}/nota.txt`,
        })
        const log = await ports.workLogs.createItemLog(mut, project.id, item.id, {
          type: 'manual', activity: 'Oi @novato@parity.local, veja',
        })
        await ports.projects.addProjectMember(scope, project.id, { userId: memberA.id, role: 'MEMBER' })
        await ports.projects.updateProjectMember(scope, project.id, memberA.id, { role: 'ADMIN' })
        await ports.projects.addProjectMembers(scope, project.id, [{ userId: memberB.id, role: 'MEMBER' }])
        await ports.projects.removeProjectMember(scope, project.id, memberA.id)
        const sprint = await ports.planning.createSprint(scope, project.id, {
          name: 'Sprint 1', status: 'PROPOSED', startDate: '2026-12-01', endDate: '2026-12-15',
        })
        await ports.planning.addItemSprint(scope, project.id, item.id, sprint.id)
        await ports.unitOfWork.updateItemWithRelations(mut, project.id, item.id, { title: 'Card renomeado' }, { sprintIds: [] })
        await ports.planning.setItemSprints(scope, project.id, item.id, [sprint.id])
        await ports.planning.setItemSprints(scope, project.id, item.id, [])
        await ports.planning.transitionSprint(scope, project.id, sprint.id, 'OPEN')
        await ports.planning.transitionSprint(scope, project.id, sprint.id, 'CLOSED')
        await ports.unitOfWork.archiveItemSubtree(mut, project.id, item.id)
        await ports.unitOfWork.unarchiveItemSubtree(mut, project.id, item.id)
        await ports.projects.updateProject(scope, project.id, { isArchived: true })

        const ids = new Map<string, string>([
          [project.id, 'project'],
          [item.id, 'item'],
          [item2.id, 'item2'],
          [author.id, 'author'],
          [assignee.id, 'assignee'],
          [other.id, 'other'],
          [memberA.id, 'memberA'],
          [memberB.id, 'memberB'],
          [checklist.id, 'checklist'],
          [log.id, 'log'],
          [sprint.id, 'sprint'],
        ])
        const events = (await ports.notificationEvents.listPendingForExpansion(1000))
          .filter(event => event.tenantId === tenant.id)
        const normalized = await Promise.all(events.map(async event => {
          let payload: unknown = {}
          try { payload = JSON.parse(event.payloadJson) } catch { payload = {} }
          return {
            eventKey: event.eventKey,
            itemTitleSnapshot: event.itemTitleSnapshot,
            actorKind: event.actorKind,
            actorId: event.actorId ? ids.get(event.actorId) ?? 'unknown-actor' : null,
            itemId: event.itemId ? ids.get(event.itemId) ?? 'unknown-item' : null,
            projectId: event.projectId ? ids.get(event.projectId) ?? 'unknown-project' : null,
            payload: await normalizeValue(payload, ids),
          }
        }))
        normalized.sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)))
        return {
          eventKeys: [...new Set(events.map(event => event.eventKey))].sort(),
          events: normalized,
        }
      }

      const left = await exercise(sqlite.ports)
      const right = await exercise(pg.ports)
      const expectedKeys = [
        'card.assigned', 'card.unassigned', 'card.followed.activity', 'card.archived',
        'mention.created', 'card.followed.comment', 'sprint.started', 'sprint.finished',
        'sprint.scope_changed', 'project.member_added', 'project.member_role_changed',
        'project.member_removed', 'project.archived',
      ].sort()
      expect(left.eventKeys).toEqual(expectedKeys)
      expect(right.eventKeys).toEqual(expectedKeys)
      expect(right.events).toEqual(left.events)
    } finally {
      sqlite.cleanup()
      await pg.cleanup()
    }
  }, 60_000)
})
