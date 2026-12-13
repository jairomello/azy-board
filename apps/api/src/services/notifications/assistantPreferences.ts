import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import type { PersistenceContext } from '../../persistence/models'
import { persistence } from '../../persistence/runtime'
import { getNotificationPreferences, updateNotificationPreferences, type NotificationPreferencesInput } from './preferences'
import { logger } from '../logger'

const tokenTtlMs = () => Number(process.env.NOTIFICATION_CONFIRMATION_TTL_MS ?? 10 * 60_000)
const SECRET = process.env.NOTIFICATION_CONFIRMATION_SECRET ?? process.env.ASSISTANT_ENCRYPTION_KEY ?? 'azyboard-notifications-confirmation'

export class NotificationPreferenceError extends Error {
  readonly code: string
  constructor(code: string, message = code) {
    super(message)
    this.name = 'NotificationPreferenceError'
    this.code = code
  }
}

interface ConfirmationPayload {
  sub: string
  tenantId: string
  hash: string
  exp: number
  jti: string
}

// Uso único por processo. A aplicação é idempotente; em ADVANCED, duas APIs não
// compartilham o `jti`, mas o pior caso é a reaplicação dos mesmos valores.
const usedTokens = new Map<string, number>()

function pruneUsed(now: number) {
  for (const [jti, exp] of usedTokens) if (exp <= now) usedTokens.delete(jti)
}

function sign(payload: string): string {
  return createHmac('sha256', SECRET).update(payload).digest('base64url')
}

function encode(payload: ConfirmationPayload): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `${body}.${sign(body)}`
}

function decode(token: string): ConfirmationPayload {
  const [body, signature] = token.split('.')
  if (!body || !signature) throw new NotificationPreferenceError('CONFIRMATION_INVALID')
  const expected = sign(body)
  const a = Buffer.from(signature)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new NotificationPreferenceError('CONFIRMATION_INVALID')
  let payload: ConfirmationPayload
  try { payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as ConfirmationPayload } catch { throw new NotificationPreferenceError('CONFIRMATION_INVALID') }
  if (!payload.sub || !payload.tenantId || !payload.hash || !payload.jti) throw new NotificationPreferenceError('CONFIRMATION_INVALID')
  if (payload.exp <= Date.now()) throw new NotificationPreferenceError('CONFIRMATION_EXPIRED')
  return payload
}

function hashChanges(input: NotificationPreferencesInput): string {
  const normalized = {
    items: (input.items ?? []).map(item => ({
      eventKey: item.eventKey, enabled: Boolean(item.enabled), emailEnabled: Boolean(item.emailEnabled), emailTiming: item.emailTiming,
    })).sort((a, b) => a.eventKey.localeCompare(b.eventKey)),
    timezone: input.timezone ?? null,
  }
  return createHash('sha256').update(JSON.stringify(normalized)).digest('hex')
}

export interface PreferenceDiff {
  eventKey: string
  label: string
  before: { enabled: boolean; emailEnabled: boolean; emailTiming: string }
  after: { enabled: boolean; emailEnabled: boolean; emailTiming: string }
  effect: string
}

export async function previewNotificationPreferences(context: PersistenceContext, input: NotificationPreferencesInput) {
  if (!context.actorUserId) throw new NotificationPreferenceError('USER_REQUIRED')
  if (!input.items?.length && !input.timezone) throw new NotificationPreferenceError('CHANGES_REQUIRED')
  const current = await getNotificationPreferences(context)
  const byKey = new Map(current.groups.flatMap(group => group.items).map(item => [item.key, item]))
  const diffs: PreferenceDiff[] = []

  for (const item of input.items ?? []) {
    const existing = byKey.get(item.eventKey)
    if (!existing) throw new NotificationPreferenceError('NOTIFICATION_EVENT_UNAVAILABLE')
    if (existing.mandatory && !item.enabled) throw new NotificationPreferenceError('MANDATORY_CANNOT_DISABLE')
    diffs.push({
      eventKey: item.eventKey,
      label: existing.label,
      before: { enabled: existing.enabled, emailEnabled: existing.emailEnabled, emailTiming: existing.emailTiming },
      after: { enabled: item.enabled, emailEnabled: item.emailEnabled, emailTiming: item.emailTiming },
      effect: item.enabled ? (item.emailEnabled ? `${item.emailTiming}` : 'IN_APP_ONLY') : 'MUTED',
    })
  }

  const hash = hashChanges(input)
  const token = encode({
    sub: context.actorUserId, tenantId: context.tenantId, hash,
    exp: Date.now() + tokenTtlMs(), jti: randomUUID(),
  })
  return {
    token,
    expiresAt: new Date(Date.now() + tokenTtlMs()).toISOString(),
    hash,
    diffs,
    timezone: input.timezone ? { before: current.timezone, after: input.timezone } : null,
    note: 'Nada foi alterado. Aplique com o token após aprovação explícita.',
  }
}

export async function applyNotificationPreferences(context: PersistenceContext, token: string, input: NotificationPreferencesInput) {
  if (!context.actorUserId) throw new NotificationPreferenceError('USER_REQUIRED')
  const payload = decode(token)
  if (payload.sub !== context.actorUserId || payload.tenantId !== context.tenantId) {
    throw new NotificationPreferenceError('CONFIRMATION_FORBIDDEN')
  }
  if (payload.hash !== hashChanges(input)) throw new NotificationPreferenceError('CONFIRMATION_STATE_CHANGED')
  pruneUsed(Date.now())
  if (usedTokens.has(payload.jti)) throw new NotificationPreferenceError('CONFIRMATION_REPLAYED')

  await updateNotificationPreferences(context, input)
  usedTokens.set(payload.jti, payload.exp)
  logger.info('notificações: preferências alteradas pelo assistente', {
    tenantId: context.tenantId, userId: context.actorUserId, items: input.items?.length ?? 0, timezone: input.timezone ?? null,
  })
  return getNotificationPreferences(context)
}

/** Apenas para testes. */
export function clearNotificationConfirmationTokens(): void {
  usedTokens.clear()
}
