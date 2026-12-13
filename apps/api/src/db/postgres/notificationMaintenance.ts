import type { Pool } from 'pg'
import type { NotificationMaintenancePort } from '../../persistence/ports'

/** Expurgo em lotes para PostgreSQL; mesma semântica do adapter SQLite. */
export function createPostgresNotificationMaintenancePort(pool: Pool): NotificationMaintenancePort {
  async function purge(sql: string, params: unknown[]): Promise<number> {
    const result = await pool.query(sql, params)
    return result.rowCount ?? 0
  }

  return {
    async purgeNotifications(tenantId, cutoffIso, limit): Promise<number> {
      return purge(
        `DELETE FROM notifications WHERE id IN (
           SELECT id FROM notifications WHERE tenant_id = $1 AND created_at < $2 LIMIT $3
         )`,
        [tenantId, cutoffIso, limit],
      )
    },

    async purgeEvents(tenantId, cutoffIso, limit): Promise<number> {
      return purge(
        `DELETE FROM notification_events WHERE id IN (
           SELECT id FROM notification_events WHERE tenant_id = $1 AND created_at < $2 LIMIT $3
         )`,
        [tenantId, cutoffIso, limit],
      )
    },

    async purgeDeliveries(tenantId, cutoffIso, limit): Promise<number> {
      return purge(
        `DELETE FROM notification_deliveries WHERE id IN (
           SELECT id FROM notification_deliveries WHERE tenant_id = $1
             AND status IN ('SENT','FAILED','DEAD_LETTER','SUPPRESSED') AND updated_at < $2 LIMIT $3
         )`,
        [tenantId, cutoffIso, limit],
      )
    },
  }
}
