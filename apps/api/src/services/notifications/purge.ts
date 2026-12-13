import type { TenantNotificationSettingsRecord } from '../../persistence/models'
import { persistence } from '../../persistence/runtime'
import { logger } from '../logger'
import { recordPurgeRemoved } from './observability'

const DAY_MS = 86_400_000
const EVENT_RETENTION_DAYS = 7
const DELIVERY_RETENTION_DAYS = 90
const PURGE_BATCH_SIZE = 500
const MAX_BATCHES_PER_RUN = 100

export interface PurgeTenantResult {
  tenantId: string
  notifications: number
  events: number
  deliveries: number
  skipped: boolean
}

export interface PurgeRoundResult {
  tenants: PurgeTenantResult[]
  removed: number
}

function isDue(settings: TenantNotificationSettingsRecord, now: Date): boolean {
  if (!settings.lastPurgeAt) return true
  const last = Date.parse(settings.lastPurgeAt)
  if (!Number.isFinite(last)) return true
  return now.getTime() - last >= settings.purgeIntervalHours * 3_600_000
}

async function purgeTenant(settings: TenantNotificationSettingsRecord, now: Date): Promise<PurgeTenantResult> {
  const tenantId = settings.tenantId
  const notificationCutoff = new Date(now.getTime() - settings.retentionDays * DAY_MS).toISOString()
  const eventCutoff = new Date(now.getTime() - EVENT_RETENTION_DAYS * DAY_MS).toISOString()
  const deliveryCutoff = new Date(now.getTime() - DELIVERY_RETENTION_DAYS * DAY_MS).toISOString()
  let notifications = 0
  let events = 0
  let deliveries = 0

  for (let batch = 0; batch < MAX_BATCHES_PER_RUN; batch += 1) {
    const [removedNotifications, removedEvents, removedDeliveries] = await Promise.all([
      persistence.notificationMaintenance.purgeNotifications(tenantId, notificationCutoff, PURGE_BATCH_SIZE),
      persistence.notificationMaintenance.purgeEvents(tenantId, eventCutoff, PURGE_BATCH_SIZE),
      persistence.notificationMaintenance.purgeDeliveries(tenantId, deliveryCutoff, PURGE_BATCH_SIZE),
    ])
    notifications += removedNotifications
    events += removedEvents
    deliveries += removedDeliveries
    if (removedNotifications < PURGE_BATCH_SIZE && removedEvents < PURGE_BATCH_SIZE && removedDeliveries < PURGE_BATCH_SIZE) break
  }

  const removed = notifications + events + deliveries
  await persistence.notifications.saveTenantSettings(
    { tenantId, actorUserId: null, actorKind: 'SYSTEM' },
    { lastPurgeAt: now.toISOString(), lastPurgeRemoved: removed },
  )
  return { tenantId, notifications, events, deliveries, skipped: false }
}

/**
 * Expurgo periódico por tenant. Roda mesmo com o flag desligado (retenção
 * continua valendo), nunca toca entregas pendentes e é idempotente entre
 * reinícios. O `lastPurgeAt` evita rodar mais de uma vez por intervalo.
 */
export async function runNotificationPurgeRound(options: { now?: Date } = {}): Promise<PurgeRoundResult> {
  const now = options.now ?? new Date()
  const tenants = await persistence.notifications.listConfiguredTenants()
  const results: PurgeTenantResult[] = []
  for (const tenantId of tenants) {
    const settings = await persistence.notifications.getTenantSettings({ tenantId, actorUserId: null, actorKind: 'SYSTEM' })
    if (!settings) continue
    if (!isDue(settings, now)) {
      results.push({ tenantId, notifications: 0, events: 0, deliveries: 0, skipped: true })
      continue
    }
    try {
      const result = await purgeTenant(settings, now)
      results.push(result)
      void recordPurgeRemoved(tenantId, result.notifications + result.events + result.deliveries)
      logger.info('notificações: expurgo concluído', {
        tenantId, notifications: result.notifications, events: result.events, deliveries: result.deliveries,
      })
    } catch (error) {
      logger.error('notificações: expurgo falhou', {
        tenantId, error: error instanceof Error ? error.message : String(error),
      })
    }
  }
  const removed = results.reduce((total, item) => total + item.notifications + item.events + item.deliveries, 0)
  return { tenants: results, removed }
}

/** Runner do expurgo; a periodicidade efetiva é o `purgeIntervalHours` do tenant. */
export function startNotificationPurge(options: { intervalMs?: number } = {}) {
  let running = false
  const run = () => {
    if (running) return
    running = true
    void runNotificationPurgeRound()
      .catch(error => logger.error('notificações: rodada de expurgo falhou', {
        error: error instanceof Error ? error.message : String(error),
      }))
      .finally(() => { running = false })
  }
  const timer = setInterval(run, options.intervalMs ?? 30 * 60_000)
  timer.unref?.()
  return { stop: () => clearInterval(timer) }
}
