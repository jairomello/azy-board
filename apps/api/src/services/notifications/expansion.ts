import { getNotificationCatalogItem, isProjectEligibleForNotifications, resolveNotificationPreference, type NotificationCatalogOverride, type NotificationUserPreference } from '@azy-board/domain'
import type { NotificationEventRecord, NotificationItemSnapshot, PersistenceContext } from '../../persistence/models'
import { persistence } from '../../persistence/runtime'
import { logger } from '../logger'

const SYSTEM_ACTOR = { actorUserId: null, actorKind: 'SYSTEM' as const }

function contextFor(tenantId: string): PersistenceContext {
  return { tenantId, ...SYSTEM_ACTOR }
}

function parsePayload(event: NotificationEventRecord): Record<string, unknown> {
  try {
    const parsed = JSON.parse(event.payloadJson)
    return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : {}
  } catch {
    return {}
  }
}

function stringValue(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

function notificationCopy(event: NotificationEventRecord, item: NotificationItemSnapshot | null, payload: Record<string, unknown>): { title: string; body: string } {
  const itemTitle = item?.title ?? event.itemTitleSnapshot ?? 'item'
  switch (event.eventKey) {
    case 'mention.created':
      return { title: 'Você foi mencionado', body: `Você foi mencionado em “${itemTitle}”.` }
    case 'card.assigned':
      return { title: 'Card atribuído a você', body: `“${itemTitle}” foi atribuído a você.` }
    case 'card.unassigned':
      return { title: 'Você foi removido de um card', body: `Você deixou de ser responsável por “${itemTitle}”.` }
    case 'card.due_soon':
      return { title: 'Prazo se aproximando', body: `O prazo de “${itemTitle}” está próximo.` }
    case 'card.overdue':
      return { title: 'Prazo vencido', body: `O prazo de “${itemTitle}” venceu.` }
    case 'card.followed.comment': {
      const author = stringValue(payload.commentAuthorName)
      const excerpt = stringValue(payload.commentExcerpt)
      const body = author && excerpt
        ? `${author} comentou em “${itemTitle}”: “${excerpt}”`
        : `“${itemTitle}” recebeu um novo comentário.`
      return { title: 'Novo comentário em card seguido', body }
    }
    case 'card.archived':
      return { title: 'Card arquivado', body: `“${itemTitle}” foi arquivado.` }
    case 'card.followed.activity':
      return { title: 'Atividade em card seguido', body: `“${itemTitle}” teve uma atualização.` }
    case 'sprint.started':
      return { title: 'Sprint iniciada', body: `A sprint “${stringValue(payload.sprintName) ?? 'Sprint'}” foi iniciada.` }
    case 'sprint.finished':
      return { title: 'Sprint concluída', body: `A sprint “${stringValue(payload.sprintName) ?? 'Sprint'}” foi concluída.` }
    case 'sprint.scope_changed': {
      const sprintName = stringValue(payload.sprintName) ?? 'Sprint'
      const movement = payload.action === 'removed' ? 'saiu da' : 'entrou na'
      return { title: 'Escopo da sprint alterado', body: `“${itemTitle}” ${movement} sprint “${sprintName}”.` }
    }
    case 'project.member_added':
      return { title: 'Você entrou no projeto', body: 'Você foi adicionado a um projeto.' }
    case 'project.member_removed':
      return { title: 'Você saiu do projeto', body: 'Você foi removido de um projeto.' }
    case 'project.member_role_changed':
      return { title: 'Seu papel no projeto mudou', body: 'Seu perfil em um projeto foi alterado.' }
    case 'project.archived':
      return { title: 'Projeto arquivado', body: 'Um projeto seu foi arquivado.' }
    default:
      return { title: 'Nova notificação', body: 'Você tem uma nova notificação.' }
  }
}

async function resolveRecipients(
  event: NotificationEventRecord,
  item: NotificationItemSnapshot | null,
  payload: Record<string, unknown>,
): Promise<string[]> {
  const projectId = event.projectId ?? item?.projectId ?? null
  const itemId = event.itemId ?? item?.id ?? null
  const unique = (values: Array<string | null | undefined>) => [...new Set(values.filter((value): value is string => Boolean(value)))]
  const expansion = persistence.notificationExpansion

  switch (event.eventKey) {
    case 'card.assigned':
      return unique([stringValue(payload.toAssigneeId), stringValue(payload.assigneeId), item?.assigneeId ?? null])
    case 'card.unassigned':
      return unique([stringValue(payload.fromAssigneeId)])
    case 'card.due_soon':
    case 'card.overdue':
      return unique([item?.assigneeId ?? null])
    case 'card.followed.activity':
    case 'card.archived':
      return itemId ? unique(await expansion.listItemWatchers(event.tenantId, itemId)) : []
    case 'card.followed.comment': {
      const watchers = itemId ? await expansion.listItemWatchers(event.tenantId, itemId) : []
      // Quem foi mencionado no mesmo comentário recebe apenas a menção; evita notificação duplicada.
      const mentioned = Array.isArray(payload.mentionedUserIds)
        ? payload.mentionedUserIds.filter((value): value is string => typeof value === 'string' && value.length > 0)
        : []
      return unique(watchers.filter(userId => !mentioned.includes(userId)))
    }
    case 'mention.created': {
      const mentionedUserId = stringValue(payload.mentionedUserId)
      if (mentionedUserId) return unique([mentionedUserId])
      const email = stringValue(payload.mentionedEmail)
      if (!email || !projectId) return []
      const userId = await expansion.findUserByEmailInProject(event.tenantId, projectId, email)
      return unique([userId])
    }
    case 'sprint.started':
    case 'sprint.finished':
    case 'sprint.scope_changed':
    case 'project.archived':
      return projectId ? unique(await expansion.listProjectRecipients(event.tenantId, projectId)) : []
    case 'project.member_added':
    case 'project.member_removed':
    case 'project.member_role_changed':
      return unique([stringValue(payload.userId)])
    default:
      return []
  }
}

function toCatalogOverride(row: { eventKey: string; enabled: boolean; mandatory: boolean; defaultEnabled: boolean; defaultEmailEnabled: boolean; defaultEmailTiming: 'IMMEDIATE' | 'DIGEST' | 'BOTH' }): NotificationCatalogOverride {
  return {
    enabled: row.enabled, mandatory: row.mandatory, defaultEnabled: row.defaultEnabled,
    defaultEmailEnabled: row.defaultEmailEnabled, defaultEmailTiming: row.defaultEmailTiming,
  }
}

function toUserPreference(row: { enabled: boolean; emailEnabled: boolean; emailTiming: 'IMMEDIATE' | 'DIGEST' | 'BOTH' }): NotificationUserPreference {
  return { enabled: row.enabled, emailEnabled: row.emailEnabled, emailTiming: row.emailTiming }
}

async function isProjectEligible(
  tenantId: string,
  projectId: string,
  cache?: Map<string, boolean>,
): Promise<boolean> {
  const key = `${tenantId}:${projectId}`
  const cached = cache?.get(key)
  if (cached !== undefined) return cached
  const state = await persistence.notificationExpansion.getProjectNotificationState(tenantId, projectId)
  const eligible = state ? isProjectEligibleForNotifications(state) : false
  cache?.set(key, eligible)
  return eligible
}

async function isProjectExcluded(
  tenantId: string,
  userId: string,
  projectId: string,
  cache?: Map<string, Map<string, Set<string>>>,
): Promise<boolean> {
  if (!cache) {
    const rows = await persistence.notificationProjectFilters.listExclusions(tenantId)
    return rows.some(row => row.userId === userId && row.projectId === projectId)
  }
  let byUser = cache.get(tenantId)
  if (!byUser) {
    byUser = new Map<string, Set<string>>()
    for (const row of await persistence.notificationProjectFilters.listExclusions(tenantId)) {
      const set = byUser.get(row.userId) ?? new Set<string>()
      set.add(row.projectId)
      byUser.set(row.userId, set)
    }
    cache.set(tenantId, byUser)
  }
  return byUser.get(userId)?.has(projectId) ?? false
}

async function expandEvent(
  event: NotificationEventRecord,
  projectCache?: Map<string, boolean>,
  exclusionCache?: Map<string, Map<string, Set<string>>>,
): Promise<void> {
  const context = contextFor(event.tenantId)
  const settings = await persistence.notifications.getTenantSettings(context)
  if (!settings?.enabled) return

  const payload = parsePayload(event)
  const item = event.itemId && event.projectId
    ? await persistence.notificationExpansion.getItem(event.tenantId, event.projectId, event.itemId)
    : null
  const projectId = event.projectId ?? item?.projectId ?? null

  // Arquivamento é o último aviso permitido; qualquer outro evento de projeto
  // inelegível é descartado antes de resolver destinatários e preferências.
  if (projectId && event.eventKey !== 'project.archived') {
    if (!(await isProjectEligible(event.tenantId, projectId, projectCache))) return
  }

  const recipients = await resolveRecipients(event, item, payload)
  if (!recipients.length) return
  const allowed = projectId ? new Set(await persistence.notificationExpansion.listProjectRecipients(event.tenantId, projectId)) : new Set<string>()
  const overrides = new Map((await persistence.notificationExpansion.listCatalogOverrides(event.tenantId)).map(row => [row.eventKey, toCatalogOverride(row)]))
  const preferences = new Map((await persistence.notificationExpansion.listUserPreferences(event.tenantId)).map(row => [`${row.userId}:${row.eventKey}`, toUserPreference(row)]))
  const catalogItem = getNotificationCatalogItem(event.eventKey)
  if (!catalogItem) return

  const now = new Date()
  const nowIso = now.toISOString()
  const expiresAt = new Date(now.getTime() + settings.retentionDays * 86_400_000).toISOString()
  const copy = notificationCopy(event, item, payload)
  const inputs = [] as Array<Parameters<typeof persistence.notificationExpansion.createNotifications>[0][number]>
  const wantsEmail: boolean[] = []

  for (const userId of recipients) {
    if (event.actorId && event.actorId === userId) continue
    if (event.eventKey !== 'project.member_removed' && projectId && !allowed.has(userId)) continue
    if (projectId && await isProjectExcluded(event.tenantId, userId, projectId, exclusionCache)) continue
    const preference = resolveNotificationPreference(
      catalogItem,
      overrides.get(event.eventKey),
      preferences.get(`${userId}:${event.eventKey}`),
    )
    if (!preference.enabled) continue
    const email = preference.emailEnabled ? await persistence.notificationExpansion.getUserEmail(event.tenantId, userId) : null
    const immediate = preference.emailEnabled && (preference.emailTiming === 'IMMEDIATE' || preference.emailTiming === 'BOTH')
    inputs.push({
      tenantId: event.tenantId,
      userId,
      eventId: event.id,
      eventKey: event.eventKey,
      projectId,
      itemId: event.itemId ?? item?.id ?? null,
      title: copy.title,
      body: copy.body,
      payloadJson: JSON.stringify({ ...payload, eventKey: event.eventKey, itemTitle: item?.title ?? event.itemTitleSnapshot }),
      reasonCode: event.eventKey,
      linkUrl: projectId && item ? `/projects/${projectId}/board?focus=${item.id}` : projectId ? `/projects/${projectId}/board` : null,
      dedupeKey: `${event.eventKey}:${event.id}`,
      expiresAt,
      createdAt: nowIso,
    })
    wantsEmail.push(immediate && Boolean(email))
  }

  if (!inputs.length) return
  const created = await persistence.notificationExpansion.createNotifications(inputs)
  const deliveries = created
    .map((notification, index) => ({ notification, want: wantsEmail[index] ?? false }))
    .filter(item => item.want)
    .map(item => ({
      tenantId: event.tenantId,
      notificationId: item.notification.id,
      userId: item.notification.userId,
      nextAttemptAt: new Date(Math.floor(now.getTime() / (settings.queueIntervalMinutes * 60_000)) * (settings.queueIntervalMinutes * 60_000) + settings.queueIntervalMinutes * 60_000).toISOString(),
    }))
  if (deliveries.length) await persistence.notificationExpansion.createDeliveries(deliveries)
}

/** Processa um lote de eventos pendentes; cada evento é idempotente. */
export async function expandPendingNotificationEvents(limit = 50): Promise<{ expanded: number; failed: number }> {
  const events = await persistence.notificationEvents.listPendingForExpansion(limit)
  // Cache restrito à rodada: mudanças de estado passam a valer na rodada seguinte.
  const projectCache = new Map<string, boolean>()
  const exclusionCache = new Map<string, Map<string, Set<string>>>()
  let expanded = 0
  let failed = 0
  for (const event of events) {
    try {
      await expandEvent(event, projectCache, exclusionCache)
      await persistence.notificationEvents.markExpanded(contextFor(event.tenantId), event.id, new Date().toISOString())
      expanded += 1
    } catch (error) {
      failed += 1
      logger.error('notificações: falha ao expandir evento', {
        tenantId: event.tenantId, eventId: event.id, error: error instanceof Error ? error.message : String(error),
      })
      await persistence.notificationEvents.markFailed(contextFor(event.tenantId), event.id, error instanceof Error ? error.message : String(error))
    }
  }
  return { expanded, failed }
}


/** Runner da expansão: transforma eventos capturados em notificações e entregas. */
export function startNotificationExpansionWorker(options: { intervalMs?: number } = {}) {
  let running = false
  const timer = setInterval(() => {
    if (running) return
    running = true
    void expandPendingNotificationEvents()
      .catch(error => logger.error('notificações: rodada de expansão falhou', {
        error: error instanceof Error ? error.message : String(error),
      }))
      .finally(() => { running = false })
  }, options.intervalMs ?? 15_000)
  timer.unref?.()
  return { stop: () => clearInterval(timer) }
}
