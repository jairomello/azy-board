import type { Database } from 'bun:sqlite'
import type { NotificationActorKind, NotificationEventInput, NotificationEventRecord, NotificationEventStatus } from '../../persistence/models'
import { generateId } from '../../utils/id'

interface RawNotificationEventRow {
  id: string
  tenant_id: string
  project_id: string | null
  event_key: string
  actor_id: string | null
  actor_kind: string
  item_id: string | null
  item_title_snapshot: string | null
  payload_json: string
  occurred_at: string
  idempotency_key: string
  status: string
  attempts: number
  last_error: string | null
  expanded_at: string | null
  created_at: string
}

function mapRow(row: RawNotificationEventRow): NotificationEventRecord {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    projectId: row.project_id,
    eventKey: row.event_key,
    actorId: row.actor_id,
    actorKind: row.actor_kind as NotificationActorKind,
    itemId: row.item_id,
    itemTitleSnapshot: row.item_title_snapshot,
    payloadJson: row.payload_json,
    occurredAt: row.occurred_at,
    idempotencyKey: row.idempotency_key,
    status: row.status as NotificationEventStatus,
    attempts: row.attempts,
    lastError: row.last_error,
    expandedAt: row.expanded_at,
    createdAt: row.created_at,
  }
}

/** Chamável dentro de uma transação síncrona do Bun SQLite. */
export function appendNotificationEventSync(
  database: Database,
  tenantId: string,
  input: NotificationEventInput,
): NotificationEventRecord {
  const id = generateId()
  const inserted = database.query<RawNotificationEventRow, [string, string, string | null, string, string | null, string, string | null, string | null, string, string, string]>(
    `INSERT INTO notification_events
      (id, tenant_id, project_id, event_key, actor_id, actor_kind, item_id, item_title_snapshot,
       payload_json, occurred_at, idempotency_key)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(tenant_id, idempotency_key) DO NOTHING
     RETURNING *`,
  ).get(
    id, tenantId, input.projectId, input.eventKey, input.actorId, input.actorKind, input.itemId,
    input.itemTitleSnapshot, JSON.stringify(input.payload), input.occurredAt, input.idempotencyKey,
  )
  if (inserted) return mapRow(inserted)
  const existing = database.query<RawNotificationEventRow, [string, string]>(
    `SELECT * FROM notification_events WHERE tenant_id = ? AND idempotency_key = ?`,
  ).get(tenantId, input.idempotencyKey)
  if (!existing) throw new Error('Falha ao persistir evento de notificação no SQLite.')
  return mapRow(existing)
}

export function listPendingNotificationEventsSync(database: Database, limit: number): NotificationEventRecord[] {
  return database.query<RawNotificationEventRow, [number]>(
    `SELECT * FROM notification_events WHERE status = 'PENDING' ORDER BY occurred_at ASC, id ASC LIMIT ?`,
  ).all(limit).map(mapRow)
}

export function markNotificationEventExpandedSync(database: Database, tenantId: string, eventId: string, expandedAt: string): void {
  database.query(
    `UPDATE notification_events SET status = 'EXPANDED', expanded_at = ?, last_error = NULL WHERE tenant_id = ? AND id = ?`,
  ).run(expandedAt, tenantId, eventId)
}

export function markNotificationEventFailedSync(database: Database, tenantId: string, eventId: string, error: string): void {
  database.query(
    `UPDATE notification_events SET status = 'FAILED', attempts = attempts + 1, last_error = ? WHERE tenant_id = ? AND id = ?`,
  ).run(error, tenantId, eventId)
}
