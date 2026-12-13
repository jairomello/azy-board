import type { Pool } from 'pg'
import type { NotificationDeliveryPort } from '../../persistence/ports'
import type { NotificationDeliveryRecord, NotificationDeliveryStats, NotificationDeliveryWithContent } from '../../persistence/models'

type Row = Record<string, unknown>

function mapDelivery(row: Row): NotificationDeliveryRecord {
  return {
    id: row.id as string, tenantId: row.tenant_id as string, notificationId: row.notification_id as string,
    userId: row.user_id as string, channel: 'EMAIL', status: row.status as NotificationDeliveryRecord['status'],
    attempts: Number(row.attempts), nextAttemptAt: row.next_attempt_at as string,
    leaseOwner: (row.lease_owner as string | null) ?? null, leaseExpiresAt: (row.lease_expires_at as string | null) ?? null,
    lastErrorCode: (row.last_error_code as string | null) ?? null, lastErrorAt: (row.last_error_at as string | null) ?? null,
    sentAt: (row.sent_at as string | null) ?? null, createdAt: row.created_at as string, updatedAt: row.updated_at as string,
  }
}

function mapContent(row: Row): NotificationDeliveryWithContent {
  return {
    ...mapDelivery(row), title: (row.title as string) ?? '', body: (row.body as string) ?? '',
    linkUrl: (row.link_url as string | null) ?? null, email: (row.email as string | null) ?? null, language: (row.language as string) ?? 'pt-BR',
    projectId: (row.project_id as string | null) ?? null,
  }
}

const CONTENT_SELECT = `d.*, n.title, n.body, n.link_url, n.project_id, u.email, u.language`

export function createPostgresNotificationDeliveryPort(pool: Pool): NotificationDeliveryPort {
  async function q(sql: string, params: unknown[] = []): Promise<Row[]> {
    const result = await pool.query(sql, params)
    return result.rows as Row[]
  }
  async function q1(sql: string, params: unknown[] = []): Promise<Row | null> {
    const rows = await q(sql, params)
    return rows[0] ?? null
  }

  return {
    async listDue(nowIso, limit): Promise<NotificationDeliveryWithContent[]> {
      const rows = await q(
        `SELECT ${CONTENT_SELECT}
         FROM notification_deliveries d
         JOIN notifications n ON n.id = d.notification_id AND n.tenant_id = d.tenant_id
         LEFT JOIN users u ON u.id = d.user_id AND u.tenant_id = d.tenant_id
         WHERE d.channel = 'EMAIL'
           AND (d.status = 'PENDING' OR (d.status = 'SENDING' AND d.lease_expires_at IS NOT NULL AND d.lease_expires_at <= $1))
           AND d.next_attempt_at <= $2
         ORDER BY d.next_attempt_at ASC, d.created_at ASC, d.id ASC
         LIMIT $3`,
        [nowIso, nowIso, limit],
      )
      return rows.map(mapContent)
    },

    async claim(tenantId, deliveryId, workerId, leaseExpiresAt, nowIso): Promise<boolean> {
      const row = await q1(
        `UPDATE notification_deliveries
         SET status = 'SENDING', lease_owner = $1, lease_expires_at = $2, updated_at = $3
         WHERE tenant_id = $4 AND id = $5 AND channel = 'EMAIL'
           AND (status = 'PENDING' OR (status = 'SENDING' AND lease_expires_at IS NOT NULL AND lease_expires_at <= $6))
         RETURNING id`,
        [workerId, leaseExpiresAt, nowIso, tenantId, deliveryId, nowIso],
      )
      return Boolean(row)
    },

    async markSent(tenantId, deliveryId, workerId, sentAt): Promise<boolean> {
      return Boolean(await q1(
        `UPDATE notification_deliveries SET status = 'SENT', sent_at = $1, lease_owner = NULL, lease_expires_at = NULL,
           last_error_code = NULL, last_error_at = NULL, updated_at = $2
         WHERE tenant_id = $3 AND id = $4 AND lease_owner = $5 RETURNING id`,
        [sentAt, sentAt, tenantId, deliveryId, workerId],
      ))
    },

    async markRetry(tenantId, deliveryId, workerId, attempts, errorCode, nextAttemptAt, updatedAt): Promise<boolean> {
      return Boolean(await q1(
        `UPDATE notification_deliveries SET status = 'PENDING', attempts = $1, last_error_code = $2, last_error_at = $3,
           next_attempt_at = $4, lease_owner = NULL, lease_expires_at = NULL, updated_at = $5
         WHERE tenant_id = $6 AND id = $7 AND lease_owner = $8 RETURNING id`,
        [attempts, errorCode, updatedAt, nextAttemptAt, updatedAt, tenantId, deliveryId, workerId],
      ))
    },

    async markDeadLetter(tenantId, deliveryId, workerId, attempts, errorCode, updatedAt): Promise<boolean> {
      return Boolean(await q1(
        `UPDATE notification_deliveries SET status = 'DEAD_LETTER', attempts = $1, last_error_code = $2, last_error_at = $3,
           lease_owner = NULL, lease_expires_at = NULL, updated_at = $4
         WHERE tenant_id = $5 AND id = $6 AND lease_owner = $7 RETURNING id`,
        [attempts, errorCode, updatedAt, updatedAt, tenantId, deliveryId, workerId],
      ))
    },

    async markSuppressed(tenantId, deliveryId, workerId, errorCode, updatedAt): Promise<boolean> {
      return Boolean(await q1(
        `UPDATE notification_deliveries SET status = 'SUPPRESSED', last_error_code = $1, last_error_at = $2,
           lease_owner = NULL, lease_expires_at = NULL, updated_at = $3
         WHERE tenant_id = $4 AND id = $5 AND lease_owner = $6 RETURNING id`,
        [errorCode, updatedAt, updatedAt, tenantId, deliveryId, workerId],
      ))
    },

    async suppressPendingForProject(tenantId, projectId, errorCode, updatedAt): Promise<number> {
      const result = await pool.query(
        `UPDATE notification_deliveries SET status = 'SUPPRESSED', last_error_code = $3, last_error_at = $4,
           lease_owner = NULL, lease_expires_at = NULL, updated_at = $4
         WHERE tenant_id = $1 AND status = 'PENDING'
           AND notification_id IN (SELECT id FROM notifications WHERE tenant_id = $1 AND project_id = $2)`,
        [tenantId, projectId, errorCode, updatedAt],
      )
      return result.rowCount ?? 0
    },

    async markPaused(tenantId, deliveryId, workerId, errorCode, updatedAt): Promise<boolean> {
      return Boolean(await q1(
        `UPDATE notification_deliveries SET status = 'PAUSED', last_error_code = $1, last_error_at = $2,
           lease_owner = NULL, lease_expires_at = NULL, updated_at = $3
         WHERE tenant_id = $4 AND id = $5 AND lease_owner = $6 RETURNING id`,
        [errorCode, updatedAt, updatedAt, tenantId, deliveryId, workerId],
      ))
    },

    async listDeadLetters(tenantId, limit): Promise<NotificationDeliveryWithContent[]> {
      const rows = await q(
        `SELECT ${CONTENT_SELECT}
         FROM notification_deliveries d
         JOIN notifications n ON n.id = d.notification_id AND n.tenant_id = d.tenant_id
         LEFT JOIN users u ON u.id = d.user_id AND u.tenant_id = d.tenant_id
         WHERE d.tenant_id = $1 AND d.status = 'DEAD_LETTER'
         ORDER BY d.updated_at DESC, d.id DESC LIMIT $2`,
        [tenantId, limit],
      )
      return rows.map(mapContent)
    },

    async requeueDeadLetter(tenantId, deliveryId, nextAttemptAt): Promise<boolean> {
      return Boolean(await q1(
        `UPDATE notification_deliveries SET status = 'PENDING', attempts = 0, next_attempt_at = $1,
           last_error_code = NULL, last_error_at = NULL, lease_owner = NULL, lease_expires_at = NULL, updated_at = $2
         WHERE tenant_id = $3 AND id = $4 AND status = 'DEAD_LETTER' RETURNING id`,
        [nextAttemptAt, new Date().toISOString(), tenantId, deliveryId],
      ))
    },

    async stats(tenantId, nowIso): Promise<NotificationDeliveryStats> {
      const row = await q1(
        `SELECT
           COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending,
           COUNT(*) FILTER (WHERE status = 'SENDING')::int AS sending,
           COUNT(*) FILTER (WHERE status = 'DEAD_LETTER')::int AS dead,
           MIN(CASE WHEN status = 'PENDING' THEN created_at ELSE NULL END) AS oldest
         FROM notification_deliveries WHERE tenant_id = $1 AND channel = 'EMAIL'`,
        [tenantId],
      )
      const oldestAgeSeconds = row?.oldest ? Math.max(0, Math.floor((Date.parse(nowIso) - Date.parse(row.oldest as string)) / 1000)) : 0
      return { pending: Number(row?.pending ?? 0), sending: Number(row?.sending ?? 0), deadLetters: Number(row?.dead ?? 0), oldestAgeSeconds }
    },
  }
}
