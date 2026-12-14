import type { Database } from 'bun:sqlite'
import { commentExcerpt } from '@azy-board/domain'
import type { CommentPort } from '../../persistence/ports'
import type {
  CommentCreateNotification,
  CommentLikeResult,
  CommentPageRecord,
  CommentRecord,
  CommentReplyPageRecord,
  CommentSummaryRecord,
  NewCommentRecord,
  PersistenceContext,
  MutationContext,
} from '../../persistence/models'
import { generateId } from '../../utils/id'
import { runSqliteAtomic } from './atomicTransaction'
import { appendNotificationEventSync } from './notificationEvents'

interface CommentRow {
  id: string
  tenant_id: string
  project_id: string
  item_id: string
  parent_id: string | null
  author_id: string
  body: string
  created_at: string
  updated_at: string
  edited_at: string | null
  author_name: string | null
  author_avatar_url: string | null
  likes_count: number
  liked_by_me: number
  reply_count?: number
}

function mapComment(row: CommentRow): CommentRecord {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    projectId: row.project_id,
    itemId: row.item_id,
    parentId: row.parent_id,
    authorId: row.author_id,
    body: row.body,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    editedAt: row.edited_at,
    author: row.author_name == null ? null : { id: row.author_id, name: row.author_name, avatarUrl: row.author_avatar_url },
    likesCount: Number(row.likes_count ?? 0),
    likedByMe: Boolean(row.liked_by_me),
  }
}

const COMMENT_SELECT = `
  SELECT c.id, c.tenant_id, c.project_id, c.item_id, c.parent_id, c.author_id, c.body,
         c.created_at, c.updated_at, c.edited_at,
         u.name AS author_name, u.avatar_url AS author_avatar_url,
         (SELECT count(*) FROM item_comment_likes l WHERE l.tenant_id = c.tenant_id AND l.comment_id = c.id) AS likes_count,
         EXISTS(
           SELECT 1 FROM item_comment_likes l
           WHERE l.tenant_id = c.tenant_id AND l.comment_id = c.id AND l.user_id = ?
         ) AS liked_by_me
  FROM item_comments c
  LEFT JOIN users u ON u.tenant_id = c.tenant_id AND u.id = c.author_id
`

function selectComment(sqlite: Database, tenantId: string, projectId: string, itemId: string, commentId: string, viewerId = ''): CommentRecord | null {
  const row = sqlite.query<CommentRow, [string, string, string, string, string]>(`${COMMENT_SELECT}
    WHERE c.tenant_id = ? AND c.project_id = ? AND c.item_id = ? AND c.id = ?`)
    .get(viewerId, tenantId, projectId, itemId, commentId)
  return row ? mapComment(row) : null
}

function appendCommentNotification(
  sqlite: Database,
  context: PersistenceContext | MutationContext,
  input: {
    projectId: string
    itemId: string
    itemTitle: string | null
    eventKey: string
    payload: Record<string, unknown>
    idempotencyKey: string
    occurredAt: string
  },
): void {
  appendNotificationEventSync(sqlite, context.tenantId, {
    projectId: input.projectId,
    eventKey: input.eventKey,
    actorId: context.actorUserId,
    actorKind: context.actorKind === 'SYSTEM' ? 'SYSTEM' : 'USER',
    itemId: input.itemId,
    itemTitleSnapshot: input.itemTitle,
    payload: input.payload,
    occurredAt: input.occurredAt,
    idempotencyKey: input.idempotencyKey,
  })
}

function captureCommentMentionEvents(
  sqlite: Database,
  context: MutationContext,
  comment: { id: string; projectId: string; itemId: string; itemTitle: string | null; createdAt: string; authorName: string },
  mentions: CommentCreateNotification['mentions'],
): void {
  for (const mention of mentions) {
    appendCommentNotification(sqlite, context, {
      projectId: comment.projectId,
      itemId: comment.itemId,
      itemTitle: comment.itemTitle,
      eventKey: 'mention.created',
      payload: {
        mentionedUserId: mention.userId,
        mentionedEmail: mention.email,
        commentId: comment.id,
        source: 'comment',
        authorName: comment.authorName,
      },
      idempotencyKey: `comment:${comment.id}:mention:${mention.userId}`,
      occurredAt: comment.createdAt,
    })
  }
}

export function createSqliteCommentPort(db: unknown, sqlite: Database): CommentPort {
  void db
  return {
    async listCommentThreads(context, projectId, itemId, { page, limit, viewerId }): Promise<CommentPageRecord> {
      const offset = (page - 1) * limit
      const rows = sqlite.query<CommentRow, [string, string, string, string, number, number]>(`
        SELECT c.id, c.tenant_id, c.project_id, c.item_id, c.parent_id, c.author_id, c.body,
               c.created_at, c.updated_at, c.edited_at,
               u.name AS author_name, u.avatar_url AS author_avatar_url,
               (SELECT count(*) FROM item_comment_likes l WHERE l.tenant_id = c.tenant_id AND l.comment_id = c.id) AS likes_count,
               EXISTS(
                 SELECT 1 FROM item_comment_likes l
                 WHERE l.tenant_id = c.tenant_id AND l.comment_id = c.id AND l.user_id = ?
               ) AS liked_by_me,
               (SELECT count(*) FROM item_comments r
                WHERE r.tenant_id = c.tenant_id AND r.item_id = c.item_id AND r.parent_id = c.id) AS reply_count
        FROM item_comments c
        LEFT JOIN users u ON u.tenant_id = c.tenant_id AND u.id = c.author_id
        WHERE c.tenant_id = ? AND c.project_id = ? AND c.item_id = ? AND c.parent_id IS NULL
        ORDER BY c.created_at DESC, c.id DESC
        LIMIT ? OFFSET ?
      `).all(viewerId, context.tenantId, projectId, itemId, limit, offset)

      const totalRow = sqlite.query<{ count: number }, [string, string, string]>(
        'SELECT count(*) AS count FROM item_comments WHERE tenant_id = ? AND project_id = ? AND item_id = ? AND parent_id IS NULL',
      ).get(context.tenantId, projectId, itemId)
      const summaryRow = sqlite.query<{ comments_count: number; replies_count: number; likes_count: number }, [string, string, string, string, string, string, string, string, string]>(`
        SELECT
          (SELECT count(*) FROM item_comments WHERE tenant_id = ? AND project_id = ? AND item_id = ?) AS comments_count,
          (SELECT count(*) FROM item_comments WHERE tenant_id = ? AND project_id = ? AND item_id = ? AND parent_id IS NOT NULL) AS replies_count,
          (SELECT count(*) FROM item_comment_likes l
             JOIN item_comments c ON c.tenant_id = l.tenant_id AND c.id = l.comment_id
           WHERE c.tenant_id = ? AND c.project_id = ? AND c.item_id = ?) AS likes_count
      `).get(
        context.tenantId, projectId, itemId,
        context.tenantId, projectId, itemId,
        context.tenantId, projectId, itemId,
      )
      const summary: CommentSummaryRecord = {
        commentsCount: Number(summaryRow?.comments_count ?? 0),
        repliesCount: Number(summaryRow?.replies_count ?? 0),
        likesCount: Number(summaryRow?.likes_count ?? 0),
      }

      return {
        data: rows.map(row => ({
          ...mapComment(row),
          replyCount: Number(row.reply_count ?? 0),
        })),
        total: Number(totalRow?.count ?? 0),
        page,
        limit,
        summary,
      }
    },

    async listCommentReplies(context, projectId, itemId, commentId, { page, limit, viewerId }): Promise<CommentReplyPageRecord | null> {
      const root = sqlite.query<{ id: string }, [string, string, string, string]>(
        'SELECT id FROM item_comments WHERE tenant_id = ? AND project_id = ? AND item_id = ? AND id = ? AND parent_id IS NULL',
      ).get(context.tenantId, projectId, itemId, commentId)
      if (!root) return null
      const offset = (page - 1) * limit
      const rows = sqlite.query<CommentRow, [string, string, string, string, string, number, number]>(`${COMMENT_SELECT}
        WHERE c.tenant_id = ? AND c.project_id = ? AND c.item_id = ? AND c.parent_id = ?
        ORDER BY c.created_at ASC, c.id ASC
        LIMIT ? OFFSET ?
      `).all(viewerId, context.tenantId, projectId, itemId, commentId, limit, offset)
      const totalRow = sqlite.query<{ count: number }, [string, string, string, string]>(
        'SELECT count(*) AS count FROM item_comments WHERE tenant_id = ? AND project_id = ? AND item_id = ? AND parent_id = ?',
      ).get(context.tenantId, projectId, itemId, commentId)
      return { data: rows.map(mapComment), total: Number(totalRow?.count ?? 0), page, limit }
    },

    async getComment(context, projectId, itemId, commentId, viewerId = ''): Promise<CommentRecord | null> {
      return selectComment(sqlite, context.tenantId, projectId, itemId, commentId, viewerId)
    },

    async createComment(context: MutationContext, projectId, itemId, input: NewCommentRecord, notification: CommentCreateNotification): Promise<CommentRecord> {
      return runSqliteAtomic(sqlite, () => {
        const item = sqlite.query<{ title: string }, [string, string, string]>(
          'SELECT title FROM items WHERE tenant_id = ? AND project_id = ? AND id = ?',
        ).get(context.tenantId, projectId, itemId)
        if (!item) throw new Error('ITEM_NOT_FOUND')
        if (!context.actorUserId) throw new Error('COMMENT_AUTHOR_REQUIRED')

        let rootParentId: string | null = null
        if (input.parentId) {
          const parent = sqlite.query<{ id: string; parent_id: string | null }, [string, string, string, string]>(
            'SELECT id, parent_id FROM item_comments WHERE tenant_id = ? AND project_id = ? AND item_id = ? AND id = ?',
          ).get(context.tenantId, projectId, itemId, input.parentId)
          if (!parent) throw new Error('COMMENT_PARENT_NOT_FOUND')
          rootParentId = parent.parent_id ?? parent.id
        }

        const id = generateId()
        const now = new Date().toISOString()
        sqlite.query(`INSERT INTO item_comments
          (id, tenant_id, project_id, item_id, parent_id, author_id, body, created_at, updated_at, edited_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`)
          .run(id, context.tenantId, projectId, itemId, rootParentId, context.actorUserId, input.body, now, now)

        const meta = { id, projectId, itemId, itemTitle: item.title, createdAt: now, authorName: notification.authorName }
        captureCommentMentionEvents(sqlite, context, meta, notification.mentions)
        appendCommentNotification(sqlite, context, {
          projectId,
          itemId,
          itemTitle: item.title,
          eventKey: 'card.followed.comment',
          payload: {
            commentId: id,
            commentAuthorName: notification.authorName,
            commentExcerpt: commentExcerpt(input.body),
            mentionedUserIds: notification.mentionedUserIds,
            source: 'comment',
          },
          idempotencyKey: `comment:${id}:followed`,
          occurredAt: now,
        })

        return selectComment(sqlite, context.tenantId, projectId, itemId, id, context.actorUserId)!
      })
    },

    async updateComment(context: MutationContext, projectId, itemId, commentId, input, notification): Promise<CommentRecord | null> {
      return runSqliteAtomic(sqlite, () => {
        const existing = sqlite.query<{ id: string }, [string, string, string, string]>(
          'SELECT id FROM item_comments WHERE tenant_id = ? AND project_id = ? AND item_id = ? AND id = ?',
        ).get(context.tenantId, projectId, itemId, commentId)
        if (!existing) return null
        const now = new Date().toISOString()
        sqlite.query('UPDATE item_comments SET body = ?, updated_at = ?, edited_at = ? WHERE tenant_id = ? AND project_id = ? AND item_id = ? AND id = ?')
          .run(input.body, now, now, context.tenantId, projectId, itemId, commentId)

        if (notification.newMentions.length > 0) {
          const item = sqlite.query<{ title: string }, [string, string, string]>(
            'SELECT title FROM items WHERE tenant_id = ? AND project_id = ? AND id = ?',
          ).get(context.tenantId, projectId, itemId)
          captureCommentMentionEvents(sqlite, context, {
            id: commentId,
            projectId,
            itemId,
            itemTitle: item?.title ?? null,
            createdAt: now,
            authorName: notification.authorName,
          }, notification.newMentions)
        }

        return selectComment(sqlite, context.tenantId, projectId, itemId, commentId, context.actorUserId ?? '')
      })
    },

    async deleteComment(context, projectId, itemId, commentId): Promise<boolean> {
      return runSqliteAtomic(sqlite, () => {
        const result = sqlite.query('DELETE FROM item_comments WHERE tenant_id = ? AND project_id = ? AND item_id = ? AND id = ?')
          .run(context.tenantId, projectId, itemId, commentId)
        return result.changes > 0
      })
    },

    async setCommentLike(context, projectId, itemId, commentId, userId, liked): Promise<CommentLikeResult | null> {
      return runSqliteAtomic(sqlite, () => {
        const comment = sqlite.query<{ id: string }, [string, string, string, string]>(
          'SELECT id FROM item_comments WHERE tenant_id = ? AND project_id = ? AND item_id = ? AND id = ?',
        ).get(context.tenantId, projectId, itemId, commentId)
        if (!comment) return null
        if (liked) {
          sqlite.query(`INSERT INTO item_comment_likes (id, tenant_id, comment_id, user_id, created_at)
            VALUES (?, ?, ?, ?, ?) ON CONFLICT(tenant_id, comment_id, user_id) DO NOTHING`)
            .run(generateId(), context.tenantId, commentId, userId, new Date().toISOString())
        } else {
          sqlite.query('DELETE FROM item_comment_likes WHERE tenant_id = ? AND comment_id = ? AND user_id = ?')
            .run(context.tenantId, commentId, userId)
        }
        const row = sqlite.query<{ count: number }, [string, string]>(
          'SELECT count(*) AS count FROM item_comment_likes WHERE tenant_id = ? AND comment_id = ?',
        ).get(context.tenantId, commentId)
        const mine = sqlite.query<{ one: number }, [string, string, string]>(
          'SELECT 1 AS one FROM item_comment_likes WHERE tenant_id = ? AND comment_id = ? AND user_id = ?',
        ).get(context.tenantId, commentId, userId)
        return { commentId, likesCount: Number(row?.count ?? 0), likedByMe: Boolean(mine) }
      })
    },
  }
}
