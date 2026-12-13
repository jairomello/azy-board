import type { Pool } from 'pg'
import type { NotificationCenterPort } from '../../persistence/ports'
import type { NotificationListQuery, NotificationPage, NotificationRecord, PersistenceContext } from '../../persistence/models'

type Row = Record<string, unknown>

function mapRow(row: Row): NotificationRecord {
  return {
    id: row.id as string, tenantId: row.tenant_id as string, userId: row.user_id as string,
    eventId: row.event_id as string, eventKey: row.event_key as string,
    projectId: (row.project_id as string | null) ?? null, itemId: (row.item_id as string | null) ?? null,
    title: row.title as string, body: row.body as string, payloadJson: row.payload_json as string,
    reasonCode: (row.reason_code as string | null) ?? null, linkUrl: (row.link_url as string | null) ?? null,
    readAt: (row.read_at as string | null) ?? null, expiresAt: row.expires_at as string, createdAt: row.created_at as string,
  }
}

function accessSql(alias: string, globalGroupParam: string): string {
  return `(${alias}.project_id IS NULL
    OR EXISTS (SELECT 1 FROM memberships m WHERE m.tenant_id = ${alias}.tenant_id AND m.project_id = ${alias}.project_id AND m.user_id = ${alias}.user_id)
    OR EXISTS (SELECT 1 FROM projects p WHERE p.tenant_id = ${alias}.tenant_id AND p.id = ${alias}.project_id AND p.manager_user_id = ${alias}.user_id)
    OR ${globalGroupParam} IN ('ADMIN','ROOT'))`
}

export function createPostgresNotificationCenterPort(pool: Pool): NotificationCenterPort {
  async function q(sql: string, params: unknown[] = []): Promise<Row[]> {
    const result = await pool.query(sql, params)
    return result.rows as Row[]
  }
  async function q1(sql: string, params: unknown[] = []): Promise<Row | null> {
    const rows = await q(sql, params)
    return rows[0] ?? null
  }

  async function countUnread(context: PersistenceContext, nowIso: string, retentionCutoff: string): Promise<number> {
    const row = await q1(
      `SELECT COUNT(*)::int AS count FROM notifications n
       WHERE n.tenant_id = $1 AND n.user_id = $2 AND n.read_at IS NULL
         AND n.created_at >= $3 AND n.expires_at > $4 AND ${accessSql('n', '$5')}`,
      [context.tenantId, context.actorUserId ?? '', retentionCutoff, nowIso, context.globalGroup ?? null],
    )
    return Number(row?.count ?? 0)
  }

  return {
    async list(context, query: NotificationListQuery): Promise<NotificationPage> {
      const params: unknown[] = [context.tenantId, context.actorUserId ?? '', query.retentionCutoff, query.nowIso]
      let where = `n.tenant_id = $1 AND n.user_id = $2 AND n.created_at >= $3 AND n.expires_at > $4`
      params.push(context.globalGroup ?? null)
      where += ` AND ${accessSql('n', `$${params.length}`)}`
      if (query.unread) where += ' AND n.read_at IS NULL'
      if (query.projectId) { params.push(query.projectId); where += ` AND n.project_id = $${params.length}` }
      if (query.cursor) {
        const [createdAt, id] = query.cursor.split('|')
        if (createdAt && id) {
          params.push(createdAt, createdAt, id)
          where += ` AND (n.created_at < $${params.length - 2} OR (n.created_at = $${params.length - 1} AND n.id < $${params.length}))`
        }
      }
      params.push(query.limit + 1)
      const rows = await q(
        `SELECT n.* FROM notifications n WHERE ${where}
         ORDER BY n.created_at DESC, n.id DESC LIMIT $${params.length}`,
        params,
      )
      const hasMore = rows.length > query.limit
      const items = rows.slice(0, query.limit).map(mapRow)
      const last = items[items.length - 1]
      return {
        items,
        nextCursor: hasMore && last ? `${last.createdAt}|${last.id}` : null,
        unreadCount: await countUnread(context, query.nowIso, query.retentionCutoff),
      }
    },

    async get(context, notificationId, nowIso): Promise<NotificationRecord | null> {
      const row = await q1(
        `SELECT n.* FROM notifications n
         WHERE n.tenant_id = $1 AND n.user_id = $2 AND n.id = $3 AND n.expires_at > $4
           AND ${accessSql('n', '$5')}`,
        [context.tenantId, context.actorUserId ?? '', notificationId, nowIso, context.globalGroup ?? null],
      )
      return row ? mapRow(row) : null
    },

    countUnread,

    async markRead(context, notificationId, readAt): Promise<boolean> {
      const result = await pool.query(
        'UPDATE notifications SET read_at = $1 WHERE tenant_id = $2 AND user_id = $3 AND id = $4 AND read_at IS NULL',
        [readAt, context.tenantId, context.actorUserId ?? '', notificationId],
      )
      return (result.rowCount ?? 0) > 0
    },

    async markAllRead(context, readAt, nowIso, retentionCutoff): Promise<number> {
      const result = await pool.query(
        `UPDATE notifications SET read_at = $1
         WHERE tenant_id = $2 AND user_id = $3 AND read_at IS NULL AND created_at >= $4 AND expires_at > $5`,
        [readAt, context.tenantId, context.actorUserId ?? '', retentionCutoff, nowIso],
      )
      return result.rowCount ?? 0
    },
  }
}
