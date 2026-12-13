import { getOtelMeter, isOtelInitialized } from '../telemetry'

interface NotificationMetrics {
  deliveriesPending: import('@opentelemetry/api').Gauge
  deliveriesOldestAge: import('@opentelemetry/api').Gauge
  deliveriesAttempts: import('@opentelemetry/api').Counter
  deliveriesDeadLetters: import('@opentelemetry/api').Counter
  providerPaused: import('@opentelemetry/api').Counter
  digestSent: import('@opentelemetry/api').Counter
  purgeRemoved: import('@opentelemetry/api').Counter
  incidentsOpen: import('@opentelemetry/api').Gauge
  invitationsSent: import('@opentelemetry/api').Counter
  invitationsAccepted: import('@opentelemetry/api').Counter
  invitationsFailed: import('@opentelemetry/api').Counter
}

let metrics: NotificationMetrics | null | undefined

async function loadMetrics(): Promise<NotificationMetrics | null> {
  if (metrics !== undefined) return metrics
  if (!isOtelInitialized()) { metrics = null; return null }
  const meter = await getOtelMeter('azyboard-notifications')
  if (!meter) { metrics = null; return null }
  metrics = {
    deliveriesPending: meter.createGauge('notifications.deliveries.pending', { description: 'Entregas pendentes ou em envio' }),
    deliveriesOldestAge: meter.createGauge('notifications.deliveries.oldest_age_seconds', { description: 'Idade da entrega mais antiga na fila' }),
    deliveriesAttempts: meter.createCounter('notifications.deliveries.attempts', { description: 'Tentativas de entrega por resultado' }),
    deliveriesDeadLetters: meter.createCounter('notifications.deliveries.dead_letters', { description: 'Entregas em dead-letter' }),
    providerPaused: meter.createCounter('notifications.provider.paused', { description: 'Pausas de provedor por falha de credencial' }),
    digestSent: meter.createCounter('notifications.digest.sent', { description: 'Boletins diários enviados' }),
    purgeRemoved: meter.createCounter('notifications.purge.removed', { description: 'Registros removidos pelo expurgo' }),
    incidentsOpen: meter.createGauge('notifications.incidents.open', { description: 'Incidentes abertos por tenant' }),
    invitationsSent: meter.createCounter('invitations.sent', { description: 'Convites enviados' }),
    invitationsAccepted: meter.createCounter('invitations.accepted', { description: 'Convites aceitos' }),
    invitationsFailed: meter.createCounter('invitations.failed', { description: 'Falhas de envio de convite' }),
  }
  return metrics
}

export interface QueueStatsInput {
  tenantId: string
  pending: number
  sending: number
  oldestAgeSeconds: number
  deadLetters: number
}

export async function recordQueueStats(input: QueueStatsInput): Promise<void> {
  const instance = await loadMetrics()
  if (!instance) return
  const attributes = { tenantId: input.tenantId }
  instance.deliveriesPending.record(input.pending + input.sending, attributes)
  instance.deliveriesOldestAge.record(input.oldestAgeSeconds, attributes)
  instance.deliveriesDeadLetters.add(input.deadLetters, attributes)
}

export async function recordDispatchOutcome(tenantId: string, outcome: 'sent' | 'retried' | 'dead' | 'suppressed' | 'paused'): Promise<void> {
  const instance = await loadMetrics()
  if (!instance) return
  instance.deliveriesAttempts.add(1, { tenantId, outcome })
  if (outcome === 'paused') instance.providerPaused.add(1, { tenantId })
  if (outcome === 'dead') instance.deliveriesDeadLetters.add(1, { tenantId })
}

export async function recordDigestSent(tenantId: string, count: number): Promise<void> {
  const instance = await loadMetrics()
  if (!instance || count <= 0) return
  instance.digestSent.add(count, { tenantId })
}

export async function recordPurgeRemoved(tenantId: string, removed: number): Promise<void> {
  const instance = await loadMetrics()
  if (!instance || removed <= 0) return
  instance.purgeRemoved.add(removed, { tenantId })
}

export async function recordIncidentsOpen(tenantId: string, open: number): Promise<void> {
  const instance = await loadMetrics()
  if (!instance) return
  instance.incidentsOpen.record(open, { tenantId })
}

export async function recordInvitationOutcome(tenantId: string, outcome: 'sent' | 'accepted' | 'failed'): Promise<void> {
  const instance = await loadMetrics()
  if (!instance) return
  if (outcome === 'sent') instance.invitationsSent.add(1, { tenantId })
  else if (outcome === 'accepted') instance.invitationsAccepted.add(1, { tenantId })
  else instance.invitationsFailed.add(1, { tenantId })
}
