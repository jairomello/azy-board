import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import { drizzle } from 'drizzle-orm/bun-sqlite'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'
import * as schema from './db/schema'
import { createSqlitePersistencePorts } from './db/sqlite/adapter'
import type { MutationContext, PersistenceContext } from './persistence/models'

const sqlite = new Database(':memory:')
sqlite.exec('PRAGMA foreign_keys = ON;')
const database = drizzle(sqlite, { schema })
await migrate(database, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })
const ports = createSqlitePersistencePorts(database, sqlite)

interface Fixture {
  tenantId: string
  projectId: string
  itemId: string
  authorId: string
  readerId: string
  ctx: PersistenceContext
  mut: MutationContext
  reader: PersistenceContext
}

async function seed(suffix: string): Promise<Fixture> {
  const tenant = await ports.tenants.createTenant({ name: `Comentários ${suffix}`, slug: `comments-${suffix}-${crypto.randomUUID()}` })
  const system: PersistenceContext = { tenantId: tenant.id, actorUserId: null, actorKind: 'SYSTEM', globalGroup: 'ADMIN' }
  const author = await ports.identity.createUser(system, { email: `author-${suffix}-${crypto.randomUUID()}@test.local`, passwordHash: 'h', name: 'Ana Autora', globalGroup: 'ADMIN' })
  const reader = await ports.identity.createUser(system, { email: `reader-${suffix}-${crypto.randomUUID()}@test.local`, passwordHash: 'h', name: 'Bruno Leitor', globalGroup: 'ADMIN' })
  const ctx: PersistenceContext = { tenantId: tenant.id, actorUserId: author.id, actorKind: 'USER', globalGroup: 'ADMIN' }
  const mut: MutationContext = { ...ctx, mutation: { origin: 'REST', actorType: 'HUMAN', actorSource: 'REST', actorLabel: null } }
  const project = await ports.unitOfWork.createProjectAggregate(mut, {
    project: { name: `P ${suffix}`, boardMode: 'SIMPLE' },
    defaultColumns: [{ name: 'A Fazer', baseStatus: 'NOT_STARTED' }],
    defaultModuleName: 'G',
    simpleStoryTitle: 'S',
  })
  await ports.projects.addProjectMember(system, project.id, { userId: reader.id, role: 'MEMBER' })
  const item = await ports.unitOfWork.createItemWithRelations(mut, { projectId: project.id, type: 'TASK', title: 'Card comentado' })
  return {
    tenantId: tenant.id,
    projectId: project.id,
    itemId: item.id,
    authorId: author.id,
    readerId: reader.id,
    ctx,
    mut,
    reader: { tenantId: tenant.id, actorUserId: reader.id, actorKind: 'USER', globalGroup: 'ADMIN' },
  }
}

function notificationRows(tenantId: string) {
  return sqlite.query<{ event_key: string; payload_json: string; idempotency_key: string }, [string]>(
    'SELECT event_key, payload_json, idempotency_key FROM notification_events WHERE tenant_id = ? ORDER BY event_key, idempotency_key',
  ).all(tenantId)
}

async function create(fixture: Fixture, body: string, parentId?: string, mentions: Array<{ userId: string; email: string; name: string }> = []) {
  return ports.comments.createComment(
    fixture.mut, fixture.projectId, fixture.itemId,
    { body, parentId: parentId ?? null },
    { authorName: 'Ana Autora', mentions, mentionedUserIds: [...new Set(mentions.map(m => m.userId))] },
  )
}

describe('persistência de comentários (SQLite)', () => {
  beforeEach(() => {
    sqlite.query('DELETE FROM notification_events').run()
    sqlite.query('DELETE FROM item_comments').run()
  })

  test('lista raízes paginadas com resumo total, respostas normalizadas e curtidas', async () => {
    const f = await seed('list')
    const author = { userId: f.authorId, email: 'ana@test.local', name: 'Ana Autora' }
    const roots = [] as Array<{ id: string }>
    for (let index = 0; index < 5; index += 1) {
      roots.push(await create(f, `Comentário raiz ${index}`, undefined, index === 0 ? [author] : []))
    }
    const firstReply = await create(f, 'Primeira resposta', roots[0]!.id)
    await new Promise(resolve => setTimeout(resolve, 2))
    const secondReply = await create(f, 'Resposta à resposta', firstReply.id)
    const rootAgain = await ports.comments.getComment(f.ctx, f.projectId, f.itemId, secondReply.id)
    expect(rootAgain?.parentId).toBe(roots[0]!.id)

    await ports.comments.setCommentLike(f.reader, f.projectId, f.itemId, roots[0]!.id, f.readerId, true)
    await ports.comments.setCommentLike(f.reader, f.projectId, f.itemId, firstReply.id, f.readerId, true)
    // idempotente
    const repeated = await ports.comments.setCommentLike(f.reader, f.projectId, f.itemId, roots[0]!.id, f.readerId, true)
    expect(repeated).toMatchObject({ likesCount: 1, likedByMe: true })

    const all = await ports.comments.listCommentThreads(f.reader, f.projectId, f.itemId, { page: 1, limit: 10, viewerId: f.readerId })
    expect(all.total).toBe(5)
    expect(all.summary).toEqual({ commentsCount: 7, repliesCount: 2, likesCount: 2 })
    const firstThread = all.data.find(thread => thread.id === roots[0]!.id)
    expect(firstThread?.replyCount).toBe(2)
    expect(firstThread?.likesCount).toBe(1)
    expect(firstThread?.likedByMe).toBe(true)
    expect(firstThread?.author).toEqual({ id: f.authorId, name: 'Ana Autora', avatarUrl: null })
    // ordem: mais recentes primeiro (timestamps podem empatar; valida monotonicidade)
    const times = all.data.map(thread => thread.createdAt)
    expect([...times].sort().reverse()).toEqual(times)

    const page = await ports.comments.listCommentThreads(f.reader, f.projectId, f.itemId, { page: 1, limit: 3, viewerId: f.readerId })
    expect(page.data).toHaveLength(3)
    expect(page.summary).toEqual({ commentsCount: 7, repliesCount: 2, likesCount: 2 })

    const page2 = await ports.comments.listCommentThreads(f.reader, f.projectId, f.itemId, { page: 2, limit: 3, viewerId: f.readerId })
    expect(page2.data).toHaveLength(2)
    expect(page2.summary).toEqual(page.summary)

    const replies = await ports.comments.listCommentReplies(f.reader, f.projectId, f.itemId, roots[0]!.id, { page: 1, limit: 10, viewerId: f.readerId })
    expect(replies?.total).toBe(2)
    expect(replies?.data.map(reply => reply.body)).toEqual(['Primeira resposta', 'Resposta à resposta'])
    expect(replies?.data[0]?.likesCount).toBe(1)
    // resposta não aceita listagem como raiz
    expect(await ports.comments.listCommentReplies(f.reader, f.projectId, f.itemId, firstReply.id, { page: 1, limit: 10, viewerId: f.readerId })).toBeNull()
  })

  test('edita com editedAt, exclui raiz em cascata e isola por tenant/projeto', async () => {
    const f = await seed('mut')
    const root = await create(f, 'Original')
    const reply = await create(f, 'Resposta', root.id)
    await ports.comments.setCommentLike(f.reader, f.projectId, f.itemId, reply.id, f.readerId, true)

    const updated = await ports.comments.updateComment(
      f.mut, f.projectId, f.itemId, root.id, { body: 'Editado' },
      { authorName: 'Ana Autora', newMentions: [] },
    )
    expect(updated?.body).toBe('Editado')
    expect(updated?.editedAt).toBeString()

    expect(await ports.comments.deleteComment(f.reader, f.projectId, f.itemId, root.id)).toBe(true)
    expect(await ports.comments.getComment(f.ctx, f.projectId, f.itemId, root.id)).toBeNull()
    expect(await ports.comments.getComment(f.ctx, f.projectId, f.itemId, reply.id)).toBeNull()
    expect((await ports.comments.listCommentThreads(f.ctx, f.projectId, f.itemId, { page: 1, limit: 10, viewerId: f.authorId })).summary)
      .toEqual({ commentsCount: 0, repliesCount: 0, likesCount: 0 })

    const other = await seed('other')
    expect(await ports.comments.listCommentReplies(f.reader, other.projectId, other.itemId, root.id, { page: 1, limit: 10, viewerId: f.readerId })).toBeNull()
    expect(await ports.comments.setCommentLike(other.ctx, other.projectId, other.itemId, root.id, other.authorId, true)).toBeNull()
    expect(await ports.comments.updateComment(other.mut, other.projectId, other.itemId, root.id, { body: 'x' }, { authorName: 'X', newMentions: [] })).toBeNull()
    // mesmo id de item em outro projeto/tenant não vaza
    expect((await ports.comments.listCommentThreads(other.ctx, other.projectId, other.itemId, { page: 1, limit: 10, viewerId: other.authorId })).data).toHaveLength(0)
  })

  test('cria eventos de menção e acompanhamento na transação; edição só notifica menção nova', async () => {
    const f = await seed('notif')
    sqlite.query('DELETE FROM notification_events').run()
    const target = { userId: f.readerId, email: 'bruno@test.local', name: 'Bruno Leitor' }
    const root = await create(f, `Oi @[Bruno Leitor](mention:${f.readerId})`, undefined, [target])
    let rows = notificationRows(f.tenantId)
    expect(rows.map(row => row.event_key).sort()).toEqual(['card.followed.comment', 'mention.created'])
    expect(rows.find(row => row.event_key === 'mention.created')?.idempotency_key).toBe(`comment:${root.id}:mention:${f.readerId}`)
    const mentionPayload = JSON.parse(rows.find(row => row.event_key === 'mention.created')!.payload_json) as Record<string, unknown>
    expect(mentionPayload).toMatchObject({ mentionedUserId: f.readerId, mentionedEmail: 'bruno@test.local', commentId: root.id, source: 'comment', authorName: 'Ana Autora' })
    const followedPayload = JSON.parse(rows.find(row => row.event_key === 'card.followed.comment')!.payload_json) as Record<string, unknown>
    expect(followedPayload).toMatchObject({ commentId: root.id, commentAuthorName: 'Ana Autora', mentionedUserIds: [f.readerId], source: 'comment' })
    expect(String(followedPayload.commentExcerpt)).toContain('@Bruno Leitor')

    await ports.comments.updateComment(
      f.mut, f.projectId, f.itemId, root.id,
      { body: `Oi @[Bruno Leitor](mention:${f.readerId}) e @[Ana](mention:${f.authorId})` },
      { authorName: 'Ana Autora', newMentions: [] },
    )
    expect(notificationRows(f.tenantId)).toHaveLength(2)
    await ports.comments.updateComment(
      f.mut, f.projectId, f.itemId, root.id,
      { body: `Oi @[Bruno Leitor](mention:${f.readerId}) e @[Ana](mention:${f.authorId})` },
      { authorName: 'Ana Autora', newMentions: [{ userId: f.authorId, email: 'ana@test.local', name: 'Ana' }] },
    )
    rows = notificationRows(f.tenantId)
    expect(rows).toHaveLength(3)
    expect(rows.filter(row => row.event_key === 'mention.created').map(row => row.idempotency_key).sort())
      .toEqual([`comment:${root.id}:mention:${f.authorId}`, `comment:${root.id}:mention:${f.readerId}`].sort())
  })

  test('excluir o item remove comentários, respostas e curtidas em cascata', async () => {
    const f = await seed('item-cascade')
    const root = await create(f, 'Comentário do item')
    const reply = await create(f, 'Resposta do item', root.id)
    await ports.comments.setCommentLike(f.reader, f.projectId, f.itemId, reply.id, f.readerId, true)
    await ports.unitOfWork.deleteItemSubtree(f.mut, f.projectId, f.itemId)
    expect(sqlite.query<{ count: number }, [string]>('SELECT count(*) AS count FROM item_comments WHERE tenant_id = ?').get(f.tenantId)?.count).toBe(0)
    expect(sqlite.query<{ count: number }, [string]>('SELECT count(*) AS count FROM item_comment_likes WHERE tenant_id = ?').get(f.tenantId)?.count).toBe(0)
  })

  test('falha na captura da notificação desfaz o comentário na mesma transação', async () => {
    const f = await seed('rollback')
    sqlite.exec(`CREATE TRIGGER fail_comment_notification BEFORE INSERT ON notification_events
      BEGIN SELECT RAISE(ABORT, 'simulated notification failure'); END;`)
    try {
      await expect(create(f, 'Não deve persistir')).rejects.toThrow()
      expect((await ports.comments.listCommentThreads(f.ctx, f.projectId, f.itemId, { page: 1, limit: 10, viewerId: f.authorId })).summary.commentsCount).toBe(0)
      expect(sqlite.query('SELECT count(*) AS count FROM item_comments').get()).toEqual({ count: 0 })
    } finally {
      sqlite.exec('DROP TRIGGER fail_comment_notification')
    }
  })
})
