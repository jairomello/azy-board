import type { Pool } from 'pg'
import type { NotificationIncidentPort } from '../../persistence/ports'
import type { NotificationIncidentKind, NotificationIncidentRecord, NotificationIncidentRecipient, NotificationIncidentStatus } from '../../persistence/models'

type Row = Record<string, unknown>

function mapRow(row: Row): NotificationIncidentRecord {
  return {
    id: row.id as string, tenantId: row.tenant_id as string, kind: row.kind as NotificationIncidentKind,
    status: row.status as NotificationIncidentStatus, consecutiveFailures: Number(row.consecutive_failures),
    causeCode: (row.cause_code as string | null) ?? null, openedAt: row.opened_at as string,
    resolvedAt: (row.resolved_at as string | null) ?? null, lastAlertAt: (row.last_alert_at as string | null) ?? null,
    alertCount: Number(row.alert_count), createdAt: row.created_at as string, updatedAt: row.updated_at as string,
  }
}

export function createPostgresNotificationIncidentPort(pool: Pool): NotificationIncidentPort {
  async function q(sql: string, params: unknown[] = []): Promise<Row[]> {
    const result = await pool.query(sql, params)
    return result.rows as Row[]
  }

  return {
    async findOpen(tenantId, kind) {
      const rows = await q(
        `SELECT * FROM notification_incidents WHERE tenant_id = $1 AND kind = $2 AND status = 'OPEN' LIMIT 1`,
        [tenantId, kind],
      )
      return rows[0] ? mapRow(rows[0]) : null
    },

    async create(tenantId, kind, causeCode, nowIso) {
      const rows = await q(
        `INSERT INTO notification_incidents
          (id, tenant_id, kind, status, consecutive_failures, cause_code, opened_at, created_at, updated_at)
         VALUES ($1,$2,$3,'OPEN',1,$4,$5,$5,$5) RETURNING *`,
        [crypto.randomUUID(), tenantId, kind, causeCode, nowIso],
      )
      if (!rows[0]) throw new Error('Falha ao criar incidente de notificações.')
      return mapRow(rows[0])
    },

    async increment(tenantId, incidentId, causeCode, nowIso) {
      const rows = await q(
        `UPDATE notification_incidents SET consecutive_failures = consecutive_failures + 1,
           cause_code = coalesce($3, cause_code), updated_at = $4
         WHERE tenant_id = $1 AND id = $2 AND status = 'OPEN' RETURNING *`,
        [tenantId, incidentId, causeCode, nowIso],
      )
      return rows[0] ? mapRow(rows[0]) : null
    },

    async markAlert(tenantId, incidentId, alertAt, cooldownCutoffIso) {
      const rows = await q(
        `UPDATE notification_incidents SET last_alert_at = $3, alert_count = alert_count + 1, updated_at = $3
         WHERE tenant_id = $1 AND id = $2 AND (last_alert_at IS NULL OR last_alert_at <= $4) RETURNING id`,
        [tenantId, incidentId, alertAt, cooldownCutoffIso],
      )
      return rows.length > 0
    },

    async resolve(tenantId, incidentId, resolvedAt) {
      const rows = await q(
        `UPDATE notification_incidents SET status = 'RESOLVED', resolved_at = $3, updated_at = $3
         WHERE tenant_id = $1 AND id = $2 AND status = 'OPEN' RETURNING id`,
        [tenantId, incidentId, resolvedAt],
      )
      return rows.length > 0
    },

    async remove(tenantId, incidentId) {
      await q('DELETE FROM notification_incidents WHERE tenant_id = $1 AND id = $2', [tenantId, incidentId])
    },

    async list(tenantId, limit) {
      return (await q(
        'SELECT * FROM notification_incidents WHERE tenant_id = $1 ORDER BY opened_at DESC LIMIT $2',
        [tenantId, limit],
      )).map(mapRow)
    },

    async listAlertRecipients(tenantId) {
      const rows = await q(
        `SELECT id AS "userId", email, name, language FROM users
         WHERE tenant_id = $1 AND global_group IN ('ADMIN','ROOT') ORDER BY email`,
        [tenantId],
      )
      return rows as unknown as NotificationIncidentRecipient[]
    },
  }
}
