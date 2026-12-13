import type { Pool } from 'pg'
import type { NotificationPreferencesPort } from '../../persistence/ports'
import type { NotificationPreferenceRow } from '../../persistence/models'

export function createPostgresNotificationPreferencesPort(pool: Pool): NotificationPreferencesPort {
  return {
    async getUserPreferences(tenantId, userId): Promise<NotificationPreferenceRow[]> {
      const result = await pool.query(
        `SELECT user_id, event_key, enabled, email_enabled, email_timing
         FROM user_notification_preferences WHERE tenant_id = $1 AND user_id = $2`,
        [tenantId, userId],
      )
      return result.rows.map(row => ({
        userId: row.user_id as string, eventKey: row.event_key as string,
        enabled: Boolean(row.enabled), emailEnabled: Boolean(row.email_enabled),
        emailTiming: row.email_timing as NotificationPreferenceRow['emailTiming'],
      }))
    },
    async saveUserPreference(tenantId, userId, eventKey, input): Promise<void> {
      await pool.query(
        `INSERT INTO user_notification_preferences
          (id, tenant_id, user_id, event_key, enabled, email_enabled, email_timing, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (tenant_id, user_id, event_key) DO UPDATE SET
           enabled = EXCLUDED.enabled, email_enabled = EXCLUDED.email_enabled,
           email_timing = EXCLUDED.email_timing, updated_at = EXCLUDED.updated_at`,
        [crypto.randomUUID(), tenantId, userId, eventKey, input.enabled, input.emailEnabled, input.emailTiming, new Date().toISOString()],
      )
    },
    async deleteUserPreferences(tenantId, userId): Promise<void> {
      await pool.query('DELETE FROM user_notification_preferences WHERE tenant_id = $1 AND user_id = $2', [tenantId, userId])
    },
    async getUserTimezone(tenantId, userId): Promise<string | null> {
      const result = await pool.query('SELECT timezone FROM users WHERE tenant_id = $1 AND id = $2', [tenantId, userId])
      return (result.rows[0]?.timezone as string | undefined) ?? null
    },
    async saveUserTimezone(tenantId, userId, timezone): Promise<void> {
      await pool.query('UPDATE users SET timezone = $1 WHERE tenant_id = $2 AND id = $3', [timezone, tenantId, userId])
    },
  }
}
