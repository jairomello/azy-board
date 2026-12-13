import type { Pool } from 'pg'
import type { UserInvitationPort } from '../../persistence/ports'
import type { PersistenceContext, UserInvitationRecord, UserInvitationStatus, UserInvitationWithUser } from '../../persistence/models'

type Row = Record<string, unknown>

function mapRow(row: Row): UserInvitationRecord {
  return {
    id: row.id as string, tenantId: row.tenant_id as string, userId: row.user_id as string,
    email: row.email as string, tokenHash: row.token_hash as string, status: row.status as UserInvitationStatus,
    expiresAt: row.expires_at as string, sentAt: (row.sent_at as string | null) ?? null,
    acceptedAt: (row.accepted_at as string | null) ?? null, revokedAt: (row.revoked_at as string | null) ?? null,
    emailAttempts: Number(row.email_attempts), emailNextAttemptAt: (row.email_next_attempt_at as string | null) ?? null,
    emailLeaseOwner: (row.email_lease_owner as string | null) ?? null,
    emailLeaseExpiresAt: (row.email_lease_expires_at as string | null) ?? null,
    lastError: (row.last_error as string | null) ?? null, createdBy: (row.created_by as string | null) ?? null,
    createdAt: row.created_at as string, updatedAt: row.updated_at as string,
  }
}

function mapWithUser(row: Row): UserInvitationWithUser {
  return { ...mapRow(row), userName: (row.user_name as string) ?? '', language: (row.language as string) ?? 'pt-BR' }
}

export function createPostgresUserInvitationPort(pool: Pool): UserInvitationPort {
  async function q(sql: string, params: unknown[] = []): Promise<Row[]> {
    const result = await pool.query(sql, params)
    return result.rows as Row[]
  }
  async function q1(sql: string, params: unknown[] = []): Promise<Row | null> {
    const rows = await q(sql, params)
    return rows[0] ?? null
  }

  return {
    async create(context, input): Promise<UserInvitationRecord> {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        await client.query(
          `UPDATE user_invitations SET status = 'REVOKED', revoked_at = $1, updated_at = $1
           WHERE tenant_id = $2 AND user_id = $3 AND status IN ('PENDING','SENT','FAILED')`,
          [input.nowIso, context.tenantId, input.userId],
        )
        const row = await client.query(
          `INSERT INTO user_invitations
            (id, tenant_id, user_id, email, token_hash, status, expires_at, email_attempts,
             email_next_attempt_at, created_by, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,'PENDING',$6,0,$7,$8,$9,$9) RETURNING *`,
          [crypto.randomUUID(), context.tenantId, input.userId, input.email, input.tokenHash,
            input.expiresAt, input.nowIso, input.createdBy, input.nowIso],
        )
        await client.query('COMMIT')
        return mapRow(row.rows[0] as Row)
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      } finally {
        client.release()
      }
    },

    async findByTokenHash(tokenHash): Promise<UserInvitationWithUser | null> {
      const row = await q1(
        `SELECT i.*, u.name AS user_name, u.language FROM user_invitations i
         JOIN users u ON u.id = i.user_id AND u.tenant_id = i.tenant_id
         WHERE i.token_hash = $1 LIMIT 1`,
        [tokenHash],
      )
      return row ? mapWithUser(row) : null
    },

    async findPendingForUser(context, userId): Promise<UserInvitationRecord | null> {
      const row = await q1(
        `SELECT * FROM user_invitations WHERE tenant_id = $1 AND user_id = $2 AND status IN ('PENDING','SENT','FAILED') ORDER BY created_at DESC LIMIT 1`,
        [context.tenantId, userId],
      )
      return row ? mapRow(row) : null
    },

    async latestForUsers(context, userIds): Promise<Map<string, UserInvitationRecord>> {
      const map = new Map<string, UserInvitationRecord>()
      if (!userIds.length) return map
      const rows = await q(
        `SELECT * FROM user_invitations WHERE tenant_id = $1 AND user_id = ANY($2::text[]) ORDER BY created_at ASC`,
        [context.tenantId, userIds],
      )
      for (const row of rows) map.set(row.user_id as string, mapRow(row))
      return map
    },

    async updateToken(context, invitationId, tokenHash, updatedAt): Promise<void> {
      await q('UPDATE user_invitations SET token_hash = $1, updated_at = $2 WHERE tenant_id = $3 AND id = $4',
        [tokenHash, updatedAt, context.tenantId, invitationId])
    },

    async markSent(context, invitationId, sentAt): Promise<void> {
      await q(
        `UPDATE user_invitations SET status = 'SENT', sent_at = $1, email_attempts = email_attempts + 1,
           last_error = NULL, email_lease_owner = NULL, email_lease_expires_at = NULL, updated_at = $2
         WHERE tenant_id = $3 AND id = $4`,
        [sentAt, sentAt, context.tenantId, invitationId],
      )
    },

    async markFailed(context, invitationId, error, attempts, nextAttemptAt, updatedAt): Promise<void> {
      await q(
        `UPDATE user_invitations SET status = 'FAILED', email_attempts = $1, last_error = $2,
           email_next_attempt_at = $3, email_lease_owner = NULL, email_lease_expires_at = NULL, updated_at = $4
         WHERE tenant_id = $5 AND id = $6`,
        [attempts, error, nextAttemptAt, updatedAt, context.tenantId, invitationId],
      )
    },

    async revoke(context, invitationId, revokedAt): Promise<boolean> {
      const row = await q1(
        `UPDATE user_invitations SET status = 'REVOKED', revoked_at = $1, updated_at = $2
         WHERE tenant_id = $3 AND id = $4 AND status IN ('PENDING','SENT','FAILED') RETURNING id`,
        [revokedAt, revokedAt, context.tenantId, invitationId],
      )
      return Boolean(row)
    },

    async accept(context, invitationId, acceptedAt, passwordHash): Promise<boolean> {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const row = await client.query(
          `SELECT user_id FROM user_invitations WHERE tenant_id = $1 AND id = $2 AND status IN ('PENDING','SENT','FAILED') AND expires_at > $3`,
          [context.tenantId, invitationId, acceptedAt],
        )
        if (!row.rows[0]) { await client.query('ROLLBACK'); return false }
        if (passwordHash) {
          await client.query('UPDATE users SET password_hash = $1 WHERE tenant_id = $2 AND id = $3',
            [passwordHash, context.tenantId, row.rows[0].user_id])
        }
        const updated = await client.query(
          `UPDATE user_invitations SET status = 'ACCEPTED', accepted_at = $1, updated_at = $2 WHERE tenant_id = $3 AND id = $4 RETURNING id`,
          [acceptedAt, acceptedAt, context.tenantId, invitationId],
        )
        await client.query('COMMIT')
        return Boolean(updated.rows[0])
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      } finally {
        client.release()
      }
    },

    async acceptByEmail(tenantId, email, acceptedAt): Promise<boolean> {
      const row = await q1(
        `UPDATE user_invitations SET status = 'ACCEPTED', accepted_at = $1, updated_at = $2
         WHERE tenant_id = $3 AND lower(email) = lower($4) AND status IN ('PENDING','SENT','FAILED') RETURNING id`,
        [acceptedAt, acceptedAt, tenantId, email],
      )
      return Boolean(row)
    },

    async listDueForEmail(nowIso, limit): Promise<UserInvitationWithUser[]> {
      const rows = await q(
        `SELECT i.*, u.name AS user_name, u.language FROM user_invitations i
         JOIN users u ON u.id = i.user_id AND u.tenant_id = i.tenant_id
         WHERE i.status IN ('PENDING','FAILED') AND (i.email_next_attempt_at IS NULL OR i.email_next_attempt_at <= $1)
           AND i.expires_at > $2 ORDER BY i.created_at ASC LIMIT $3`,
        [nowIso, nowIso, limit],
      )
      return rows.map(mapWithUser)
    },
  }
}
