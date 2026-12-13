import type { Database } from 'bun:sqlite'
import type { NotificationDigestPort } from '../../persistence/ports'
import type { DigestUserRecord } from '../../persistence/models'

export function createSqliteNotificationDigestPort(sqlite: Database): NotificationDigestPort {
  return {
    async listDigestUsers(tenantId): Promise<DigestUserRecord[]> {
      return sqlite.query<DigestUserRecord, [string]>(
        `SELECT u.id AS userId, u.email, u.language, COALESCE(u.timezone, s.timezone) AS timezone
         FROM users u
         JOIN user_notification_preferences p ON p.tenant_id = u.tenant_id AND p.user_id = u.id
         JOIN tenant_notification_settings s ON s.tenant_id = u.tenant_id
         WHERE u.tenant_id = ? AND p.enabled = 1 AND p.email_enabled = 1
           AND p.email_timing IN ('DIGEST','BOTH')
         GROUP BY u.id`,
      ).all(tenantId)
    },

    async listDigestNotifications(tenantId, userId, sinceIso, nowIso) {
      return sqlite.query<{ id: string; title: string; body: string; projectId: string | null; itemId: string | null; linkUrl: string | null; createdAt: string; projectArchived: number | null }, [string, string, string, string, string]>(
        `SELECT n.id, n.title, n.body, n.project_id AS projectId, n.item_id AS itemId, n.link_url AS linkUrl, n.created_at AS createdAt,
                pj.is_archived AS projectArchived
         FROM notifications n
         JOIN user_notification_preferences p ON p.tenant_id = n.tenant_id AND p.user_id = n.user_id AND p.event_key = n.event_key
         LEFT JOIN projects pj ON pj.tenant_id = n.tenant_id AND pj.id = n.project_id
         WHERE n.tenant_id = ? AND n.user_id = ? AND n.created_at > ? AND n.created_at <= ? AND n.expires_at > ?
           AND p.enabled = 1 AND p.email_enabled = 1 AND p.email_timing IN ('DIGEST','BOTH')
           AND (n.project_id IS NULL
             OR EXISTS (SELECT 1 FROM memberships m WHERE m.tenant_id = n.tenant_id AND m.project_id = n.project_id AND m.user_id = n.user_id)
             OR EXISTS (SELECT 1 FROM projects pr WHERE pr.tenant_id = n.tenant_id AND pr.id = n.project_id AND pr.manager_user_id = n.user_id))
         ORDER BY n.created_at ASC, n.id ASC
         LIMIT 200`,
      ).all(tenantId, userId, sinceIso, nowIso, nowIso).map(row => ({ ...row, projectArchived: row.projectArchived === null ? null : Boolean(row.projectArchived) }))
    },

    async lastDigestAt(tenantId, userId): Promise<string | null> {
      const row = sqlite.query<{ sent_at: string | null }, [string, string]>(
        `SELECT MAX(sent_at) AS sent_at FROM notification_digest_runs WHERE tenant_id = ? AND user_id = ? AND status = 'SENT'`,
      ).get(tenantId, userId)
      return row?.sent_at ?? null
    },

    async claimRun(tenantId, userId, localDate, nowIso): Promise<string | null> {
      const id = crypto.randomUUID()
      const inserted = sqlite.query<{ id: string }, [string, string, string, string, string, string, string]>(
        `INSERT INTO notification_digest_runs (id, tenant_id, user_id, local_date, status, attempts, item_count, next_attempt_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'PENDING', 0, 0, ?, ?, ?)
         ON CONFLICT(tenant_id, user_id, local_date) DO NOTHING RETURNING id`,
      ).get(id, tenantId, userId, localDate, nowIso, nowIso, nowIso)
      return inserted?.id ?? null
    },

    async markRunSent(tenantId, runId, itemCount, sentAt): Promise<void> {
      sqlite.query(
        `UPDATE notification_digest_runs SET status = 'SENT', item_count = ?, sent_at = ?, last_error = NULL, updated_at = ?
         WHERE tenant_id = ? AND id = ?`,
      ).run(itemCount, sentAt, sentAt, tenantId, runId)
    },

    async markRunEmpty(tenantId, runId, sentAt): Promise<void> {
      sqlite.query(
        `UPDATE notification_digest_runs SET status = 'EMPTY', item_count = 0, sent_at = ?, last_error = NULL, updated_at = ?
         WHERE tenant_id = ? AND id = ?`,
      ).run(sentAt, sentAt, tenantId, runId)
    },

    async markRunFailed(tenantId, runId, error, updatedAt): Promise<void> {
      sqlite.query(
        `UPDATE notification_digest_runs SET status = 'FAILED', attempts = attempts + 1, last_error = ?, updated_at = ?
         WHERE tenant_id = ? AND id = ?`,
      ).run(error, updatedAt, tenantId, runId)
    },
  }
}
