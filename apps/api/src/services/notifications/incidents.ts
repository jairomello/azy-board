import type { NotificationIncidentKind, NotificationIncidentRecord } from '../../persistence/models'
import { persistence } from '../../persistence/runtime'
import { logger } from '../logger'
import { getActiveEmailProvider } from './emailSettings'
import { recordIncidentsOpen } from './observability'
import { publicBaseUrl } from './templates'

export const INCIDENT_FAILURE_THRESHOLD = 3
export const INCIDENT_ALERT_COOLDOWN_MINUTES = 60
const DAY_MS = 86_400_000

export interface DispatchOutcomeInput {
  tenantId: string
  sent: number
  failed: number
  paused: number
  causeCode?: string | null
}

function incidentCopy(language: string, incident: NotificationIncidentRecord, recovered: boolean) {
  const when = recovered ? incident.resolvedAt ?? new Date().toISOString() : incident.openedAt
  const date = new Date(when).toLocaleString(language === 'en' ? 'en-US' : language === 'es' ? 'es-ES' : 'pt-BR')
  const cause = incident.causeCode ?? (recovered ? 'OK' : 'UNKNOWN')
  if (language === 'en') {
    return recovered
      ? { subject: 'Azy Board notifications recovered', title: 'Notifications recovered', body: `Delivery resumed at ${date}.` }
      : { subject: 'Azy Board notifications failing', title: 'Notifications need attention', body: `Delivery has been failing since ${date}. Cause: ${cause}. Review the e-mail settings.` }
  }
  if (language === 'es') {
    return recovered
      ? { subject: 'Notificaciones de Azy Board recuperadas', title: 'Notificaciones recuperadas', body: `El envío se reanudó el ${date}.` }
      : { subject: 'Fallas en las notificaciones de Azy Board', title: 'Las notificaciones necesitan atención', body: `El envío falla desde ${date}. Causa: ${cause}. Revisa la configuración de correo.` }
  }
  return recovered
    ? { subject: 'Notificações do Azy Board recuperadas', title: 'Notificações recuperadas', body: `O envio foi retomado em ${date}.` }
    : { subject: 'Falhas nas notificações do Azy Board', title: 'Notificações precisam de atenção', body: `O envio falha desde ${date}. Causa: ${cause}. Revise a configuração de e-mail.` }
}

async function notifyAdmins(incident: NotificationIncidentRecord, recovered: boolean): Promise<void> {
  const recipients = await persistence.notificationIncidents.listAlertRecipients(incident.tenantId)
  if (!recipients.length) return
  const now = new Date()
  const nowIso = now.toISOString()
  const settings = await persistence.notifications.getTenantSettings({ tenantId: incident.tenantId, actorUserId: null, actorKind: 'SYSTEM' })
  const expiresAt = new Date(now.getTime() + (settings?.retentionDays ?? 90) * DAY_MS).toISOString()
  const base = publicBaseUrl().replace(/\/+$/, '')

  await persistence.notificationExpansion.createNotifications(recipients.map(recipient => {
    const copy = incidentCopy(recipient.language, incident, recovered)
    return {
      tenantId: incident.tenantId,
      userId: recipient.userId,
      eventId: `incident:${incident.id}`,
      eventKey: recovered ? 'system.incident_resolved' : 'system.incident',
      projectId: null,
      itemId: null,
      title: copy.title,
      body: copy.body,
      payloadJson: JSON.stringify({ incidentId: incident.id, kind: incident.kind, causeCode: incident.causeCode }),
      reasonCode: recovered ? 'operational.recovered' : 'operational.incident',
      linkUrl: `${base}/admin/notifications`,
      dedupeKey: `${recovered ? 'incident-recovery' : 'incident'}:${incident.id}:${recipient.userId}:${recovered ? 0 : incident.alertCount + 1}`,
      expiresAt,
      createdAt: nowIso,
    }
  }))

  // E-mail de alerta não usa a fila: precisa funcionar mesmo com a fila pausada.
  const provider = await getActiveEmailProvider(incident.tenantId)
  if (!provider) {
    logger.warn('notificações: alerta de incidente sem provedor de e-mail ativo', {
      tenantId: incident.tenantId, incidentId: incident.id, recovered,
    })
    return
  }
  for (const recipient of recipients) {
    const copy = incidentCopy(recipient.language, incident, recovered)
    try {
      await provider.send({
        to: recipient.email,
        subject: copy.subject,
        text: `${copy.title}\n\n${copy.body}\n\n${base}/admin/notifications`,
        html: `<p><strong>${copy.title}</strong></p><p>${copy.body}</p><p><a href="${base}/admin/notifications">${base}/admin/notifications</a></p>`,
      })
    } catch (error) {
      // Falha do alerta não abre novo incidente: evita laço de alertas.
      logger.error('notificações: falha ao enviar e-mail de incidente', {
        tenantId: incident.tenantId, incidentId: incident.id,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
}

async function recordFailure(tenantId: string, kind: NotificationIncidentKind, causeCode?: string | null): Promise<void> {
  const nowIso = new Date().toISOString()
  const open = await persistence.notificationIncidents.findOpen(tenantId, kind)
  const incident = open
    ? await persistence.notificationIncidents.increment(tenantId, open.id, causeCode ?? null, nowIso)
    : await persistence.notificationIncidents.create(tenantId, kind, causeCode ?? null, nowIso)
  if (!incident || incident.consecutiveFailures < INCIDENT_FAILURE_THRESHOLD) return

  // Cooldown por incidente; o alerta só existe quando a atualização condicional vence.
  const cooldownCutoff = new Date(Date.now() - INCIDENT_ALERT_COOLDOWN_MINUTES * 60_000).toISOString()
  if (!(await persistence.notificationIncidents.markAlert(tenantId, incident.id, nowIso, cooldownCutoff))) return
  await notifyAdmins(incident, false)
  logger.warn('notificações: incidente operacional alertado', {
    tenantId, incidentId: incident.id, kind, failures: incident.consecutiveFailures, causeCode: incident.causeCode,
  })
}

async function resolveTenantIncidents(tenantId: string): Promise<void> {
  for (const kind of ['DELIVERY_FAILURE', 'PROVIDER_PAUSED'] as const) {
    const open = await persistence.notificationIncidents.findOpen(tenantId, kind)
    if (!open) continue
    const nowIso = new Date().toISOString()
    if (open.consecutiveFailures < INCIDENT_FAILURE_THRESHOLD) {
      // Sequência curta nunca virou incidente: remove o acumulador.
      await persistence.notificationIncidents.remove(tenantId, open.id)
      continue
    }
    if (!(await persistence.notificationIncidents.resolve(tenantId, open.id, nowIso))) continue
    const resolved = { ...open, status: 'RESOLVED' as const, resolvedAt: nowIso }
    await notifyAdmins(resolved, true)
    logger.info('notificações: incidente resolvido', { tenantId, incidentId: open.id, kind })
  }
}

/**
 * Avalia o resultado de uma rodada de entrega: sucesso zera a sequência de
 * falhas; falhas contam por tenant/kind até o limite de 3 e disparam o alerta.
 */
export async function evaluateDispatchOutcome(input: DispatchOutcomeInput): Promise<void> {
  if (input.paused > 0) await recordFailure(input.tenantId, 'PROVIDER_PAUSED', input.causeCode)
  if (input.failed > 0) await recordFailure(input.tenantId, 'DELIVERY_FAILURE', input.causeCode)
  if (input.paused === 0 && input.failed === 0 && input.sent > 0) await resolveTenantIncidents(input.tenantId)
  const open = await persistence.notificationIncidents.list(input.tenantId, 100)
  void recordIncidentsOpen(input.tenantId, open.filter(item => item.status === 'OPEN' && item.consecutiveFailures >= INCIDENT_FAILURE_THRESHOLD).length)
}

export async function listTenantIncidents(tenantId: string, limit = 50): Promise<NotificationIncidentRecord[]> {
  return (await persistence.notificationIncidents.list(tenantId, limit))
    // Acumuladores de sequência (antes de 3 falhas) não são incidentes visíveis.
    .filter(item => item.consecutiveFailures >= INCIDENT_FAILURE_THRESHOLD || item.status === 'RESOLVED')
}
