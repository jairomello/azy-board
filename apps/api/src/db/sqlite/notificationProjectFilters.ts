import type { Database } from 'bun:sqlite'
import type { NotificationProjectFilterPort } from '../../persistence/ports'

interface EligibleRow { projectId: string; name: string; enabled: number }

const ELIGIBLE_WHERE = `p.tenant_id = ? AND p.is_archived = 0
  AND (p.manager_user_id = ? OR EXISTS (
    SELECT 1 FROM memberships m WHERE m.tenant_id = p.tenant_id AND m.project_id = p.id AND m.user_id = ?
  ))`

export function createSqliteNotificationProjectFilterPort(sqlite: Database): NotificationProjectFilterPort {
  return {
    async listEligibleProjects(tenantId, userId, page) {
      const rows = sqlite.query<EligibleRow, [string, string, string, string, number, number]>(
        `SELECT p.id AS projectId, p.name AS name,
                CASE WHEN e.user_id IS NULL THEN 1 ELSE 0 END AS enabled
         FROM projects p
         LEFT JOIN user_notification_project_exclusions e
           ON e.tenant_id = p.tenant_id AND e.project_id = p.id AND e.user_id = ?
         WHERE ${ELIGIBLE_WHERE}
         ORDER BY lower(p.name), p.id
         LIMIT ? OFFSET ?`,
      ).all(userId, tenantId, userId, userId, page.limit, page.offset)
      const total = sqlite.query<{ total: number }, [string, string, string]>(
        `SELECT COUNT(*) AS total FROM projects p WHERE ${ELIGIBLE_WHERE}`,
      ).get(tenantId, userId, userId)?.total ?? 0
      return { items: rows.map(row => ({ ...row, enabled: Boolean(row.enabled) })), total }
    },

    async isEligibleProject(tenantId, userId, projectId) {
      const row = sqlite.query<{ id: string }, [string, string, string, string]>(
        `SELECT p.id FROM projects p WHERE p.id = ? AND ${ELIGIBLE_WHERE} LIMIT 1`,
      ).get(projectId, tenantId, userId, userId)
      return Boolean(row)
    },

    async setExcluded(context, projectId, excluded) {
      if (!context.actorUserId) throw new Error('PROJECT_FILTER_USER_REQUIRED')
      if (excluded) {
        sqlite.query(
          `INSERT INTO user_notification_project_exclusions (tenant_id, user_id, project_id)
           VALUES (?, ?, ?) ON CONFLICT(tenant_id, user_id, project_id) DO NOTHING`,
        ).run(context.tenantId, context.actorUserId, projectId)
        return
      }
      sqlite.query(
        'DELETE FROM user_notification_project_exclusions WHERE tenant_id = ? AND user_id = ? AND project_id = ?',
      ).run(context.tenantId, context.actorUserId, projectId)
    },

    async listExclusions(tenantId) {
      return sqlite.query<{ userId: string; projectId: string }, [string]>(
        'SELECT user_id AS userId, project_id AS projectId FROM user_notification_project_exclusions WHERE tenant_id = ?',
      ).all(tenantId)
    },
  }
}
