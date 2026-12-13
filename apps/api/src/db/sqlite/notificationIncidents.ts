import type { Database } from 'bun:sqlite'
import type { NotificationIncidentPort } from '../../persistence/ports'
import type { NotificationIncidentKind, NotificationIncidentRecord, NotificationIncidentRecipient, NotificationIncidentStatus } from '../../persistence/models'

interface Row {
  id: string
  tenant_id: string
  kind: string
  status: string
  consecutive_failures: number
  cause_code: string | null
  opened_at: string
  resolved_at: string | null
  last_alert_at: string | null
  alert_count: number
  created_at: string
  updated_at: string
}

function mapRow(row: Row): NotificationIncidentRecord {
  return {
    id: row.id, tenantId: row.tenant_id, kind: row.kind as NotificationIncidentKind,
    status: row.status as NotificationIncidentStatus, consecutiveFailures: row.consecutive_failures,
    causeCode: row.cause_code, openedAt: row.opened_at, resolvedAt: row.resolved_at,
    lastAlertAt: row.last_alert_at, alertCount: row.alert_count, createdAt: row.created_at, updatedAt: row.updated_at,
  }
}

export function createSqliteNotificationIncidentPort(sqlite: Database): NotificationIncidentPort {
  return {
    async findOpen(tenantId, kind) {
      const row = sqlite.query<Row, [string, string]>(
        `SELECT * FROM notification_incidents WHERE tenant_id = ? AND kind = ? AND status = 'OPEN' LIMIT 1`,
      ).get(tenantId, kind)
      return row ? mapRow(row) : null
    },

    async create(tenantId, kind, causeCode, nowIso) {
      const id = crypto.randomUUID()
      sqlite.query(
        `INSERT INTO notification_incidents
          (id, tenant_id, kind, status, consecutive_failures, cause_code, opened_at, created_at, updated_at)
         VALUES (?, ?, ?, 'OPEN', 1, ?, ?, ?, ?)`,
      ).run(id, tenantId, kind, causeCode, nowIso, nowIso, nowIso)
      const row = sqlite.query<Row, [string]>('SELECT * FROM notification_incidents WHERE id = ?').get(id)
      if (!row) throw new Error('Falha ao criar incidente de notificações.')
      return mapRow(row)
    },

    async increment(tenantId, incidentId, causeCode, nowIso) {
      sqlite.query(
        `UPDATE notification_incidents SET consecutive_failures = consecutive_failures + 1,
           cause_code = coalesce(?, cause_code), updated_at = ?
         WHERE tenant_id = ? AND id = ? AND status = 'OPEN'`,
      ).run(causeCode, nowIso, tenantId, incidentId)
      const row = sqlite.query<Row, [string, string]>(
        `SELECT * FROM notification_incidents WHERE tenant_id = ? AND id = ?`,
      ).get(tenantId, incidentId)
      return row ? mapRow(row) : null
    },

    async markAlert(tenantId, incidentId, alertAt, cooldownCutoffIso) {
      return sqlite.query(
        `UPDATE notification_incidents SET last_alert_at = ?, alert_count = alert_count + 1, updated_at = ?
         WHERE tenant_id = ? AND id = ? AND (last_alert_at IS NULL OR last_alert_at <= ?)`,
      ).run(alertAt, alertAt, tenantId, incidentId, cooldownCutoffIso).changes > 0
    },

    async resolve(tenantId, incidentId, resolvedAt) {
      return sqlite.query(
        `UPDATE notification_incidents SET status = 'RESOLVED', resolved_at = ?, updated_at = ?
         WHERE tenant_id = ? AND id = ? AND status = 'OPEN'`,
      ).run(resolvedAt, resolvedAt, tenantId, incidentId).changes > 0
    },

    async remove(tenantId, incidentId) {
      sqlite.query(`DELETE FROM notification_incidents WHERE tenant_id = ? AND id = ?`).run(tenantId, incidentId)
    },

    async list(tenantId, limit) {
      return sqlite.query<Row, [string, number]>(
        `SELECT * FROM notification_incidents WHERE tenant_id = ? ORDER BY opened_at DESC LIMIT ?`,
      ).all(tenantId, limit).map(mapRow)
    },

    async listAlertRecipients(tenantId) {
      return sqlite.query<NotificationIncidentRecipient, [string]>(
        `SELECT id AS userId, email, name, language FROM users
         WHERE tenant_id = ? AND global_group IN ('ADMIN','ROOT') ORDER BY email`,
      ).all(tenantId)
    },
  }
}
