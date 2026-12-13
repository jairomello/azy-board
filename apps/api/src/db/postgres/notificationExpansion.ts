import type { Pool } from 'pg'
import type {
  CreatedNotificationRecord,
  NewNotificationDeliveryRecord,
  NewNotificationRecord,
  NotificationCatalogOverrideRow,
  NotificationItemSnapshot,
  NotificationPreferenceRow,
} from '../../persistence/models'
import type { NotificationExpansionPort } from '../../persistence/ports'

type Row = Record<string, unknown>

export function createPostgresNotificationExpansionPort(pool: Pool): NotificationExpansionPort {
  async function q(sql: string, params: unknown[] = []): Promise<Row[]> {
    const result = await pool.query(sql, params)
    return result.rows as Row[]
  }
  async function q1(sql: string, params: unknown[] = []): Promise<Row | null> {
    const rows = await q(sql, params)
    return rows[0] ?? null
  }

  return {
    async getItem(tenantId, projectId, itemId): Promise<NotificationItemSnapshot | null> {
      const row = await q1('SELECT id, project_id, title, assignee_id FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3', [tenantId, projectId, itemId])
      return row ? { id: row.id as string, projectId: row.project_id as string, title: row.title as string, assigneeId: (row.assignee_id as string | null) ?? null } : null
    },

    async getProjectNotificationState(tenantId, projectId): Promise<{ isArchived: boolean } | null> {
      const row = await q1(
        'SELECT is_archived AS "isArchived" FROM projects WHERE tenant_id = $1 AND id = $2',
        [tenantId, projectId],
      )
      return row ? { isArchived: Boolean(row.isArchived) } : null
    },

    async listItemWatchers(tenantId, itemId): Promise<string[]> {
      return (await q('SELECT user_id FROM item_watchers WHERE tenant_id = $1 AND item_id = $2 ORDER BY created_at, user_id', [tenantId, itemId]))
        .map(row => row.user_id as string)
    },

    async listProjectRecipients(tenantId, projectId): Promise<string[]> {
      return (await q(`SELECT user_id FROM memberships WHERE tenant_id = $1 AND project_id = $2
        UNION
        SELECT manager_user_id AS user_id FROM projects WHERE tenant_id = $1 AND id = $2 AND manager_user_id IS NOT NULL`,
      [tenantId, projectId])).map(row => row.user_id as string)
    },

    async findUserByEmailInProject(tenantId, projectId, email): Promise<string | null> {
      const row = await q1(`SELECT u.id FROM users u
        WHERE u.tenant_id = $1 AND lower(u.email) = $2
          AND (
            EXISTS (SELECT 1 FROM memberships m WHERE m.tenant_id = u.tenant_id AND m.project_id = $3 AND m.user_id = u.id)
            OR EXISTS (SELECT 1 FROM projects p WHERE p.tenant_id = u.tenant_id AND p.id = $3 AND p.manager_user_id = u.id)
          )
        LIMIT 1`, [tenantId, email.trim().toLowerCase(), projectId])
      return (row?.id as string | undefined) ?? null
    },

    async listUserPreferences(tenantId): Promise<NotificationPreferenceRow[]> {
      const rows = await q(`SELECT user_id, event_key, enabled, email_enabled, email_timing
        FROM user_notification_preferences WHERE tenant_id = $1`, [tenantId])
      return rows.map(row => ({
        userId: row.user_id as string,
        eventKey: row.event_key as string,
        enabled: Boolean(row.enabled),
        emailEnabled: Boolean(row.email_enabled),
        emailTiming: row.email_timing as NotificationPreferenceRow['emailTiming'],
      }))
    },

    async listCatalogOverrides(tenantId): Promise<NotificationCatalogOverrideRow[]> {
      const rows = await q(`SELECT event_key, enabled, mandatory, default_enabled, default_email_enabled, default_email_timing
        FROM notification_catalog_settings WHERE tenant_id = $1`, [tenantId])
      return rows.map(row => ({
        eventKey: row.event_key as string,
        enabled: Boolean(row.enabled),
        mandatory: Boolean(row.mandatory),
        defaultEnabled: Boolean(row.default_enabled),
        defaultEmailEnabled: Boolean(row.default_email_enabled),
        defaultEmailTiming: row.default_email_timing as NotificationCatalogOverrideRow['defaultEmailTiming'],
      }))
    },

    async saveCatalogOverrides(context, entries): Promise<void> {
      const nowIso = new Date().toISOString()
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        for (const entry of entries) {
          await client.query(
            `INSERT INTO notification_catalog_settings
              (tenant_id, event_key, enabled, mandatory, default_enabled, default_email_enabled, default_email_timing, updated_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
             ON CONFLICT (tenant_id, event_key) DO UPDATE SET
               enabled = EXCLUDED.enabled, mandatory = EXCLUDED.mandatory, updated_at = EXCLUDED.updated_at`,
            [context.tenantId, entry.eventKey, entry.enabled, entry.mandatory, entry.defaultEnabled,
              entry.defaultEmailEnabled, entry.defaultEmailTiming, nowIso],
          )
        }
        await client.query('COMMIT')
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      } finally {
        client.release()
      }
    },

    async listDueItems(tenantId, horizonDate): Promise<Array<{ id: string; projectId: string; title: string; dueDate: string; assigneeId: string | null }>> {
      const rows = await q(`SELECT i.id, i.project_id, i.title, i.due_date, i.assignee_id
        FROM items i
        JOIN projects p ON p.tenant_id = i.tenant_id AND p.id = i.project_id
        WHERE i.tenant_id = $1 AND i.due_date IS NOT NULL AND i.assignee_id IS NOT NULL
          AND p.is_archived = false
          AND i.status NOT IN ('DONE','CANCELLED','ARCHIVED') AND i.due_date <= $2
          AND NOT EXISTS (SELECT 1 FROM items child WHERE child.tenant_id = i.tenant_id AND child.project_id = i.project_id AND child.parent_id = i.id)
        ORDER BY i.due_date, i.id`, [tenantId, horizonDate])
      return rows.map(row => ({
        id: row.id as string, projectId: row.project_id as string, title: row.title as string,
        dueDate: row.due_date as string, assigneeId: (row.assignee_id as string | null) ?? null,
      }))
    },

    async getUserEmail(tenantId, userId): Promise<string | null> {
      const row = await q1('SELECT email FROM users WHERE tenant_id = $1 AND id = $2', [tenantId, userId])
      return (row?.email as string | undefined) ?? null
    },

    async createNotifications(inputs): Promise<CreatedNotificationRecord[]> {
      const created: CreatedNotificationRecord[] = []
      for (const input of inputs) {
        const inserted = await q1(`INSERT INTO notifications
          (id, tenant_id, user_id, event_id, event_key, project_id, item_id, title, body, payload_json,
           reason_code, link_url, dedupe_key, expires_at, created_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
          ON CONFLICT (tenant_id, user_id, dedupe_key) DO NOTHING
          RETURNING id, user_id, event_id`,
        [crypto.randomUUID(), input.tenantId, input.userId, input.eventId, input.eventKey, input.projectId,
          input.itemId, input.title, input.body, input.payloadJson, input.reasonCode, input.linkUrl,
          input.dedupeKey, input.expiresAt, input.createdAt])
        if (inserted) {
          created.push({ id: inserted.id as string, userId: inserted.user_id as string, eventId: inserted.event_id as string })
          continue
        }
        const existing = await q1('SELECT id, user_id, event_id FROM notifications WHERE tenant_id = $1 AND user_id = $2 AND dedupe_key = $3',
          [input.tenantId, input.userId, input.dedupeKey])
        if (existing) created.push({ id: existing.id as string, userId: existing.user_id as string, eventId: existing.event_id as string })
      }
      return created
    },

    async createDeliveries(inputs: NewNotificationDeliveryRecord[]): Promise<void> {
      for (const input of inputs) {
        await q(`INSERT INTO notification_deliveries
          (id, tenant_id, notification_id, user_id, channel, status, attempts, next_attempt_at, created_at, updated_at)
          VALUES ($1,$2,$3,$4,'EMAIL','PENDING',0,$5,$5,$5)
          ON CONFLICT (notification_id, channel) DO NOTHING`,
        [crypto.randomUUID(), input.tenantId, input.notificationId, input.userId, input.nextAttemptAt])
      }
    },
  }
}
