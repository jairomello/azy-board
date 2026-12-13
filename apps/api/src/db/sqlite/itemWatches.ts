import type { Database } from 'bun:sqlite'
import type { ItemWatchPort } from '../../persistence/ports'
import type { PersistenceContext } from '../../persistence/models'

export function createSqliteItemWatchPort(sqlite: Database): ItemWatchPort {
  return {
    async isWatching(tenantId, itemId, userId): Promise<boolean> {
      return Boolean(sqlite.query<{ one: number }, [string, string, string]>(
        'SELECT 1 AS one FROM item_watchers WHERE tenant_id = ? AND item_id = ? AND user_id = ? LIMIT 1',
      ).get(tenantId, itemId, userId))
    },
    async watch(context: PersistenceContext, projectId, itemId, userId): Promise<void> {
      sqlite.query(
        `INSERT INTO item_watchers (id, tenant_id, project_id, item_id, user_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(tenant_id, item_id, user_id) DO NOTHING`,
      ).run(crypto.randomUUID(), context.tenantId, projectId, itemId, userId, new Date().toISOString())
    },
    async unwatch(context: PersistenceContext, _projectId, itemId, userId): Promise<void> {
      sqlite.query('DELETE FROM item_watchers WHERE tenant_id = ? AND item_id = ? AND user_id = ?')
        .run(context.tenantId, itemId, userId)
    },
  }
}
