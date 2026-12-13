import type { Database } from 'bun:sqlite'
import type { NotificationDeliveryPort } from '../../persistence/ports'
import type { NotificationDeliveryRecord, NotificationDeliveryStats, NotificationDeliveryWithContent } from '../../persistence/models'

interface RawDeliveryRow {
  id: string
  tenant_id: string
  notification_id: string
  user_id: string
  channel: string
  status: string
  attempts: number
  next_attempt_at: string
  lease_owner: string | null
  lease_expires_at: string | null
  last_error_code: string | null
  last_error_at: string | null
  sent_at: string | null
  created_at: string
  updated_at: string
  title?: string
  body?: string
  link_url?: string | null
  email?: string | null
  language?: string | null
  project_id?: string | null
}

function mapDelivery(row: RawDeliveryRow): NotificationDeliveryRecord {
  return {
    id: row.id, tenantId: row.tenant_id, notificationId: row.notification_id, userId: row.user_id,
    channel: 'EMAIL', status: row.status as NotificationDeliveryRecord['status'], attempts: row.attempts,
    nextAttemptAt: row.next_attempt_at, leaseOwner: row.lease_owner, leaseExpiresAt: row.lease_expires_at,
    lastErrorCode: row.last_error_code, lastErrorAt: row.last_error_at, sentAt: row.sent_at,
    createdAt: row.created_at, updatedAt: row.updated_at,
  }
}

function mapContent(row: RawDeliveryRow): NotificationDeliveryWithContent {
  return {
    ...mapDelivery(row), title: row.title ?? '', body: row.body ?? '', linkUrl: row.link_url ?? null,
    email: row.email ?? null, language: (row.language as string) ?? 'pt-BR', projectId: row.project_id ?? null,
  }
}

const CONTENT_SELECT = `d.*, n.title, n.body, n.link_url, n.project_id, u.email, u.language`

export function createSqliteNotificationDeliveryPort(sqlite: Database): NotificationDeliveryPort {
  return {
    async listDue(nowIso, limit): Promise<NotificationDeliveryWithContent[]> {
      return sqlite.query<RawDeliveryRow, [string, string, number]>(
        `SELECT ${CONTENT_SELECT}
         FROM notification_deliveries d
         JOIN notifications n ON n.id = d.notification_id AND n.tenant_id = d.tenant_id
         LEFT JOIN users u ON u.id = d.user_id AND u.tenant_id = d.tenant_id
         WHERE d.channel = 'EMAIL'
           AND (d.status = 'PENDING' OR (d.status = 'SENDING' AND d.lease_expires_at IS NOT NULL AND d.lease_expires_at <= ?))
           AND d.next_attempt_at <= ?
         ORDER BY d.next_attempt_at ASC, d.created_at ASC, d.id ASC
         LIMIT ?`,
      ).all(nowIso, nowIso, limit).map(mapContent)
    },

    async claim(tenantId, deliveryId, workerId, leaseExpiresAt, nowIso): Promise<boolean> {
      const result = sqlite.query(
        `UPDATE notification_deliveries
         SET status = 'SENDING', lease_owner = ?, lease_expires_at = ?, updated_at = ?
         WHERE tenant_id = ? AND id = ? AND channel = 'EMAIL'
           AND (status = 'PENDING' OR (status = 'SENDING' AND lease_expires_at IS NOT NULL AND lease_expires_at <= ?))`,
      ).run(workerId, leaseExpiresAt, nowIso, tenantId, deliveryId, nowIso)
      return result.changes > 0
    },

    async markSent(tenantId, deliveryId, workerId, sentAt): Promise<boolean> {
      const result = sqlite.query(
        `UPDATE notification_deliveries SET status = 'SENT', sent_at = ?, lease_owner = NULL, lease_expires_at = NULL,
           last_error_code = NULL, last_error_at = NULL, updated_at = ?
         WHERE tenant_id = ? AND id = ? AND lease_owner = ?`,
      ).run(sentAt, sentAt, tenantId, deliveryId, workerId)
      return result.changes > 0
    },

    async markRetry(tenantId, deliveryId, workerId, attempts, errorCode, nextAttemptAt, updatedAt): Promise<boolean> {
      const result = sqlite.query(
        `UPDATE notification_deliveries SET status = 'PENDING', attempts = ?, last_error_code = ?, last_error_at = ?,
           next_attempt_at = ?, lease_owner = NULL, lease_expires_at = NULL, updated_at = ?
         WHERE tenant_id = ? AND id = ? AND lease_owner = ?`,
      ).run(attempts, errorCode, updatedAt, nextAttemptAt, updatedAt, tenantId, deliveryId, workerId)
      return result.changes > 0
    },

    async markDeadLetter(tenantId, deliveryId, workerId, attempts, errorCode, updatedAt): Promise<boolean> {
      const result = sqlite.query(
        `UPDATE notification_deliveries SET status = 'DEAD_LETTER', attempts = ?, last_error_code = ?, last_error_at = ?,
           lease_owner = NULL, lease_expires_at = NULL, updated_at = ?
         WHERE tenant_id = ? AND id = ? AND lease_owner = ?`,
      ).run(attempts, errorCode, updatedAt, updatedAt, tenantId, deliveryId, workerId)
      return result.changes > 0
    },

    async markSuppressed(tenantId, deliveryId, workerId, errorCode, updatedAt): Promise<boolean> {
      const result = sqlite.query(
        `UPDATE notification_deliveries SET status = 'SUPPRESSED', last_error_code = ?, last_error_at = ?,
           lease_owner = NULL, lease_expires_at = NULL, updated_at = ?
         WHERE tenant_id = ? AND id = ? AND lease_owner = ?`,
      ).run(errorCode, updatedAt, updatedAt, tenantId, deliveryId, workerId)
      return result.changes > 0
    },

    async suppressPendingForProject(tenantId, projectId, errorCode, updatedAt): Promise<number> {
      return sqlite.query(
        `UPDATE notification_deliveries SET status = 'SUPPRESSED', last_error_code = ?, last_error_at = ?,
           lease_owner = NULL, lease_expires_at = NULL, updated_at = ?
         WHERE tenant_id = ? AND status = 'PENDING'
           AND notification_id IN (SELECT id FROM notifications WHERE tenant_id = ? AND project_id = ?)`,
      ).run(errorCode, updatedAt, updatedAt, tenantId, tenantId, projectId).changes
    },

    async markPaused(tenantId, deliveryId, workerId, errorCode, updatedAt): Promise<boolean> {
      const result = sqlite.query(
        `UPDATE notification_deliveries SET status = 'PAUSED', last_error_code = ?, last_error_at = ?,
           lease_owner = NULL, lease_expires_at = NULL, updated_at = ?
         WHERE tenant_id = ? AND id = ? AND lease_owner = ?`,
      ).run(errorCode, updatedAt, updatedAt, tenantId, deliveryId, workerId)
      return result.changes > 0
    },

    async listDeadLetters(tenantId, limit): Promise<NotificationDeliveryWithContent[]> {
      return sqlite.query<RawDeliveryRow, [string, number]>(
        `SELECT ${CONTENT_SELECT}
         FROM notification_deliveries d
         JOIN notifications n ON n.id = d.notification_id AND n.tenant_id = d.tenant_id
         LEFT JOIN users u ON u.id = d.user_id AND u.tenant_id = d.tenant_id
         WHERE d.tenant_id = ? AND d.status = 'DEAD_LETTER'
         ORDER BY d.updated_at DESC, d.id DESC LIMIT ?`,
      ).all(tenantId, limit).map(mapContent)
    },

    async requeueDeadLetter(tenantId, deliveryId, nextAttemptAt): Promise<boolean> {
      const result = sqlite.query(
        `UPDATE notification_deliveries SET status = 'PENDING', attempts = 0, next_attempt_at = ?,
           last_error_code = NULL, last_error_at = NULL, lease_owner = NULL, lease_expires_at = NULL, updated_at = ?
         WHERE tenant_id = ? AND id = ? AND status = 'DEAD_LETTER'`,
      ).run(nextAttemptAt, new Date().toISOString(), tenantId, deliveryId)
      return result.changes > 0
    },

    async stats(tenantId, nowIso): Promise<NotificationDeliveryStats> {
      const row = sqlite.query<{ pending: number; sending: number; dead: number; oldest: string | null }, [string]>(
        `SELECT
           SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) AS pending,
           SUM(CASE WHEN status = 'SENDING' THEN 1 ELSE 0 END) AS sending,
           SUM(CASE WHEN status = 'DEAD_LETTER' THEN 1 ELSE 0 END) AS dead,
           MIN(CASE WHEN status = 'PENDING' THEN created_at ELSE NULL END) AS oldest
         FROM notification_deliveries WHERE tenant_id = ? AND channel = 'EMAIL'`,
      ).get(tenantId)
      const oldestAgeSeconds = row?.oldest ? Math.max(0, Math.floor((Date.parse(nowIso) - Date.parse(row.oldest)) / 1000)) : 0
      return { pending: Number(row?.pending ?? 0), sending: Number(row?.sending ?? 0), deadLetters: Number(row?.dead ?? 0), oldestAgeSeconds }
    },
  }
}
