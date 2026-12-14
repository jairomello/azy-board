import type { Pool, PoolClient } from 'pg'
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

interface PgCommentRow {
  [key: string]: unknown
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
  liked_by_me: boolean
  reply_count?: number
}

function mapComment(row: PgCommentRow): CommentRecord {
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

function commentSelectSql(tableAlias = 'c'): string {
  return `
    SELECT ${tableAlias}.id, ${tableAlias}.tenant_id, ${tableAlias}.project_id, ${tableAlias}.item_id, ${tableAlias}.parent_id,
           ${tableAlias}.author_id, ${tableAlias}.body, ${tableAlias}.created_at, ${tableAlias}.updated_at, ${tableAlias}.edited_at,
           u.name AS author_name, u.avatar_url AS author_avatar_url,
           (SELECT count(*)::int FROM item_comment_likes l
            WHERE l.tenant_id = ${tableAlias}.tenant_id AND l.comment_id = ${tableAlias}.id) AS likes_count,
           EXISTS(
             SELECT 1 FROM item_comment_likes l
             WHERE l.tenant_id = ${tableAlias}.tenant_id AND l.comment_id = ${tableAlias}.id AND l.user_id = $1
           ) AS liked_by_me
    FROM item_comments ${tableAlias}
    LEFT JOIN users u ON u.tenant_id = ${tableAlias}.tenant_id AND u.id = ${tableAlias}.author_id
  `
}

async function selectComment(
  client: PoolClient,
  tenantId: string,
  projectId: string,
  itemId: string,
  commentId: string,
  viewerId = '',
): Promise<CommentRecord | null> {
  const result = await client.query(
    `${commentSelectSql()}
     WHERE c.tenant_id = $2 AND c.project_id = $3 AND c.item_id = $4 AND c.id = $5`,
    [viewerId, tenantId, projectId, itemId, commentId],
  )
  return result.rows[0] ? mapComment(result.rows[0] as PgCommentRow) : null
}

async function appendCommentNotification(
  client: PoolClient,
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
): Promise<void> {
  await client.query(
    `INSERT INTO notification_events
       (id, tenant_id, project_id, event_key, actor_id, actor_kind, item_id, item_title_snapshot,
        payload_json, occurred_at, idempotency_key)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     ON CONFLICT (tenant_id, idempotency_key) DO NOTHING`,
    [
      generateId(), context.tenantId, input.projectId, input.eventKey, context.actorUserId,
      context.actorKind === 'SYSTEM' ? 'SYSTEM' : 'USER', input.itemId, input.itemTitle,
      JSON.stringify(input.payload), input.occurredAt, input.idempotencyKey,
    ],
  )
}

async function captureCommentMentionEvents(
  client: PoolClient,
  context: MutationContext,
  comment: { id: string; projectId: string; itemId: string; itemTitle: string | null; createdAt: string; authorName: string },
  mentions: CommentCreateNotification['mentions'],
): Promise<void> {
  for (const mention of mentions) {
    await appendCommentNotification(client, context, {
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

export function createPostgresCommentPort(pool: Pool): CommentPort {
  async function tx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const result = await fn(client)
      await client.query('COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  }

  return {
    async listCommentThreads(context, projectId, itemId, { page, limit, viewerId }): Promise<CommentPageRecord> {
      const offset = (page - 1) * limit
      const client = await pool.connect()
      try {
        const rows = await client.query(
          `SELECT c.id, c.tenant_id, c.project_id, c.item_id, c.parent_id, c.author_id, c.body,
                  c.created_at, c.updated_at, c.edited_at,
                  u.name AS author_name, u.avatar_url AS author_avatar_url,
                  (SELECT count(*)::int FROM item_comment_likes l
                   WHERE l.tenant_id = c.tenant_id AND l.comment_id = c.id) AS likes_count,
                  EXISTS(
                    SELECT 1 FROM item_comment_likes l
                    WHERE l.tenant_id = c.tenant_id AND l.comment_id = c.id AND l.user_id = $1
                  ) AS liked_by_me,
                  (SELECT count(*)::int FROM item_comments r
                   WHERE r.tenant_id = c.tenant_id AND r.item_id = c.item_id AND r.parent_id = c.id) AS reply_count
           FROM item_comments c
           LEFT JOIN users u ON u.tenant_id = c.tenant_id AND u.id = c.author_id
           WHERE c.tenant_id = $2 AND c.project_id = $3 AND c.item_id = $4 AND c.parent_id IS NULL
           ORDER BY c.created_at DESC, c.id DESC
           LIMIT $5 OFFSET $6`,
          [viewerId, context.tenantId, projectId, itemId, limit, offset],
        )
        const totalResult = await client.query(
          `SELECT count(*)::int AS count FROM item_comments
           WHERE tenant_id = $1 AND project_id = $2 AND item_id = $3 AND parent_id IS NULL`,
          [context.tenantId, projectId, itemId],
        )
        const summaryResult = await client.query(
          `SELECT
             (SELECT count(*)::int FROM item_comments WHERE tenant_id = $1 AND project_id = $2 AND item_id = $3) AS comments_count,
             (SELECT count(*)::int FROM item_comments WHERE tenant_id = $4 AND project_id = $5 AND item_id = $6 AND parent_id IS NOT NULL) AS replies_count,
             (SELECT count(*)::int FROM item_comment_likes l
                JOIN item_comments c ON c.tenant_id = l.tenant_id AND c.id = l.comment_id
              WHERE c.tenant_id = $7 AND c.project_id = $8 AND c.item_id = $9) AS likes_count`,
          [
            context.tenantId, projectId, itemId,
            context.tenantId, projectId, itemId,
            context.tenantId, projectId, itemId,
          ],
        )
        const summaryRow = summaryResult.rows[0] as Record<string, unknown> | undefined
        const summary: CommentSummaryRecord = {
          commentsCount: Number(summaryRow?.comments_count ?? 0),
          repliesCount: Number(summaryRow?.replies_count ?? 0),
          likesCount: Number(summaryRow?.likes_count ?? 0),
        }
        return {
          data: rows.rows.map(row => ({
            ...mapComment(row as PgCommentRow),
            replyCount: Number((row as PgCommentRow).reply_count ?? 0),
          })),
          total: Number((totalResult.rows[0] as { count?: number } | undefined)?.count ?? 0),
          page,
          limit,
          summary,
        }
      } finally {
        client.release()
      }
    },

    async listCommentReplies(context, projectId, itemId, commentId, { page, limit, viewerId }): Promise<CommentReplyPageRecord | null> {
      const client = await pool.connect()
      try {
        const root = await client.query(
          `SELECT id FROM item_comments
           WHERE tenant_id = $1 AND project_id = $2 AND item_id = $3 AND id = $4 AND parent_id IS NULL`,
          [context.tenantId, projectId, itemId, commentId],
        )
        if (!root.rows[0]) return null
        const offset = (page - 1) * limit
        const rows = await client.query(
          `${commentSelectSql()}
           WHERE c.tenant_id = $2 AND c.project_id = $3 AND c.item_id = $4 AND c.parent_id = $5
           ORDER BY c.created_at ASC, c.id ASC
           LIMIT $6 OFFSET $7`,
          [viewerId, context.tenantId, projectId, itemId, commentId, limit, offset],
        )
        const totalResult = await client.query(
          `SELECT count(*)::int AS count FROM item_comments
           WHERE tenant_id = $1 AND project_id = $2 AND item_id = $3 AND parent_id = $4`,
          [context.tenantId, projectId, itemId, commentId],
        )
        return {
          data: rows.rows.map(row => mapComment(row as PgCommentRow)),
          total: Number((totalResult.rows[0] as { count?: number } | undefined)?.count ?? 0),
          page,
          limit,
        }
      } finally {
        client.release()
      }
    },

    async getComment(context, projectId, itemId, commentId, viewerId = ''): Promise<CommentRecord | null> {
      const client = await pool.connect()
      try {
        return await selectComment(client, context.tenantId, projectId, itemId, commentId, viewerId)
      } finally {
        client.release()
      }
    },

    async createComment(context: MutationContext, projectId, itemId, input: NewCommentRecord, notification: CommentCreateNotification): Promise<CommentRecord> {
      return tx(async (client) => {
        const itemResult = await client.query(
          'SELECT title FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
          [context.tenantId, projectId, itemId],
        )
        const item = itemResult.rows[0] as { title?: string } | undefined
        if (!item) throw new Error('ITEM_NOT_FOUND')
        if (!context.actorUserId) throw new Error('COMMENT_AUTHOR_REQUIRED')

        let rootParentId: string | null = null
        if (input.parentId) {
          const parentResult = await client.query(
            `SELECT id, parent_id FROM item_comments
             WHERE tenant_id = $1 AND project_id = $2 AND item_id = $3 AND id = $4`,
            [context.tenantId, projectId, itemId, input.parentId],
          )
          const parent = parentResult.rows[0] as { id: string; parent_id: string | null } | undefined
          if (!parent) throw new Error('COMMENT_PARENT_NOT_FOUND')
          rootParentId = parent.parent_id ?? parent.id
        }

        const id = generateId()
        const now = new Date().toISOString()
        await client.query(
          `INSERT INTO item_comments
             (id, tenant_id, project_id, item_id, parent_id, author_id, body, created_at, updated_at, edited_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NULL)`,
          [id, context.tenantId, projectId, itemId, rootParentId, context.actorUserId, input.body, now, now],
        )

        const itemTitle = item.title ?? null
        await captureCommentMentionEvents(client, context, {
          id, projectId, itemId, itemTitle, createdAt: now, authorName: notification.authorName,
        }, notification.mentions)
        await appendCommentNotification(client, context, {
          projectId,
          itemId,
          itemTitle,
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
        return (await selectComment(client, context.tenantId, projectId, itemId, id, context.actorUserId))!
      })
    },

    async updateComment(context: MutationContext, projectId, itemId, commentId, input, notification): Promise<CommentRecord | null> {
      return tx(async (client) => {
        const existing = await client.query(
          'SELECT id FROM item_comments WHERE tenant_id = $1 AND project_id = $2 AND item_id = $3 AND id = $4',
          [context.tenantId, projectId, itemId, commentId],
        )
        if (!existing.rows[0]) return null
        const now = new Date().toISOString()
        await client.query(
          `UPDATE item_comments SET body = $1, updated_at = $2, edited_at = $2
           WHERE tenant_id = $3 AND project_id = $4 AND item_id = $5 AND id = $6`,
          [input.body, now, context.tenantId, projectId, itemId, commentId],
        )
        if (notification.newMentions.length > 0) {
          const itemResult = await client.query(
            'SELECT title FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
            [context.tenantId, projectId, itemId],
          )
          const itemTitle = (itemResult.rows[0] as { title?: string } | undefined)?.title ?? null
          await captureCommentMentionEvents(client, context, {
            id: commentId, projectId, itemId, itemTitle, createdAt: now, authorName: notification.authorName,
          }, notification.newMentions)
        }
        return selectComment(client, context.tenantId, projectId, itemId, commentId, context.actorUserId ?? '')
      })
    },

    async deleteComment(context, projectId, itemId, commentId): Promise<boolean> {
      const client = await pool.connect()
      try {
        const result = await client.query(
          'DELETE FROM item_comments WHERE tenant_id = $1 AND project_id = $2 AND item_id = $3 AND id = $4',
          [context.tenantId, projectId, itemId, commentId],
        )
        return (result.rowCount ?? 0) > 0
      } finally {
        client.release()
      }
    },

    async setCommentLike(context, projectId, itemId, commentId, userId, liked): Promise<CommentLikeResult | null> {
      return tx(async (client) => {
        const comment = await client.query(
          'SELECT id FROM item_comments WHERE tenant_id = $1 AND project_id = $2 AND item_id = $3 AND id = $4',
          [context.tenantId, projectId, itemId, commentId],
        )
        if (!comment.rows[0]) return null
        if (liked) {
          await client.query(
            `INSERT INTO item_comment_likes (id, tenant_id, comment_id, user_id, created_at)
             VALUES ($1,$2,$3,$4,$5) ON CONFLICT (tenant_id, comment_id, user_id) DO NOTHING`,
            [generateId(), context.tenantId, commentId, userId, new Date().toISOString()],
          )
        } else {
          await client.query(
            'DELETE FROM item_comment_likes WHERE tenant_id = $1 AND comment_id = $2 AND user_id = $3',
            [context.tenantId, commentId, userId],
          )
        }
        const countResult = await client.query(
          'SELECT count(*)::int AS count FROM item_comment_likes WHERE tenant_id = $1 AND comment_id = $2',
          [context.tenantId, commentId],
        )
        const mineResult = await client.query(
          'SELECT 1 FROM item_comment_likes WHERE tenant_id = $1 AND comment_id = $2 AND user_id = $3',
          [context.tenantId, commentId, userId],
        )
        return {
          commentId,
          likesCount: Number((countResult.rows[0] as { count?: number } | undefined)?.count ?? 0),
          likedByMe: (mineResult.rowCount ?? 0) > 0,
        }
      })
    },
  }
}
