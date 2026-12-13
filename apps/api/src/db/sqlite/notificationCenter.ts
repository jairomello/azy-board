import type { Database } from 'bun:sqlite'
import type { NotificationCenterPort } from '../../persistence/ports'
import type { NotificationListQuery, NotificationPage, NotificationRecord, PersistenceContext } from '../../persistence/models'

interface RawNotificationRow {
  id: string
  tenant_id: string
  user_id: string
  event_id: string
  event_key: string
  project_id: string | null
  item_id: string | null
  title: string
  body: string
  payload_json: string
  reason_code: string | null
  link_url: string | null
  read_at: string | null
  expires_at: string
  created_at: string
}

function mapRow(row: RawNotificationRow): NotificationRecord {
  return {
    id: row.id, tenantId: row.tenant_id, userId: row.user_id, eventId: row.event_id,
    eventKey: row.event_key, projectId: row.project_id, itemId: row.item_id,
    title: row.title, body: row.body, payloadJson: row.payload_json,
    reasonCode: row.reason_code, linkUrl: row.link_url, readAt: row.read_at,
    expiresAt: row.expires_at, createdAt: row.created_at,
  }
}

function accessSql(alias = 'n'): string {
  return `(${alias}.project_id IS NULL
    OR EXISTS (SELECT 1 FROM memberships m WHERE m.tenant_id = ${alias}.tenant_id AND m.project_id = ${alias}.project_id AND m.user_id = ${alias}.user_id)
    OR EXISTS (SELECT 1 FROM projects p WHERE p.tenant_id = ${alias}.tenant_id AND p.id = ${alias}.project_id AND p.manager_user_id = ${alias}.user_id)
    OR ? IN ('ADMIN','ROOT'))`
}

export function createSqliteNotificationCenterPort(sqlite: Database): NotificationCenterPort {
  function baseParams(context: PersistenceContext): unknown[] {
    return [context.tenantId, context.actorUserId ?? '']
  }

  async function countUnread(context: PersistenceContext, nowIso: string, retentionCutoff: string): Promise<number> {
    const row = sqlite.query(
      `SELECT COUNT(*) AS count FROM notifications n
       WHERE n.tenant_id = ? AND n.user_id = ? AND n.read_at IS NULL
         AND n.created_at >= ? AND n.expires_at > ? AND ${accessSql()}`,
    ).get(...([...baseParams(context), retentionCutoff, nowIso, context.globalGroup ?? null] as never[])) as { count: number } | null
    return Number(row?.count ?? 0)
  }

  return {
    async list(context, query: NotificationListQuery): Promise<NotificationPage> {
      const params: unknown[] = [context.tenantId, context.actorUserId ?? '']
      let where = `n.tenant_id = ? AND n.user_id = ? AND n.created_at >= ? AND n.expires_at > ?`
      params.push(query.retentionCutoff, query.nowIso)
      where += ` AND ${accessSql()}`
      params.push(context.globalGroup ?? null)
      if (query.unread) where += ' AND n.read_at IS NULL'
      if (query.projectId) { where += ' AND n.project_id = ?'; params.push(query.projectId) }
      if (query.cursor) {
        const [createdAt, id] = query.cursor.split('|')
        if (createdAt && id) {
          where += ' AND (n.created_at < ? OR (n.created_at = ? AND n.id < ?))'
          params.push(createdAt, createdAt, id)
        }
      }
      params.push(query.limit + 1)
      const rows = sqlite.query(
        `SELECT n.* FROM notifications n WHERE ${where}
         ORDER BY n.created_at DESC, n.id DESC LIMIT ?`,
      ).all(...(params as never[])) as RawNotificationRow[]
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
      const row = sqlite.query(
        `SELECT n.* FROM notifications n
         WHERE n.tenant_id = ? AND n.user_id = ? AND n.id = ?
           AND n.expires_at > ? AND ${accessSql()}`,
      ).get(context.tenantId, context.actorUserId ?? '', notificationId, nowIso, context.globalGroup ?? null) as RawNotificationRow | null
      return row ? mapRow(row) : null
    },

    countUnread,

    async markRead(context, notificationId, readAt): Promise<boolean> {
      const result = sqlite.query(
        `UPDATE notifications SET read_at = ?
         WHERE tenant_id = ? AND user_id = ? AND id = ? AND read_at IS NULL`,
      ).run(readAt, context.tenantId, context.actorUserId ?? '', notificationId)
      return result.changes > 0
    },

    async markAllRead(context, readAt, nowIso, retentionCutoff): Promise<number> {
      const result = sqlite.query(
        `UPDATE notifications SET read_at = ?
         WHERE tenant_id = ? AND user_id = ? AND read_at IS NULL
           AND created_at >= ? AND expires_at > ?`,
      ).run(readAt, context.tenantId, context.actorUserId ?? '', retentionCutoff, nowIso)
      return result.changes
    },
  }
}
