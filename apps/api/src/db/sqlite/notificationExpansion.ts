import type { Database } from 'bun:sqlite'
import type {
  CreatedNotificationRecord,
  NewNotificationDeliveryRecord,
  NewNotificationRecord,
  NotificationCatalogOverrideRow,
  NotificationItemSnapshot,
  NotificationPreferenceRow,
} from '../../persistence/models'
import type { NotificationExpansionPort } from '../../persistence/ports'

interface RawNotificationRow { id: string; user_id: string; event_id: string }
interface RawItemRow { id: string; project_id: string; title: string; assignee_id: string | null }

export function createSqliteNotificationExpansionPort(sqlite: Database): NotificationExpansionPort {
  return {
    async getItem(tenantId, projectId, itemId): Promise<NotificationItemSnapshot | null> {
      const row = sqlite.query<RawItemRow, [string, string, string]>(
        'SELECT id, project_id, title, assignee_id FROM items WHERE tenant_id = ? AND project_id = ? AND id = ?',
      ).get(tenantId, projectId, itemId)
      return row ? { id: row.id, projectId: row.project_id, title: row.title, assigneeId: row.assignee_id } : null
    },

    async getProjectNotificationState(tenantId, projectId): Promise<{ isArchived: boolean } | null> {
      const row = sqlite.query<{ isArchived: number }, [string, string]>(
        'SELECT is_archived AS isArchived FROM projects WHERE tenant_id = ? AND id = ?',
      ).get(tenantId, projectId)
      return row ? { isArchived: Boolean(row.isArchived) } : null
    },

    async listItemWatchers(tenantId, itemId): Promise<string[]> {
      return sqlite.query<{ user_id: string }, [string, string]>(
        'SELECT user_id FROM item_watchers WHERE tenant_id = ? AND item_id = ? ORDER BY created_at, user_id',
      ).all(tenantId, itemId).map(row => row.user_id)
    },

    async listProjectRecipients(tenantId, projectId): Promise<string[]> {
      return sqlite.query<{ user_id: string }, [string, string, string, string]>(
        `SELECT user_id FROM memberships WHERE tenant_id = ? AND project_id = ?
         UNION
         SELECT manager_user_id AS user_id FROM projects WHERE tenant_id = ? AND id = ? AND manager_user_id IS NOT NULL`,
      ).all(tenantId, projectId, tenantId, projectId).map(row => row.user_id)
    },

    async findUserByEmailInProject(tenantId, projectId, email): Promise<string | null> {
      const row = sqlite.query<{ id: string }, [string, string, string, string]>(
        `SELECT u.id FROM users u
         WHERE u.tenant_id = ? AND lower(u.email) = ?
           AND (
             EXISTS (SELECT 1 FROM memberships m WHERE m.tenant_id = u.tenant_id AND m.project_id = ? AND m.user_id = u.id)
             OR EXISTS (SELECT 1 FROM projects p WHERE p.tenant_id = u.tenant_id AND p.id = ? AND p.manager_user_id = u.id)
           )
         LIMIT 1`,
      ).get(tenantId, email.trim().toLowerCase(), projectId, projectId)
      return row?.id ?? null
    },

    async listUserPreferences(tenantId): Promise<NotificationPreferenceRow[]> {
      return sqlite.query<NotificationPreferenceRow, [string]>(
        `SELECT user_id AS userId, event_key AS eventKey, enabled, email_enabled AS emailEnabled, email_timing AS emailTiming
         FROM user_notification_preferences WHERE tenant_id = ?`,
      ).all(tenantId).map(row => ({ ...row, enabled: Boolean(row.enabled), emailEnabled: Boolean(row.emailEnabled) }))
    },

    async listCatalogOverrides(tenantId): Promise<NotificationCatalogOverrideRow[]> {
      return sqlite.query<NotificationCatalogOverrideRow, [string]>(
        `SELECT event_key AS eventKey, enabled, mandatory, default_enabled AS defaultEnabled,
                default_email_enabled AS defaultEmailEnabled, default_email_timing AS defaultEmailTiming
         FROM notification_catalog_settings WHERE tenant_id = ?`,
      ).all(tenantId).map(row => ({
        ...row,
        enabled: Boolean(row.enabled), mandatory: Boolean(row.mandatory),
        defaultEnabled: Boolean(row.defaultEnabled), defaultEmailEnabled: Boolean(row.defaultEmailEnabled),
      }))
    },

    async saveCatalogOverrides(context, entries): Promise<void> {
      const nowIso = new Date().toISOString()
      const tx = sqlite.transaction(() => {
        for (const entry of entries) {
          sqlite.query(
            `INSERT INTO notification_catalog_settings
              (tenant_id, event_key, enabled, mandatory, default_enabled, default_email_enabled, default_email_timing, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(tenant_id, event_key) DO UPDATE SET
               enabled = excluded.enabled, mandatory = excluded.mandatory, updated_at = excluded.updated_at`,
          ).run(context.tenantId, entry.eventKey, entry.enabled ? 1 : 0, entry.mandatory ? 1 : 0,
            entry.defaultEnabled ? 1 : 0, entry.defaultEmailEnabled ? 1 : 0, entry.defaultEmailTiming, nowIso)
        }
      })
      tx()
    },

    async listDueItems(tenantId, horizonDate): Promise<Array<{ id: string; projectId: string; title: string; dueDate: string; assigneeId: string | null }>> {
      return sqlite.query<{ id: string; projectId: string; title: string; dueDate: string; assigneeId: string | null }, [string, string]>(
        `SELECT i.id, i.project_id AS projectId, i.title, i.due_date AS dueDate, i.assignee_id AS assigneeId
         FROM items i
         JOIN projects p ON p.tenant_id = i.tenant_id AND p.id = i.project_id
         WHERE i.tenant_id = ? AND i.due_date IS NOT NULL AND i.assignee_id IS NOT NULL
           AND p.is_archived = 0
           AND i.status NOT IN ('DONE','CANCELLED','ARCHIVED') AND i.due_date <= ?
           AND NOT EXISTS (SELECT 1 FROM items child WHERE child.tenant_id = i.tenant_id AND child.project_id = i.project_id AND child.parent_id = i.id)
         ORDER BY i.due_date, i.id`,
      ).all(tenantId, horizonDate)
    },

    async getUserEmail(tenantId, userId): Promise<string | null> {
      const row = sqlite.query<{ email: string }, [string, string]>(
        'SELECT email FROM users WHERE tenant_id = ? AND id = ?',
      ).get(tenantId, userId)
      return row?.email ?? null
    },

    async createNotifications(inputs): Promise<CreatedNotificationRecord[]> {
      const created: CreatedNotificationRecord[] = []
      for (const input of inputs) {
        const inserted = sqlite.query<RawNotificationRow, [string, string, string, string, string, string | null, string | null, string, string, string, string | null, string | null, string, string, string]>(
          `INSERT INTO notifications
            (id, tenant_id, user_id, event_id, event_key, project_id, item_id, title, body, payload_json,
             reason_code, link_url, dedupe_key, expires_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(tenant_id, user_id, dedupe_key) DO NOTHING
           RETURNING id, user_id, event_id`,
        ).get(
          crypto.randomUUID(), input.tenantId, input.userId, input.eventId, input.eventKey, input.projectId,
          input.itemId, input.title, input.body, input.payloadJson, input.reasonCode, input.linkUrl,
          input.dedupeKey, input.expiresAt, input.createdAt,
        )
        if (inserted) {
          created.push({ id: inserted.id, userId: inserted.user_id, eventId: inserted.event_id })
          continue
        }
        const existing = sqlite.query<RawNotificationRow, [string, string, string]>(
          'SELECT id, user_id, event_id FROM notifications WHERE tenant_id = ? AND user_id = ? AND dedupe_key = ?',
        ).get(input.tenantId, input.userId, input.dedupeKey)
        if (existing) created.push({ id: existing.id, userId: existing.user_id, eventId: existing.event_id })
      }
      return created
    },

    async createDeliveries(inputs: NewNotificationDeliveryRecord[]): Promise<void> {
      for (const input of inputs) {
        sqlite.query(
          `INSERT INTO notification_deliveries
            (id, tenant_id, notification_id, user_id, channel, status, attempts, next_attempt_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'EMAIL', 'PENDING', 0, ?, ?, ?)
           ON CONFLICT(notification_id, channel) DO NOTHING`,
        ).run(crypto.randomUUID(), input.tenantId, input.notificationId, input.userId, input.nextAttemptAt, input.nextAttemptAt, input.nextAttemptAt)
      }
    },
  }
}
