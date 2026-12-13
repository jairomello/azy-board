import type { Pool } from 'pg'
import type { NotificationProjectFilterPort } from '../../persistence/ports'

type Row = Record<string, unknown>

export function createPostgresNotificationProjectFilterPort(pool: Pool): NotificationProjectFilterPort {
  async function q(sql: string, params: unknown[] = []): Promise<Row[]> {
    const result = await pool.query(sql, params)
    return result.rows as Row[]
  }
  const eligibleWhere = `p.tenant_id = $1 AND p.is_archived = false
    AND (p.manager_user_id = $2 OR EXISTS (
      SELECT 1 FROM memberships m WHERE m.tenant_id = p.tenant_id AND m.project_id = p.id AND m.user_id = $3
    ))`

  return {
    async listEligibleProjects(tenantId, userId, page) {
      const rows = await q(
        `SELECT p.id AS "projectId", p.name,
                CASE WHEN e.user_id IS NULL THEN true ELSE false END AS enabled
         FROM projects p
         LEFT JOIN user_notification_project_exclusions e
           ON e.tenant_id = p.tenant_id AND e.project_id = p.id AND e.user_id = $4
         WHERE ${eligibleWhere}
         ORDER BY lower(p.name), p.id
         LIMIT $5 OFFSET $6`,
        [tenantId, userId, userId, userId, page.limit, page.offset],
      )
      const totals = await q(`SELECT COUNT(*)::int AS total FROM projects p WHERE ${eligibleWhere}`, [tenantId, userId, userId])
      return {
        items: rows.map(row => ({ projectId: row.projectId as string, name: row.name as string, enabled: Boolean(row.enabled) })),
        total: Number(totals[0]?.total ?? 0),
      }
    },

    async isEligibleProject(tenantId, userId, projectId) {
      const rows = await q(
        `SELECT p.id FROM projects p WHERE p.id = $4 AND ${eligibleWhere} LIMIT 1`,
        [tenantId, userId, userId, projectId],
      )
      return rows.length > 0
    },

    async setExcluded(context, projectId, excluded) {
      if (!context.actorUserId) throw new Error('PROJECT_FILTER_USER_REQUIRED')
      if (excluded) {
        await q(
          `INSERT INTO user_notification_project_exclusions (tenant_id, user_id, project_id)
           VALUES ($1, $2, $3) ON CONFLICT (tenant_id, user_id, project_id) DO NOTHING`,
          [context.tenantId, context.actorUserId, projectId],
        )
        return
      }
      await q(
        'DELETE FROM user_notification_project_exclusions WHERE tenant_id = $1 AND user_id = $2 AND project_id = $3',
        [context.tenantId, context.actorUserId, projectId],
      )
    },

    async listExclusions(tenantId) {
      const rows = await q(
        'SELECT user_id AS "userId", project_id AS "projectId" FROM user_notification_project_exclusions WHERE tenant_id = $1',
        [tenantId],
      )
      return rows.map(row => ({ userId: row.userId as string, projectId: row.projectId as string }))
    },
  }
}
