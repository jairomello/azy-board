import { isProjectEligibleForNotifications } from '@azy-board/domain'
import type { NotificationDeliveryWithContent, TenantNotificationSettingsRecord } from '../../persistence/models'
import { persistence } from '../../persistence/runtime'
import { logger } from '../logger'
import { EmailProviderError, type EmailProvider } from './emailProvider'
import { renderNotificationEmail } from './templates'
import { recordDispatchOutcome } from './observability'
import { evaluateDispatchOutcome } from './incidents'

const LEASE_MS = 60_000
const BACKOFF_MINUTES = [1, 5, 15, 60, 240]

function weekdayNumber(value: string): number {
  const map: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }
  return map[value] ?? 0
}

export function isWithinBusinessHours(now: Date, timezone: string, settings: TenantNotificationSettingsRecord): boolean {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
    }).formatToParts(now)
    const weekday = weekdayNumber(parts.find(part => part.type === 'weekday')?.value ?? '')
    const hour = Number(parts.find(part => part.type === 'hour')?.value ?? '0') % 24
    const minute = Number(parts.find(part => part.type === 'minute')?.value ?? '0')
    const minutes = hour * 60 + minute
    const days = settings.businessDays.split(',').map(value => Number(value.trim()))
    return days.includes(weekday) && minutes >= settings.businessStartMinutes && minutes < settings.businessEndMinutes
  } catch {
    return false
  }
}

export interface TenantDispatchOutcome {
  sent: number
  failed: number
  paused: number
  causeCode: string | null
}

export interface NotificationDispatchResult {
  sent: number
  retried: number
  dead: number
  suppressed: number
  paused: number
  skipped: number
  byTenant: Record<string, TenantDispatchOutcome>
}

export interface NotificationDispatchOptions {
  /** Provedor fixo (testes). */
  provider?: EmailProvider
  /** Provedor resolvido por tenant nos jobs em background. */
  providerForTenant?: (tenantId: string) => Promise<EmailProvider | null>
  now?: Date
  limit?: number
  workerId?: string
}

export async function runNotificationDispatchRound(options: NotificationDispatchOptions): Promise<NotificationDispatchResult> {
  const now = options.now ?? new Date()
  const nowIso = now.toISOString()
  const workerId = options.workerId ?? `notifications-${process.pid}`
  const leaseExpiresAt = new Date(now.getTime() + LEASE_MS).toISOString()
  const result: NotificationDispatchResult = { sent: 0, retried: 0, dead: 0, suppressed: 0, paused: 0, skipped: 0, byTenant: {} }
  const due = await persistence.notificationDeliveries.listDue(nowIso, options.limit ?? 50)

  const settingsCache = new Map<string, TenantNotificationSettingsRecord | null>()
  const timezoneCache = new Map<string, string | null>()
  const recipientsCache = new Map<string, Set<string>>()
  const providerCache = new Map<string, EmailProvider | null>()

  const tenantOutcome = (tenantId: string): TenantDispatchOutcome => {
    const current = result.byTenant[tenantId]
    if (current) return current
    const created: TenantDispatchOutcome = { sent: 0, failed: 0, paused: 0, causeCode: null }
    result.byTenant[tenantId] = created
    return created
  }

  for (const delivery of due) {
    let settings = settingsCache.get(delivery.tenantId)
    if (settings === undefined) {
      settings = await persistence.notifications.getTenantSettings({ tenantId: delivery.tenantId, actorUserId: null, actorKind: 'SYSTEM' })
      settingsCache.set(delivery.tenantId, settings)
    }
    if (!settings?.enabled) { result.skipped += 1; continue }

    let provider = options.provider
    if (options.providerForTenant) {
      if (!providerCache.has(delivery.tenantId)) {
        providerCache.set(delivery.tenantId, await options.providerForTenant(delivery.tenantId))
      }
      provider = providerCache.get(delivery.tenantId) ?? undefined
    }
    if (!provider) { result.skipped += 1; continue }

    let timezone = timezoneCache.get(`${delivery.tenantId}:${delivery.userId}`)
    if (timezone === undefined) {
      timezone = await persistence.notificationPreferences.getUserTimezone(delivery.tenantId, delivery.userId) ?? settings.timezone
      timezoneCache.set(`${delivery.tenantId}:${delivery.userId}`, timezone)
    }
    if (!isWithinBusinessHours(now, timezone ?? settings.timezone, settings)) { result.skipped += 1; continue }

    if (!(await persistence.notificationDeliveries.claim(delivery.tenantId, delivery.id, workerId, leaseExpiresAt, nowIso))) {
      result.skipped += 1
      continue
    }

    // Defesa em profundidade: revalida o projeto antes de qualquer envio.
    if (delivery.projectId) {
      const state = await persistence.notificationExpansion.getProjectNotificationState(delivery.tenantId, delivery.projectId)
      if (!state || !isProjectEligibleForNotifications(state)) {
        if (await persistence.notificationDeliveries.markSuppressed(delivery.tenantId, delivery.id, workerId, 'PROJECT_INELIGIBLE', nowIso)) {
          result.suppressed += 1
          continue
        }
        result.skipped += 1
        continue
      }
    }

    if (!delivery.email || !delivery.email.includes('@')) {
      await persistence.notificationDeliveries.markSuppressed(delivery.tenantId, delivery.id, workerId, 'NO_EMAIL', nowIso)
      result.suppressed += 1
      void recordDispatchOutcome(delivery.tenantId, 'suppressed')
      continue
    }

    if (delivery.projectId) {
      let recipients = recipientsCache.get(`${delivery.tenantId}:${delivery.projectId}`)
      if (!recipients) {
        recipients = new Set(await persistence.notificationExpansion.listProjectRecipients(delivery.tenantId, delivery.projectId))
        recipientsCache.set(`${delivery.tenantId}:${delivery.projectId}`, recipients)
      }
      if (!recipients.has(delivery.userId)) {
        await persistence.notificationDeliveries.markSuppressed(delivery.tenantId, delivery.id, workerId, 'ACCESS_REVOKED', nowIso)
        result.suppressed += 1
        void recordDispatchOutcome(delivery.tenantId, 'suppressed')
        continue
      }
    }

    try {
      await provider.send(renderNotificationEmail(delivery))
      await persistence.notificationDeliveries.markSent(delivery.tenantId, delivery.id, workerId, nowIso)
      result.sent += 1
      tenantOutcome(delivery.tenantId).sent += 1
      void recordDispatchOutcome(delivery.tenantId, 'sent')
    } catch (error) {
      const attempts = delivery.attempts + 1
      const kind = error instanceof EmailProviderError ? error.kind : 'TRANSIENT'
      const code = error instanceof EmailProviderError ? error.code : 'EMAIL_SEND_FAILED'
      if (kind === 'AUTH') {
        await persistence.notificationDeliveries.markPaused(delivery.tenantId, delivery.id, workerId, code, nowIso)
        result.paused += 1
        const outcome = tenantOutcome(delivery.tenantId)
        outcome.paused += 1
        outcome.failed += 1
        outcome.causeCode = code
        void recordDispatchOutcome(delivery.tenantId, 'paused')
      } else if (kind === 'PERMANENT' || attempts >= settings.maxAttempts) {
        await persistence.notificationDeliveries.markDeadLetter(delivery.tenantId, delivery.id, workerId, attempts, code, nowIso)
        result.dead += 1
        tenantOutcome(delivery.tenantId).failed += 1
        tenantOutcome(delivery.tenantId).causeCode = code
        void recordDispatchOutcome(delivery.tenantId, 'dead')
      } else {
        const backoff = BACKOFF_MINUTES[Math.min(attempts - 1, BACKOFF_MINUTES.length - 1)] ?? 5
        const nextAttemptAt = new Date(now.getTime() + backoff * 60_000).toISOString()
        await persistence.notificationDeliveries.markRetry(delivery.tenantId, delivery.id, workerId, attempts, code, nextAttemptAt, nowIso)
        result.retried += 1
        tenantOutcome(delivery.tenantId).failed += 1
        tenantOutcome(delivery.tenantId).causeCode = code
        void recordDispatchOutcome(delivery.tenantId, 'retried')
      }
    }
  }

  for (const [tenantId, outcome] of Object.entries(result.byTenant)) {
    await evaluateDispatchOutcome({ tenantId, ...outcome })
  }
  return result
}

export interface NotificationDispatcherHandle {
  stop(): void
}

/** Runner in-process; o intervalo da fila é aplicado no `nextAttemptAt` da entrega. */
export function startNotificationDispatcher(options: NotificationDispatchOptions & { intervalMs?: number }): NotificationDispatcherHandle {
  let running = false
  const timer = setInterval(() => {
    if (running) return
    running = true
    void runNotificationDispatchRound(options)
      .catch(error => logger.error('notificações: rodada do dispatcher falhou', { error: error instanceof Error ? error.message : String(error) }))
      .finally(() => { running = false })
  }, options.intervalMs ?? 60_000)
  timer.unref?.()
  return { stop: () => clearInterval(timer) }
}
