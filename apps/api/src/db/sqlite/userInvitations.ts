import type { Database } from 'bun:sqlite'
import type { UserInvitationPort } from '../../persistence/ports'
import type { PersistenceContext, UserInvitationRecord, UserInvitationStatus, UserInvitationWithUser } from '../../persistence/models'

interface RawRow {
  id: string
  tenant_id: string
  user_id: string
  email: string
  token_hash: string
  status: string
  expires_at: string
  sent_at: string | null
  accepted_at: string | null
  revoked_at: string | null
  email_attempts: number
  email_next_attempt_at: string | null
  email_lease_owner: string | null
  email_lease_expires_at: string | null
  last_error: string | null
  created_by: string | null
  created_at: string
  updated_at: string
  user_name?: string
  language?: string
}

function mapRow(row: RawRow): UserInvitationRecord {
  return {
    id: row.id, tenantId: row.tenant_id, userId: row.user_id, email: row.email, tokenHash: row.token_hash,
    status: row.status as UserInvitationStatus, expiresAt: row.expires_at, sentAt: row.sent_at,
    acceptedAt: row.accepted_at, revokedAt: row.revoked_at, emailAttempts: row.email_attempts,
    emailNextAttemptAt: row.email_next_attempt_at, emailLeaseOwner: row.email_lease_owner,
    emailLeaseExpiresAt: row.email_lease_expires_at, lastError: row.last_error, createdBy: row.created_by,
    createdAt: row.created_at, updatedAt: row.updated_at,
  }
}

function mapWithUser(row: RawRow): UserInvitationWithUser {
  return { ...mapRow(row), userName: row.user_name ?? '', language: row.language ?? 'pt-BR' }
}

export function createSqliteUserInvitationPort(sqlite: Database): UserInvitationPort {
  return {
    async create(context: PersistenceContext, input): Promise<UserInvitationRecord> {
      const result = sqlite.transaction(() => {
        sqlite.query(
          `UPDATE user_invitations SET status = 'REVOKED', revoked_at = ?, updated_at = ?
           WHERE tenant_id = ? AND user_id = ? AND status IN ('PENDING','SENT','FAILED')`,
        ).run(input.nowIso, input.nowIso, context.tenantId, input.userId)
        const id = crypto.randomUUID()
        sqlite.query(
          `INSERT INTO user_invitations
            (id, tenant_id, user_id, email, token_hash, status, expires_at, email_attempts,
             email_next_attempt_at, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'PENDING', ?, 0, ?, ?, ?, ?)`,
        ).run(id, context.tenantId, input.userId, input.email, input.tokenHash, input.expiresAt,
          input.nowIso, input.createdBy, input.nowIso, input.nowIso)
        return id
      })()
      const row = sqlite.query<RawRow, [string]>(`SELECT * FROM user_invitations WHERE id = ?`).get(result)
      if (!row) throw new Error('Falha ao criar convite.')
      return mapRow(row)
    },

    async findByTokenHash(tokenHash): Promise<UserInvitationWithUser | null> {
      const row = sqlite.query<RawRow, [string]>(
        `SELECT i.*, u.name AS user_name, u.language
         FROM user_invitations i JOIN users u ON u.id = i.user_id AND u.tenant_id = i.tenant_id
         WHERE i.token_hash = ? LIMIT 1`,
      ).get(tokenHash)
      return row ? mapWithUser(row) : null
    },

    async findPendingForUser(context, userId): Promise<UserInvitationRecord | null> {
      const row = sqlite.query<RawRow, [string, string]>(
        `SELECT * FROM user_invitations WHERE tenant_id = ? AND user_id = ? AND status IN ('PENDING','SENT','FAILED') ORDER BY created_at DESC LIMIT 1`,
      ).get(context.tenantId, userId)
      return row ? mapRow(row) : null
    },

    async latestForUsers(context, userIds): Promise<Map<string, UserInvitationRecord>> {
      const map = new Map<string, UserInvitationRecord>()
      if (!userIds.length) return map
      const placeholders = userIds.map(() => '?').join(',')
      const rows = sqlite.query<RawRow, never[]>(
        `SELECT * FROM user_invitations WHERE tenant_id = ? AND user_id IN (${placeholders}) ORDER BY created_at ASC`,
      ).all(...([context.tenantId, ...userIds] as never[]))
      for (const row of rows) map.set(row.user_id, mapRow(row))
      return map
    },

    async updateToken(context, invitationId, tokenHash, updatedAt): Promise<void> {
      sqlite.query('UPDATE user_invitations SET token_hash = ?, updated_at = ? WHERE tenant_id = ? AND id = ?')
        .run(tokenHash, updatedAt, context.tenantId, invitationId)
    },

    async markSent(context, invitationId, sentAt): Promise<void> {
      sqlite.query(
        `UPDATE user_invitations SET status = 'SENT', sent_at = ?, email_attempts = email_attempts + 1,
           last_error = NULL, email_lease_owner = NULL, email_lease_expires_at = NULL, updated_at = ?
         WHERE tenant_id = ? AND id = ?`,
      ).run(sentAt, sentAt, context.tenantId, invitationId)
    },

    async markFailed(context, invitationId, error, attempts, nextAttemptAt, updatedAt): Promise<void> {
      sqlite.query(
        `UPDATE user_invitations SET status = 'FAILED', email_attempts = ?, last_error = ?,
           email_next_attempt_at = ?, email_lease_owner = NULL, email_lease_expires_at = NULL, updated_at = ?
         WHERE tenant_id = ? AND id = ?`,
      ).run(attempts, error, nextAttemptAt, updatedAt, context.tenantId, invitationId)
    },

    async revoke(context, invitationId, revokedAt): Promise<boolean> {
      return sqlite.query(
        `UPDATE user_invitations SET status = 'REVOKED', revoked_at = ?, updated_at = ?
         WHERE tenant_id = ? AND id = ? AND status IN ('PENDING','SENT','FAILED')`,
      ).run(revokedAt, revokedAt, context.tenantId, invitationId).changes > 0
    },

    async accept(context, invitationId, acceptedAt, passwordHash): Promise<boolean> {
      return sqlite.transaction(() => {
        const row = sqlite.query<{ user_id: string }, [string, string, string]>(
          `SELECT user_id FROM user_invitations WHERE tenant_id = ? AND id = ? AND status IN ('PENDING','SENT','FAILED') AND expires_at > ?`,
        ).get(context.tenantId, invitationId, acceptedAt)
        if (!row) return false
        if (passwordHash) {
          sqlite.query('UPDATE users SET password_hash = ? WHERE tenant_id = ? AND id = ?').run(passwordHash, context.tenantId, row.user_id)
        }
        const changes = sqlite.query(
          `UPDATE user_invitations SET status = 'ACCEPTED', accepted_at = ?, updated_at = ? WHERE tenant_id = ? AND id = ?`,
        ).run(acceptedAt, acceptedAt, context.tenantId, invitationId).changes
        return changes > 0
      })()
    },

    async acceptByEmail(tenantId, email, acceptedAt): Promise<boolean> {
      return sqlite.query(
        `UPDATE user_invitations SET status = 'ACCEPTED', accepted_at = ?, updated_at = ?
         WHERE tenant_id = ? AND lower(email) = lower(?) AND status IN ('PENDING','SENT','FAILED')`,
      ).run(acceptedAt, acceptedAt, tenantId, email).changes > 0
    },

    async listDueForEmail(nowIso, limit): Promise<UserInvitationWithUser[]> {
      return sqlite.query<RawRow, [string, string, number]>(
        `SELECT i.*, u.name AS user_name, u.language
         FROM user_invitations i JOIN users u ON u.id = i.user_id AND u.tenant_id = i.tenant_id
         WHERE i.status IN ('PENDING','FAILED') AND (i.email_next_attempt_at IS NULL OR i.email_next_attempt_at <= ?)
           AND i.expires_at > ?
         ORDER BY i.created_at ASC LIMIT ?`,
      ).all(nowIso, nowIso, limit).map(mapWithUser)
    },
  }
}
