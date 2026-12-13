import { persistence } from '../../persistence/runtime'
import { logger } from '../logger'

/**
 * Suprime entregas de e-mail ainda pendentes de um projeto inelegível. É
 * idempotente e não interrompe `SENDING` nem altera `SENT`/histórico.
 */
export async function suppressPendingDeliveriesForProject(tenantId: string, projectId: string): Promise<number> {
  const nowIso = new Date().toISOString()
  const removed = await persistence.notificationDeliveries.suppressPendingForProject(tenantId, projectId, 'PROJECT_ARCHIVED', nowIso)
  if (removed > 0) logger.info('notificações: entregas pendentes suprimidas por projeto arquivado', { tenantId, projectId, removed })
  return removed
}
