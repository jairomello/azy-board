import type { Pool } from 'pg'
import type { NotificationDigestPort } from '../../persistence/ports'
import type { DigestUserRecord } from '../../persistence/models'

type Row = Record<string, unknown>

export function createPostgresNotificationDigestPort(pool: Pool): NotificationDigestPort {
  async function q(sql: string, params: unknown[] = []): Promise<Row[]> {
    const result = await pool.query(sql, params)
    return result.rows as Row[]
  }
  async function q1(sql: string, params: unknown[] = []): Promise<Row | null> {
    const rows = await q(sql, params)
    return rows[0] ?? null
  }

  return {
    async listDigestUsers(tenantId): Promise<DigestUserRecord[]> {
      const rows = await q(
        `SELECT u.id, u.email, u.language, COALESCE(u.timezone, s.timezone) AS timezone
         FROM users u
         JOIN user_notification_preferences p ON p.tenant_id = u.tenant_id AND p.user_id = u.id
         JOIN tenant_notification_settings s ON s.tenant_id = u.tenant_id
         WHERE u.tenant_id = $1 AND p.enabled = true AND p.email_enabled = true
           AND p.email_timing IN ('DIGEST','BOTH')
         GROUP BY u.id, u.email, u.language, COALESCE(u.timezone, s.timezone)`,
        [tenantId],
      )
      return rows.map(row => ({ userId: row.id as string, email: row.email as string, language: row.language as string, timezone: row.timezone as string }))
    },

    async listDigestNotifications(tenantId, userId, sinceIso, nowIso) {
      const rows = await q(
        `SELECT n.id, n.title, n.body, n.project_id, n.item_id, n.link_url, n.created_at, pj.is_archived
         FROM notifications n
         JOIN user_notification_preferences p ON p.tenant_id = n.tenant_id AND p.user_id = n.user_id AND p.event_key = n.event_key
         LEFT JOIN projects pj ON pj.tenant_id = n.tenant_id AND pj.id = n.project_id
         WHERE n.tenant_id = $1 AND n.user_id = $2 AND n.created_at > $3 AND n.created_at <= $4 AND n.expires_at > $5
           AND p.enabled = true AND p.email_enabled = true AND p.email_timing IN ('DIGEST','BOTH')
           AND (n.project_id IS NULL
             OR EXISTS (SELECT 1 FROM memberships m WHERE m.tenant_id = n.tenant_id AND m.project_id = n.project_id AND m.user_id = n.user_id)
             OR EXISTS (SELECT 1 FROM projects pr WHERE pr.tenant_id = n.tenant_id AND pr.id = n.project_id AND pr.manager_user_id = n.user_id))
         ORDER BY n.created_at ASC, n.id ASC
         LIMIT 200`,
        [tenantId, userId, sinceIso, nowIso, nowIso],
      )
      return rows.map(row => ({
        id: row.id as string, title: row.title as string, body: row.body as string,
        projectId: (row.project_id as string | null) ?? null, itemId: (row.item_id as string | null) ?? null,
        linkUrl: (row.link_url as string | null) ?? null, createdAt: row.created_at as string,
        projectArchived: row.is_archived === null || row.is_archived === undefined ? null : Boolean(row.is_archived),
      }))
    },

    async lastDigestAt(tenantId, userId): Promise<string | null> {
      const row = await q1(
        `SELECT MAX(sent_at) AS sent_at FROM notification_digest_runs WHERE tenant_id = $1 AND user_id = $2 AND status = 'SENT'`,
        [tenantId, userId],
      )
      return (row?.sent_at as string | null) ?? null
    },

    async claimRun(tenantId, userId, localDate, nowIso): Promise<string | null> {
      const row = await q1(
        `INSERT INTO notification_digest_runs (id, tenant_id, user_id, local_date, status, attempts, item_count, next_attempt_at, created_at, updated_at)
         VALUES ($1,$2,$3,$4,'PENDING',0,0,$5,$5,$5)
         ON CONFLICT (tenant_id, user_id, local_date) DO NOTHING RETURNING id`,
        [crypto.randomUUID(), tenantId, userId, localDate, nowIso],
      )
      return (row?.id as string | undefined) ?? null
    },

    async markRunSent(tenantId, runId, itemCount, sentAt): Promise<void> {
      await q(`UPDATE notification_digest_runs SET status = 'SENT', item_count = $1, sent_at = $2, last_error = NULL, updated_at = $3 WHERE tenant_id = $4 AND id = $5`,
        [itemCount, sentAt, sentAt, tenantId, runId])
    },

    async markRunEmpty(tenantId, runId, sentAt): Promise<void> {
      await q(`UPDATE notification_digest_runs SET status = 'EMPTY', item_count = 0, sent_at = $1, last_error = NULL, updated_at = $2 WHERE tenant_id = $3 AND id = $4`,
        [sentAt, sentAt, tenantId, runId])
    },

    async markRunFailed(tenantId, runId, error, updatedAt): Promise<void> {
      await q(`UPDATE notification_digest_runs SET status = 'FAILED', attempts = attempts + 1, last_error = $1, updated_at = $2 WHERE tenant_id = $3 AND id = $4`,
        [error, updatedAt, tenantId, runId])
    },
  }
}
