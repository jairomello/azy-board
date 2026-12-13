import type { Pool } from 'pg'
import type { ItemWatchPort } from '../../persistence/ports'
import type { PersistenceContext } from '../../persistence/models'

export function createPostgresItemWatchPort(pool: Pool): ItemWatchPort {
  return {
    async isWatching(tenantId, itemId, userId): Promise<boolean> {
      const result = await pool.query(
        'SELECT 1 FROM item_watchers WHERE tenant_id = $1 AND item_id = $2 AND user_id = $3 LIMIT 1',
        [tenantId, itemId, userId],
      )
      return (result.rowCount ?? 0) > 0
    },
    async watch(context: PersistenceContext, projectId, itemId, userId): Promise<void> {
      await pool.query(
        `INSERT INTO item_watchers (id, tenant_id, project_id, item_id, user_id, created_at)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (tenant_id, item_id, user_id) DO NOTHING`,
        [crypto.randomUUID(), context.tenantId, projectId, itemId, userId, new Date().toISOString()],
      )
    },
    async unwatch(context: PersistenceContext, _projectId, itemId, userId): Promise<void> {
      await pool.query('DELETE FROM item_watchers WHERE tenant_id = $1 AND item_id = $2 AND user_id = $3',
        [context.tenantId, itemId, userId])
    },
  }
}
