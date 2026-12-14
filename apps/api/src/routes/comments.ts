import { Hono, type Context } from 'hono'
import type { HonoEnv } from '../types/hono'
import type { RequestContext } from '@azy-board/api-contracts'
import { parseCommentBody } from '@azy-board/domain'
import { authMiddleware, requireRole, requestOrigin } from '../middleware/auth'
import { persistence } from '../persistence/runtime'
import { userMutationContext, userPersistenceContext } from '../persistence/context'
import { createCommentSchema, parseJson, updateCommentSchema } from '../validation'
import type { CommentNotificationTarget, ItemRecord, MutationContext, PersistenceContext } from '../persistence/models'

export const commentsRouter = new Hono<HonoEnv>()
commentsRouter.use('*', authMiddleware)

interface CommentScope {
  ctx: RequestContext
  projectId: string
  itemId: string
  item: ItemRecord
  persistenceContext: PersistenceContext
  memberRole: 'ADMIN' | 'MEMBER' | 'VIEWER'
}

async function loadScope(c: Context<HonoEnv>): Promise<CommentScope | null> {
  const ctx = c.get('ctx') as RequestContext
  const projectId = c.req.param('projectId')
  const itemId = c.req.param('itemId')
  if (!projectId || !itemId) return null
  const persistenceContext = userPersistenceContext(ctx)
  // [TENANT] Ancora todas as operações ao item do projeto no tenant autenticado.
  const item = await persistence.items.getItem(persistenceContext, projectId, itemId)
  if (!item) return null
  return {
    ctx,
    projectId,
    itemId,
    item,
    persistenceContext,
    memberRole: c.get('memberRole'),
  }
}

function parsePagination(c: Context<HonoEnv>): { page: number; limit: number } {
  const parse = (raw: string | undefined, fallback: number, max: number) => {
    const value = Number(raw)
    if (!Number.isFinite(value) || value < 1) return fallback
    return Math.min(max, Math.trunc(value))
  }
  return {
    page: parse(c.req.query('page'), 1, 1_000_000),
    limit: parse(c.req.query('limit'), 20, 100),
  }
}

function archivedResponse(c: Context<HonoEnv>) {
  return c.json({
    error: 'Card arquivado está somente leitura para comentários',
    code: 'COMMENT_ITEM_ARCHIVED',
    retryable: false,
  }, 409)
}

async function resolveMentionTargets(
  scope: CommentScope,
  body: string,
): Promise<{ ok: true; targets: CommentNotificationTarget[]; mentionedUserIds: string[] } | { ok: false }> {
  const parsed = parseCommentBody(body)
  if (parsed.mentionIds.length === 0) return { ok: true, targets: [], mentionedUserIds: [] }
  // [TENANT] Membros do projeto resolvidos no tenant autenticado; menção externa é rejeitada.
  const members = await persistence.projects.listProjectMembers(scope.persistenceContext, scope.projectId)
  const membersById = new Map(members.map(member => [member.userId, member]))
  const targets: CommentNotificationTarget[] = []
  const mentionedUserIds: string[] = []
  for (const userId of parsed.mentionIds) {
    const member = membersById.get(userId)
    if (!member) return { ok: false }
    if (userId === scope.ctx.userId) continue
    targets.push({ userId: member.userId, email: member.email, name: member.name })
    mentionedUserIds.push(userId)
  }
  return { ok: true, targets, mentionedUserIds }
}

function mentionInvalidResponse(c: Context<HonoEnv>) {
  return c.json({
    error: 'Menção inválida: o usuário não é membro deste projeto',
    code: 'COMMENT_MENTION_INVALID',
    retryable: false,
  }, 422)
}

async function currentAuthorName(scope: CommentScope): Promise<string> {
  const user = await persistence.identity.findUser(scope.persistenceContext, scope.ctx.userId)
  return user?.name ?? scope.ctx.email
}

function commentErrorResponse(c: Context<HonoEnv>, error: unknown) {
  const message = error instanceof Error ? error.message : ''
  if (message === 'COMMENT_PARENT_NOT_FOUND') {
    return c.json({ error: 'Comentário pai não encontrado', code: 'RESOURCE_NOT_FOUND', retryable: false }, 404)
  }
  if (message === 'ITEM_NOT_FOUND') {
    return c.json({ error: 'Item não encontrado', code: 'RESOURCE_NOT_FOUND', retryable: false }, 404)
  }
  throw error
}

// GET /projects/:projectId/items/:itemId/comments
commentsRouter.get('/', requireRole('VIEWER'), async (c) => {
  const scope = await loadScope(c)
  if (!scope) return c.json({ error: 'Item não encontrado' }, 404)
  const { page, limit } = parsePagination(c)
  const result = await persistence.comments.listCommentThreads(scope.persistenceContext, scope.projectId, scope.itemId, {
    page,
    limit,
    viewerId: scope.ctx.userId,
  })
  return c.json(result)
})

// GET /projects/:projectId/items/:itemId/comments/:commentId/replies
commentsRouter.get('/:commentId/replies', requireRole('VIEWER'), async (c) => {
  const scope = await loadScope(c)
  if (!scope) return c.json({ error: 'Item não encontrado' }, 404)
  const { page, limit } = parsePagination(c)
  const result = await persistence.comments.listCommentReplies(
    scope.persistenceContext, scope.projectId, scope.itemId, c.req.param('commentId')!,
    { page, limit, viewerId: scope.ctx.userId },
  )
  if (!result) return c.json({ error: 'Comentário não encontrado' }, 404)
  return c.json(result)
})

// POST /projects/:projectId/items/:itemId/comments
commentsRouter.post('/', requireRole('MEMBER'), async (c) => {
  const scope = await loadScope(c)
  if (!scope) return c.json({ error: 'Item não encontrado' }, 404)
  if (scope.item.status === 'ARCHIVED') return archivedResponse(c)
  const parsed = await parseJson(c, createCommentSchema)
  if (!parsed.ok) return parsed.response
  const mentions = await resolveMentionTargets(scope, parsed.data.body)
  if (!mentions.ok) return mentionInvalidResponse(c)
  const mutationContext: MutationContext = userMutationContext(scope.ctx, requestOrigin(c))
  try {
    const created = await persistence.comments.createComment(
      mutationContext,
      scope.projectId,
      scope.itemId,
      { body: parsed.data.body, parentId: parsed.data.parentId ?? null },
      {
        authorName: await currentAuthorName(scope),
        mentions: mentions.targets,
        mentionedUserIds: mentions.mentionedUserIds,
      },
    )
    return c.json(created, 201)
  } catch (error) {
    return commentErrorResponse(c, error)
  }
})

// PATCH /projects/:projectId/items/:itemId/comments/:commentId
commentsRouter.patch('/:commentId', requireRole('MEMBER'), async (c) => {
  const scope = await loadScope(c)
  if (!scope) return c.json({ error: 'Item não encontrado' }, 404)
  if (scope.item.status === 'ARCHIVED') return archivedResponse(c)
  const parsed = await parseJson(c, updateCommentSchema)
  if (!parsed.ok) return parsed.response
  const commentId = c.req.param('commentId')!
  const existing = await persistence.comments.getComment(scope.persistenceContext, scope.projectId, scope.itemId, commentId)
  if (!existing) return c.json({ error: 'Comentário não encontrado' }, 404)
  if (existing.authorId !== scope.ctx.userId) {
    return c.json({ error: 'Somente o autor pode editar o comentário', code: 'FORBIDDEN', retryable: false }, 403)
  }
  const mentions = await resolveMentionTargets(scope, parsed.data.body)
  if (!mentions.ok) return mentionInvalidResponse(c)
  const previousMentions = new Set(parseCommentBody(existing.body).mentionIds)
  const newMentions = mentions.targets.filter(target => !previousMentions.has(target.userId))
  const mutationContext: MutationContext = userMutationContext(scope.ctx, requestOrigin(c))
  try {
    const updated = await persistence.comments.updateComment(
      mutationContext,
      scope.projectId,
      scope.itemId,
      commentId,
      { body: parsed.data.body },
      { authorName: await currentAuthorName(scope), newMentions },
    )
    if (!updated) return c.json({ error: 'Comentário não encontrado' }, 404)
    return c.json(updated)
  } catch (error) {
    return commentErrorResponse(c, error)
  }
})

// DELETE /projects/:projectId/items/:itemId/comments/:commentId
commentsRouter.delete('/:commentId', requireRole('MEMBER'), async (c) => {
  const scope = await loadScope(c)
  if (!scope) return c.json({ error: 'Item não encontrado' }, 404)
  if (scope.item.status === 'ARCHIVED') return archivedResponse(c)
  const commentId = c.req.param('commentId')!
  const existing = await persistence.comments.getComment(scope.persistenceContext, scope.projectId, scope.itemId, commentId)
  if (!existing) return c.json({ error: 'Comentário não encontrado' }, 404)
  if (existing.authorId !== scope.ctx.userId && scope.memberRole !== 'ADMIN') {
    return c.json({ error: 'Sem permissão para excluir este comentário', code: 'FORBIDDEN', retryable: false }, 403)
  }
  const deleted = await persistence.comments.deleteComment(scope.persistenceContext, scope.projectId, scope.itemId, commentId)
  if (!deleted) return c.json({ error: 'Comentário não encontrado' }, 404)
  return c.body(null, 204)
})

// PUT /projects/:projectId/items/:itemId/comments/:commentId/like
commentsRouter.put('/:commentId/like', requireRole('MEMBER'), async (c) => {
  const scope = await loadScope(c)
  if (!scope) return c.json({ error: 'Item não encontrado' }, 404)
  if (scope.item.status === 'ARCHIVED') return archivedResponse(c)
  const result = await persistence.comments.setCommentLike(
    scope.persistenceContext, scope.projectId, scope.itemId, c.req.param('commentId')!, scope.ctx.userId, true,
  )
  if (!result) return c.json({ error: 'Comentário não encontrado' }, 404)
  return c.json(result)
})

// DELETE /projects/:projectId/items/:itemId/comments/:commentId/like
commentsRouter.delete('/:commentId/like', requireRole('MEMBER'), async (c) => {
  const scope = await loadScope(c)
  if (!scope) return c.json({ error: 'Item não encontrado' }, 404)
  if (scope.item.status === 'ARCHIVED') return archivedResponse(c)
  const result = await persistence.comments.setCommentLike(
    scope.persistenceContext, scope.projectId, scope.itemId, c.req.param('commentId')!, scope.ctx.userId, false,
  )
  if (!result) return c.json({ error: 'Comentário não encontrado' }, 404)
  return c.json(result)
})
