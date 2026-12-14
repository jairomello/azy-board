import { fileURLToPath } from 'node:url'
import { beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'

process.env.DATABASE_URL = ':memory:'
process.env.LOGIN_PROGRESSIVE_DELAY_MS = '0'

const { app } = await import('./index')
const { db, sqlite } = await import('./db/index')
const schema = await import('./db/schema')
const { signJwt } = await import('./services/auth')
const { persistence } = await import('./persistence/runtime')
const { generateId } = await import('./utils/id')
const { createCommentSchema, updateCommentSchema } = await import('./validation')

await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })

const tenantId = generateId()
const otherTenantId = generateId()
const userIds = { admin: generateId(), author: generateId(), other: generateId(), viewer: generateId(), outsider: generateId() }
const emails = {
  admin: `admin-${userIds.admin}@test.local`,
  author: `author-${userIds.author}@test.local`,
  other: `other-${userIds.other}@test.local`,
  viewer: `viewer-${userIds.viewer}@test.local`,
  outsider: `outsider-${userIds.outsider}@test.local`,
}
const tokens = {} as Record<keyof typeof userIds, string>
let projectId = ''
let itemId = ''
let archivedItemId = ''
let otherProjectId = ''
let otherItemId = ''
let foreignProjectId = ''
let foreignItemId = ''
let seeded = false

async function tokenFor(userId: string, tenant: string, email: string) {
  return signJwt({ sub: userId, tenantId: tenant, email, role: 'user' })
}

function request(path: string, token: string, init: RequestInit = {}) {
  return app.fetch(new Request(`http://test.local/api${path}`, {
    ...init,
    headers: { cookie: `session=${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
  }))
}

function commentsUrl(pid = projectId, iid = itemId) {
  return `/projects/${pid}/items/${iid}/comments`
}

async function seed() {
  if (seeded) return
  seeded = true
  const now = new Date().toISOString()
  await db.insert(schema.tenants).values([
    { id: tenantId, name: 'Comentários', slug: `comments-${tenantId}`, createdAt: now },
    { id: otherTenantId, name: 'Outro tenant', slug: `other-${otherTenantId}`, createdAt: now },
  ])
  const system = { tenantId, actorUserId: null, actorKind: 'SYSTEM' as const, globalGroup: 'ADMIN' as const }
  for (const key of Object.keys(userIds) as Array<keyof typeof userIds>) {
    const tenant = key === 'outsider' ? otherTenantId : tenantId
    const created = await persistence.identity.createUser(
      key === 'outsider' ? { tenantId: otherTenantId, actorUserId: null, actorKind: 'SYSTEM', globalGroup: 'ADMIN' } : system,
      {
        email: emails[key], passwordHash: 'h', name: key === 'author' ? 'Ana Autora' : key === 'other' ? 'Bruno Outro' : key === 'admin' ? 'Admin Gestora' : key === 'viewer' ? 'Vera Leitora' : 'Externo',
        globalGroup: key === 'admin' ? 'ADMIN' : 'TEAM_MEMBER',
      },
    )
    userIds[key] = created.id
    emails[key] = created.email
    tokens[key] = await tokenFor(created.id, tenant, created.email)
  }
  const mutation = {
    tenantId, actorUserId: userIds.admin, actorKind: 'USER' as const, globalGroup: 'ADMIN' as const,
    mutation: { origin: 'TEST', actorType: 'HUMAN' as const, actorSource: 'REST' as const, actorLabel: null },
  }
  const project = await persistence.unitOfWork.createProjectAggregate(mutation, {
    project: { name: 'Projeto comentários', boardMode: 'SIMPLE' },
    defaultColumns: [{ name: 'A Fazer', baseStatus: 'NOT_STARTED' }],
    defaultModuleName: 'G',
    simpleStoryTitle: 'S',
  })
  projectId = project.id
  for (const [userId, role] of [[userIds.author, 'MEMBER'], [userIds.other, 'MEMBER'], [userIds.viewer, 'VIEWER']] as const) {
    await persistence.projects.addProjectMember(system, projectId, { userId, role })
  }
  const item = await persistence.unitOfWork.createItemWithRelations(mutation, { projectId, type: 'TASK', title: 'Card de comentários' })
  itemId = item.id
  const archived = await persistence.unitOfWork.createItemWithRelations(mutation, { projectId, type: 'TASK', title: 'Card arquivado' })
  archivedItemId = archived.id
  await persistence.unitOfWork.updateItemWithRelations(mutation, projectId, archivedItemId, { status: 'ARCHIVED' })

  const otherProject = await persistence.unitOfWork.createProjectAggregate(mutation, {
    project: { name: 'Outro projeto', boardMode: 'SIMPLE' },
    defaultColumns: [{ name: 'A Fazer', baseStatus: 'NOT_STARTED' }],
    defaultModuleName: 'G',
    simpleStoryTitle: 'S',
  })
  otherProjectId = otherProject.id
  for (const userId of [userIds.author, userIds.other, userIds.viewer]) {
    await persistence.projects.addProjectMember(system, otherProjectId, { userId, role: 'MEMBER' })
  }
  otherItemId = (await persistence.unitOfWork.createItemWithRelations(mutation, { projectId: otherProjectId, type: 'TASK', title: 'Card de outro projeto' })).id

  const foreignProject = await persistence.unitOfWork.createProjectAggregate({
    ...mutation, tenantId: otherTenantId, actorUserId: userIds.outsider,
  }, {
    project: { name: 'Projeto estrangeiro', boardMode: 'SIMPLE' },
    defaultColumns: [{ name: 'A Fazer', baseStatus: 'NOT_STARTED' }],
    defaultModuleName: 'G',
    simpleStoryTitle: 'S',
  })
  foreignProjectId = foreignProject.id
  foreignItemId = (await persistence.unitOfWork.createItemWithRelations(
    { ...mutation, tenantId: otherTenantId, actorUserId: userIds.outsider },
    { projectId: foreignProjectId, type: 'TASK', title: 'Card estrangeiro' },
  )).id
}

async function createCommentApi(body: string, options: { parentId?: string; token?: string; pid?: string; iid?: string } = {}) {
  const response = await request(commentsUrl(options.pid, options.iid), options.token ?? tokens.author, {
    method: 'POST',
    body: JSON.stringify({ body, ...(options.parentId ? { parentId: options.parentId } : {}) }),
  })
  return response
}

beforeAll(async () => {
  await seed()
})

beforeEach(() => {
  sqlite.query('DELETE FROM item_comment_likes').run()
  sqlite.query('DELETE FROM item_comments').run()
  sqlite.query('DELETE FROM notification_events').run()
})

describe('validação de comentários', () => {
  test('rejeita vazio, longo e menção malformada e aceita comentário válido', () => {
    expect(createCommentSchema.safeParse({ body: '   ' }).success).toBe(false)
    expect(createCommentSchema.safeParse({ body: 'x'.repeat(2001) }).success).toBe(false)
    expect(createCommentSchema.safeParse({ body: '@[Ana](mention:) oi' }).success).toBe(false)
    expect(createCommentSchema.safeParse({ body: 'Oi @[Ana](mention:user-1)', parentId: 'c1' }).success).toBe(true)
    expect(updateCommentSchema.safeParse({ body: 'Atualizado' }).success).toBe(true)
  })
})

describe('API de comentários', () => {
  test('membro cria, lista raízes com resumo, responde e lista respostas sob demanda; viewer só lê', async () => {
    const created = await createCommentApi('Primeiro comentário')
    expect(created.status).toBe(201)
    const root = await created.json() as { id: string; body: string; parentId: string | null; author: { name: string }; likesCount: number; likedByMe: boolean }
    expect(root).toMatchObject({ body: 'Primeiro comentário', parentId: null, author: { name: 'Ana Autora' }, likesCount: 0, likedByMe: false })

    const reply = await createCommentApi('Resposta', { parentId: root.id })
    expect(reply.status).toBe(201)
    const replyBody = await reply.json() as { id: string; parentId: string | null }
    expect(replyBody.parentId).toBe(root.id)
    const replyToReply = await createCommentApi('Resposta à resposta', { parentId: replyBody.id })
    expect((await replyToReply.json() as { parentId: string }).parentId).toBe(root.id)

    const list = await request(commentsUrl(), tokens.viewer)
    expect(list.status).toBe(200)
    const page = await list.json() as { data: Array<Record<string, unknown>>; total: number; summary: Record<string, number> }
    expect(page.total).toBe(1)
    expect(page.data).toHaveLength(1)
    expect(page.data[0]).toMatchObject({ id: root.id, replyCount: 2 })
    expect(page.data[0]).not.toHaveProperty('replies')
    expect(page.summary).toEqual({ commentsCount: 3, repliesCount: 2, likesCount: 0 })

    const replies = await request(`${commentsUrl()}/${root.id}/replies`, tokens.viewer)
    expect(replies.status).toBe(200)
    const repliesPage = await replies.json() as { data: Array<{ body: string; parentId: string }>; total: number }
    expect(repliesPage.total).toBe(2)
    expect(repliesPage.data.map(row => row.parentId)).toEqual([root.id, root.id])
    expect((await request(`${commentsUrl()}/${replyBody.id}/replies`, tokens.viewer)).status).toBe(404)

    // VIEWER não publica, não edita, não exclui e não curte
    expect((await createCommentApi('Sem permissão', { token: tokens.viewer })).status).toBe(403)
    expect((await request(`${commentsUrl()}/${root.id}`, tokens.viewer, { method: 'PATCH', body: JSON.stringify({ body: 'x' }) })).status).toBe(403)
    expect((await request(`${commentsUrl()}/${root.id}`, tokens.viewer, { method: 'DELETE' })).status).toBe(403)
    expect((await request(`${commentsUrl()}/${root.id}/like`, tokens.viewer, { method: 'PUT' })).status).toBe(403)
  })

  test('pagina raízes de 3 em 3 e mantém o resumo total do item', async () => {
    for (let index = 0; index < 4; index += 1) {
      expect((await createCommentApi(`Raiz ${index}`)).status).toBe(201)
    }
    const first = await request(`${commentsUrl()}?page=1&limit=3`, tokens.viewer)
    const firstPage = await first.json() as { data: unknown[]; total: number; summary: Record<string, number> }
    expect(firstPage.data).toHaveLength(3)
    expect(firstPage.total).toBe(4)
    expect(firstPage.summary).toEqual({ commentsCount: 4, repliesCount: 0, likesCount: 0 })
    const second = await (await request(`${commentsUrl()}?page=2&limit=3`, tokens.viewer)).json() as { data: unknown[] }
    expect(second.data).toHaveLength(1)
  })

  test('curte e descurte de forma idempotente com estado por usuário e atualiza resumo', async () => {
    const root = await (await createCommentApi('Curtível')).json() as { id: string }
    const url = `${commentsUrl()}/${root.id}/like`
    const first = await request(url, tokens.other, { method: 'PUT' })
    expect(first.status).toBe(200)
    expect(await first.json()).toEqual({ commentId: root.id, likesCount: 1, likedByMe: true })
    expect(await (await request(url, tokens.other, { method: 'PUT' })).json()).toEqual({ commentId: root.id, likesCount: 1, likedByMe: true })
    expect(await (await request(url, tokens.author, { method: 'PUT' })).json()).toEqual({ commentId: root.id, likesCount: 2, likedByMe: true })
    const list = await (await request(commentsUrl(), tokens.viewer)).json() as { summary: { likesCount: number }; data: Array<{ likedByMe: boolean; likesCount: number }> }
    expect(list.summary.likesCount).toBe(2)
    expect(list.data[0]).toMatchObject({ likesCount: 2, likedByMe: false })
    expect(await (await request(url, tokens.other, { method: 'DELETE' })).json()).toEqual({ commentId: root.id, likesCount: 1, likedByMe: false })
    expect(await (await request(url, tokens.other, { method: 'DELETE' })).json()).toEqual({ commentId: root.id, likesCount: 1, likedByMe: false })
  })

  test('autor edita; outro membro recebe 403; ADMIN exclui de terceiro; excluir raiz remove respostas e curtidas', async () => {
    const root = await (await createCommentApi('Para editar')).json() as { id: string }
    const reply = await (await createCommentApi('Resposta', { parentId: root.id })).json() as { id: string }
    const patchOther = await request(`${commentsUrl()}/${root.id}`, tokens.other, { method: 'PATCH', body: JSON.stringify({ body: 'Tentativa' }) })
    expect(patchOther.status).toBe(403)
    const patched = await request(`${commentsUrl()}/${root.id}`, tokens.author, { method: 'PATCH', body: JSON.stringify({ body: 'Editado' }) })
    expect(patched.status).toBe(200)
    const updated = await patched.json() as { body: string; editedAt: string | null; author: { name: string } }
    expect(updated.body).toBe('Editado')
    expect(updated.editedAt).toBeString()
    expect(updated.author.name).toBe('Ana Autora')

    await request(`${commentsUrl()}/${reply.id}/like`, tokens.other, { method: 'PUT' })
    expect((await request(`${commentsUrl()}/${root.id}`, tokens.other, { method: 'DELETE' })).status).toBe(403)
    const adminDelete = await request(`${commentsUrl()}/${root.id}`, tokens.admin, { method: 'DELETE' })
    expect(adminDelete.status).toBe(204)
    expect((await request(`${commentsUrl()}/${reply.id}/replies`, tokens.viewer)).status).toBe(404)
    expect((await request(commentsUrl(), tokens.viewer)).status).toBe(200)
    expect(await (await request(commentsUrl(), tokens.viewer)).json()).toMatchObject({ data: [], total: 0, summary: { commentsCount: 0, repliesCount: 0, likesCount: 0 } })
  })

  test('menções válidas geram eventos e edição notifica apenas menção nova; menção externa é rejeitada', async () => {
    const mentionBody = `Oi @[Bruno Outro](mention:${userIds.other})`
    const created = await createCommentApi(mentionBody)
    expect(created.status).toBe(201)
    const comment = await created.json() as { id: string }
    const events = sqlite.query<{ event_key: string; payload_json: string; idempotency_key: string }, [string]>(
      'SELECT event_key, payload_json, idempotency_key FROM notification_events WHERE tenant_id = ? ORDER BY event_key',
    ).all(tenantId)
    expect(events.map(event => event.event_key)).toEqual(['card.followed.comment', 'mention.created'])
    expect(JSON.parse(events.find(event => event.event_key === 'mention.created')!.payload_json)).toMatchObject({
      mentionedUserId: userIds.other, mentionedEmail: emails.other, commentId: comment.id, source: 'comment', authorName: 'Ana Autora',
    })
    expect(JSON.parse(events.find(event => event.event_key === 'card.followed.comment')!.payload_json)).toMatchObject({
      commentId: comment.id, commentAuthorName: 'Ana Autora', mentionedUserIds: [userIds.other], commentExcerpt: 'Oi @Bruno Outro', source: 'comment',
    })

    // editar mantendo a mesma menção não gera novo evento; adicionar nova gera
    const editedSame = await request(`${commentsUrl()}/${comment.id}`, tokens.author, {
      method: 'PATCH', body: JSON.stringify({ body: `${mentionBody}, editado` }),
    })
    expect(editedSame.status).toBe(200)
    expect(sqlite.query<{ count: number }, [string]>('SELECT count(*) AS count FROM notification_events WHERE tenant_id = ?').get(tenantId)?.count).toBe(2)
    const editedNew = await request(`${commentsUrl()}/${comment.id}`, tokens.author, {
      method: 'PATCH', body: JSON.stringify({ body: `${mentionBody} e @[Admin Gestora](mention:${userIds.admin})` }),
    })
    expect(editedNew.status).toBe(200)
    const mentionEvents = sqlite.query<{ idempotency_key: string }, [string]>(
      "SELECT idempotency_key FROM notification_events WHERE tenant_id = ? AND event_key = 'mention.created' ORDER BY idempotency_key",
    ).all(tenantId)
    expect(mentionEvents.map(row => row.idempotency_key)).toEqual([
      `comment:${comment.id}:mention:${userIds.admin}`,
      `comment:${comment.id}:mention:${userIds.other}`,
    ].sort())

    const invalid = await createCommentApi(`Oi @[Fora](mention:${userIds.outsider})`)
    expect(invalid.status).toBe(422)
    expect((await invalid.json() as { error: { code: string } }).error.code).toBe('COMMENT_MENTION_INVALID')
  })

  test('card arquivado é somente leitura; isolamento por projeto/tenant; pai de outro card não vaza', async () => {
    const roots = await (await request(commentsUrl(projectId, archivedItemId), tokens.author, {
      method: 'POST', body: JSON.stringify({ body: 'Tentativa em arquivado' }),
    }))
    expect(roots.status).toBe(409)
    // arquivo existente ainda pode ser lido (cria um antes de arquivar via banco)
    const existing = await createCommentApi('Comentário em card ativo')
    const existingId = (await existing.json() as { id: string }).id

    const crossProjectRead = await request(commentsUrl(otherProjectId, otherItemId), tokens.viewer)
    expect(crossProjectRead.status).toBe(200)
    const crossProjectWrite = await createCommentApi('Sem acesso', { pid: otherProjectId, iid: otherItemId, token: tokens.outsider })
    expect([403, 404]).toContain(crossProjectWrite.status)
    const foreignTarget = await createCommentApi('Outro tenant', { pid: foreignProjectId, iid: foreignItemId, token: tokens.author })
    expect([403, 404]).toContain(foreignTarget.status)
    const foreignRead = await request(commentsUrl(foreignProjectId, foreignItemId), tokens.author)
    expect([403, 404]).toContain(foreignRead.status)

    const otherRoot = await (await request(commentsUrl(otherProjectId, otherItemId), tokens.author, {
      method: 'POST', body: JSON.stringify({ body: 'Raiz em outro card' }),
    })).json() as { id: string }
    const badParent = await createCommentApi('Resposta cross-card', { parentId: otherRoot.id })
    expect(badParent.status).toBe(404)
    const badParentMissing = await createCommentApi('Resposta sem pai', { parentId: 'nao-existe' })
    expect(badParentMissing.status).toBe(404)

    // comentários não geram logs automáticos nem diário
    const logsBefore = sqlite.query<{ count: number }, [string]>('SELECT count(*) AS count FROM item_logs WHERE tenant_id = ?').get(tenantId)?.count ?? 0
    await request(`${commentsUrl()}/${existingId}/like`, tokens.other, { method: 'PUT' })
    expect(sqlite.query<{ count: number }, [string]>('SELECT count(*) AS count FROM item_logs WHERE tenant_id = ?').get(tenantId)?.count ?? 0).toBe(logsBefore)
  })
})
