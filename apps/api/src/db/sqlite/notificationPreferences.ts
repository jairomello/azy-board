import type { Database } from 'bun:sqlite'
import type { NotificationPreferencesPort } from '../../persistence/ports'
import type { NotificationPreferenceRow } from '../../persistence/models'

export function createSqliteNotificationPreferencesPort(sqlite: Database): NotificationPreferencesPort {
  return {
    async getUserPreferences(tenantId, userId): Promise<NotificationPreferenceRow[]> {
      return sqlite.query<NotificationPreferenceRow, [string, string]>(
        `SELECT user_id AS userId, event_key AS eventKey, enabled, email_enabled AS emailEnabled, email_timing AS emailTiming
         FROM user_notification_preferences WHERE tenant_id = ? AND user_id = ?`,
      ).all(tenantId, userId).map(row => ({ ...row, enabled: Boolean(row.enabled), emailEnabled: Boolean(row.emailEnabled) }))
    },
    async saveUserPreference(tenantId, userId, eventKey, input): Promise<void> {
      sqlite.query(
        `INSERT INTO user_notification_preferences
          (id, tenant_id, user_id, event_key, enabled, email_enabled, email_timing, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(tenant_id, user_id, event_key) DO UPDATE SET
           enabled = excluded.enabled, email_enabled = excluded.email_enabled,
           email_timing = excluded.email_timing, updated_at = excluded.updated_at`,
      ).run(crypto.randomUUID(), tenantId, userId, eventKey, input.enabled ? 1 : 0, input.emailEnabled ? 1 : 0, input.emailTiming, new Date().toISOString())
    },
    async deleteUserPreferences(tenantId, userId): Promise<void> {
      sqlite.query('DELETE FROM user_notification_preferences WHERE tenant_id = ? AND user_id = ?').run(tenantId, userId)
    },
    async getUserTimezone(tenantId, userId): Promise<string | null> {
      return sqlite.query<{ timezone: string | null }, [string, string]>(
        'SELECT timezone FROM users WHERE tenant_id = ? AND id = ?',
      ).get(tenantId, userId)?.timezone ?? null
    },
    async saveUserTimezone(tenantId, userId, timezone): Promise<void> {
      sqlite.query('UPDATE users SET timezone = ? WHERE tenant_id = ? AND id = ?').run(timezone, tenantId, userId)
    },
  }
}
