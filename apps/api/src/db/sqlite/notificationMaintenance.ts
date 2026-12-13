import type { Database } from 'bun:sqlite'
import type { NotificationMaintenancePort } from '../../persistence/ports'

/**
 * Expurgo em lotes. `DELETE ... WHERE id IN (SELECT ... LIMIT ?)` limita o custo
 * por ciclo e é idempotente: repetir depois de um reinício não falha nem remove
 * o que já saiu.
 */
export function createSqliteNotificationMaintenancePort(sqlite: Database): NotificationMaintenancePort {
  return {
    async purgeNotifications(tenantId, cutoffIso, limit): Promise<number> {
      return sqlite.query(
        `DELETE FROM notifications WHERE tenant_id = ? AND created_at < ?
         AND id IN (SELECT id FROM notifications WHERE tenant_id = ? AND created_at < ? LIMIT ?)`,
      ).run(tenantId, cutoffIso, tenantId, cutoffIso, limit).changes
    },

    async purgeEvents(tenantId, cutoffIso, limit): Promise<number> {
      return sqlite.query(
        `DELETE FROM notification_events WHERE tenant_id = ? AND created_at < ?
         AND id IN (SELECT id FROM notification_events WHERE tenant_id = ? AND created_at < ? LIMIT ?)`,
      ).run(tenantId, cutoffIso, tenantId, cutoffIso, limit).changes
    },

    async purgeDeliveries(tenantId, cutoffIso, limit): Promise<number> {
      // Pendentes/em processamento nunca são expurgadas.
      return sqlite.query(
        `DELETE FROM notification_deliveries WHERE tenant_id = ? AND status IN ('SENT','FAILED','DEAD_LETTER','SUPPRESSED')
           AND updated_at < ?
         AND id IN (SELECT id FROM notification_deliveries WHERE tenant_id = ?
           AND status IN ('SENT','FAILED','DEAD_LETTER','SUPPRESSED') AND updated_at < ? LIMIT ?)`,
      ).run(tenantId, cutoffIso, tenantId, cutoffIso, limit).changes
    },
  }
}
