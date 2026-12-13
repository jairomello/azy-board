import { Hono, type Context } from 'hono'
import type { HonoEnv } from '../types/hono'
import type { RequestContext } from '@azy-board/api-contracts'
import { authMiddleware } from '../middleware/auth'
import { requireNotificationsEnabled } from '../middleware/notificationsGate'
import { userPersistenceContext } from '../persistence/context'
import { notificationPreferenceApplySchema, notificationPreferencesUpdateSchema, notificationProjectFilterSchema, parseJson } from '../validation'
import {
  countUnreadNotifications,
  getNotification,
  notificationRetentionDays,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notifications/center'
import { getNotificationPreferences, resetNotificationPreferences, updateNotificationPreferences } from '../services/notifications/preferences'
import { applyNotificationPreferences, NotificationPreferenceError, previewNotificationPreferences } from '../services/notifications/assistantPreferences'
import { listProjectFilters, ProjectFilterError, setProjectFilter } from '../services/notifications/projectFilters'
import type { NotificationRecord } from '../persistence/models'

export const notificationsRouter = new Hono<HonoEnv>()
notificationsRouter.use('*', authMiddleware, requireNotificationsEnabled)

function projectScopeOf(c: Context<HonoEnv>): string[] | null {
  // [TENANT] API Key/OAuth com escopo de projeto não enxerga notificações de outros projetos.
  return c.get('apiKeyProjectScope') ?? null
}

function inScope(projectId: string | null, scope: string[] | null): boolean {
  return !scope || projectId === null || (projectId !== null && scope.includes(projectId))
}

function parsePayload(record: NotificationRecord): Record<string, unknown> {
  try {
    const parsed = JSON.parse(record.payloadJson)
    return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : {}
  } catch {
    return {}
  }
}

function toResponse(record: NotificationRecord) {
  return { ...record, payload: parsePayload(record) }
}

notificationsRouter.get('/unread-count', async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const context = userPersistenceContext(ctx)
  const count = await countUnreadNotifications(context)
  return c.json({ count, retentionDays: await notificationRetentionDays(context) })
})

notificationsRouter.get('/', async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const rawLimit = Number(c.req.query('limit') ?? 30)
  const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, Math.trunc(rawLimit))) : 30
  const page = await listNotifications(userPersistenceContext(ctx), {
    unread: c.req.query('unread') === 'true',
    projectId: c.req.query('projectId') || null,
    cursor: c.req.query('cursor') || null,
    limit,
  })
  const scope = projectScopeOf(c)
  const items = page.items.filter(record => inScope(record.projectId, scope))
  return c.json({
    data: items.map(toResponse), nextCursor: page.nextCursor,
    unreadCount: scope ? items.filter(item => !item.readAt).length : page.unreadCount,
    retentionDays: await notificationRetentionDays(userPersistenceContext(ctx)),
  })
})

notificationsRouter.get('/preferences', async (c) => {
  const ctx = c.get('ctx') as RequestContext
  return c.json(await getNotificationPreferences(userPersistenceContext(ctx)))
})

notificationsRouter.put('/preferences', async (c) => {
  const parsed = await parseJson(c, notificationPreferencesUpdateSchema)
  if (!parsed.ok) return parsed.response
  const ctx = c.get('ctx') as RequestContext
  try {
    return c.json(await updateNotificationPreferences(userPersistenceContext(ctx), parsed.data))
  } catch (error) {
    const code = error instanceof Error ? error.message : 'NOTIFICATION_PREFERENCES_INVALID'
    return c.json({ error: 'Preferências inválidas', code, retryable: false }, 400)
  }
})

notificationsRouter.delete('/preferences', async (c) => {
  const ctx = c.get('ctx') as RequestContext
  return c.json(await resetNotificationPreferences(userPersistenceContext(ctx)))
})

notificationsRouter.post('/preferences/preview', async (c) => {
  const parsed = await parseJson(c, notificationPreferencesUpdateSchema)
  if (!parsed.ok) return parsed.response
  const ctx = c.get('ctx') as RequestContext
  try {
    return c.json(await previewNotificationPreferences(userPersistenceContext(ctx), parsed.data))
  } catch (error) {
    const code = error instanceof NotificationPreferenceError ? error.code : 'NOTIFICATION_PREFERENCES_INVALID'
    return c.json({ error: 'Prévia inválida', code, retryable: false }, 400)
  }
})

notificationsRouter.post('/preferences/apply', async (c) => {
  const parsed = await parseJson(c, notificationPreferenceApplySchema)
  if (!parsed.ok) return parsed.response
  const ctx = c.get('ctx') as RequestContext
  const { token, ...input } = parsed.data
  try {
    return c.json(await applyNotificationPreferences(userPersistenceContext(ctx), token, input))
  } catch (error) {
    const code = error instanceof NotificationPreferenceError ? error.code : 'NOTIFICATION_PREFERENCES_INVALID'
    const status = code === 'CONFIRMATION_EXPIRED' || code === 'CONFIRMATION_REPLAYED' ? 409 : code === 'CONFIRMATION_FORBIDDEN' ? 403 : 400
    return c.json({ error: 'Aplicação recusada', code, retryable: false }, status as 400 | 403 | 409)
  }
})

notificationsRouter.get('/project-filters', async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const page = Number(c.req.query('page') ?? 1)
  const limit = Number(c.req.query('limit') ?? 20)
  const result = await listProjectFilters(userPersistenceContext(ctx), { page, limit })
  const scope = projectScopeOf(c)
  if (!scope) return c.json(result)
  const data = result.data.filter(project => scope.includes(project.projectId))
  return c.json({ ...result, data, total: data.length, hasMore: false })
})

notificationsRouter.put('/project-filters/:projectId', async (c) => {
  const parsed = await parseJson(c, notificationProjectFilterSchema)
  if (!parsed.ok) return parsed.response
  const ctx = c.get('ctx') as RequestContext
  const projectId = c.req.param('projectId')
  if (!projectId) return c.json({ error: 'Projeto não encontrado', code: 'NOT_FOUND', retryable: false }, 404)
  const scope = projectScopeOf(c)
  if (scope && !scope.includes(projectId)) return c.json({ error: 'Projeto não encontrado', code: 'NOT_FOUND', retryable: false }, 404)
  try {
    return c.json(await setProjectFilter(userPersistenceContext(ctx), projectId, parsed.data.enabled))
  } catch (error) {
    if (error instanceof ProjectFilterError && error.code === 'PROJECT_FILTER_NOT_FOUND') {
      return c.json({ error: 'Projeto não encontrado', code: 'NOT_FOUND', retryable: false }, 404)
    }
    if (error instanceof ProjectFilterError) {
      return c.json({ error: 'Filtro indisponível', code: error.code, retryable: false }, 400)
    }
    throw error
  }
})

notificationsRouter.get('/:id', async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const id = c.req.param('id')
  const record = await getNotification(userPersistenceContext(ctx), id)
  if (!record || !inScope(record.projectId, projectScopeOf(c))) return c.json({ error: 'Notificação não encontrada', code: 'NOT_FOUND', retryable: false }, 404)
  return c.json({ notification: toResponse(record) })
})

notificationsRouter.post('/read-all', async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const updated = await markAllNotificationsRead(userPersistenceContext(ctx))
  return c.json({ ok: true, updated })
})

notificationsRouter.post('/:id/read', async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const id = c.req.param('id')
  const ok = await markNotificationRead(userPersistenceContext(ctx), id)
  if (!ok) return c.json({ error: 'Notificação não encontrada', code: 'NOT_FOUND', retryable: false }, 404)
  return c.json({ ok: true })
})
