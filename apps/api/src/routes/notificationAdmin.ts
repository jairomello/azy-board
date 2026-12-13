import { Hono } from 'hono'
import type { HonoEnv } from '../types/hono'
import type { RequestContext } from '@azy-board/api-contracts'
import { authMiddleware, requireGlobalGroup } from '../middleware/auth'
import { requireNotificationsEnabled } from '../middleware/notificationsGate'
import { userPersistenceContext } from '../persistence/context'
import { persistence } from '../persistence/runtime'
import { emailSettingsSchema, emailTestSendSchema, notificationCatalogUpdateSchema, notificationSettingsUpdateSchema, parseJson } from '../validation'
import { EmailConfigError, activateEmailConfig, getEmailConfig, saveEmailConfig, sendTestEmail, testEmailConfig } from '../services/notifications/emailSettings'
import { getCatalogAdmin, getOperationalSettings, NotificationAdminError, updateCatalogAdmin, updateOperationalSettings } from '../services/notifications/admin'
import { areNotificationWorkersRunning } from '../services/notifications/workerLifecycle'
import { listTenantIncidents } from '../services/notifications/incidents'
import { logger } from '../services/logger'

export const notificationAdminRouter = new Hono<HonoEnv>()
notificationAdminRouter.use('*', authMiddleware, requireNotificationsEnabled, requireGlobalGroup('ADMIN'))

function emailError(error: unknown) {
  if (error instanceof EmailConfigError) {
    const status = error.code === 'EMAIL_NOT_CONFIGURED' || error.code === 'EMAIL_NOT_VALIDATED' ? 422 : 400
    return { status, body: { error: 'Configuração de e-mail inválida', code: error.code, retryable: false } }
  }
  return { status: 500, body: { error: 'Falha na configuração de e-mail', code: 'EMAIL_CONFIG_FAILED', retryable: false } }
}

notificationAdminRouter.get('/email', async (c) => {
  const ctx = c.get('ctx') as RequestContext
  return c.json(await getEmailConfig(userPersistenceContext(ctx)))
})

notificationAdminRouter.put('/email', async (c) => {
  const parsed = await parseJson(c, emailSettingsSchema)
  if (!parsed.ok) return parsed.response
  const ctx = c.get('ctx') as RequestContext
  try {
    return c.json(await saveEmailConfig(userPersistenceContext(ctx), parsed.data))
  } catch (error) {
    const mapped = emailError(error)
    return c.json(mapped.body, mapped.status as 400 | 422 | 500)
  }
})

notificationAdminRouter.post('/email/test', async (c) => {
  const ctx = c.get('ctx') as RequestContext
  try {
    return c.json(await testEmailConfig(userPersistenceContext(ctx)))
  } catch (error) {
    const mapped = emailError(error)
    return c.json(mapped.body, mapped.status as 400 | 422 | 500)
  }
})

notificationAdminRouter.post('/email/activate', async (c) => {
  const ctx = c.get('ctx') as RequestContext
  try {
    return c.json(await activateEmailConfig(userPersistenceContext(ctx)))
  } catch (error) {
    const mapped = emailError(error)
    return c.json(mapped.body, mapped.status as 400 | 422 | 500)
  }
})

notificationAdminRouter.post('/email/test-send', async (c) => {
  const parsed = await parseJson(c, emailTestSendSchema)
  if (!parsed.ok) return parsed.response
  const ctx = c.get('ctx') as RequestContext
  try {
    await sendTestEmail(userPersistenceContext(ctx), parsed.data.to)
    return c.json({ ok: true })
  } catch (error) {
    const mapped = emailError(error)
    return c.json(mapped.body, mapped.status as 400 | 422 | 500)
  }
})


function adminError(error: unknown) {
  if (error instanceof NotificationAdminError) {
    return { status: 400 as const, body: { error: 'Configuração inválida', code: error.code, retryable: false } }
  }
  return { status: 500 as const, body: { error: 'Falha na administração de notificações', code: 'NOTIFICATIONS_ADMIN_FAILED', retryable: false } }
}

notificationAdminRouter.get('/catalog', async (c) => {
  const ctx = c.get('ctx') as RequestContext
  return c.json(await getCatalogAdmin(userPersistenceContext(ctx)))
})

notificationAdminRouter.patch('/catalog', async (c) => {
  const parsed = await parseJson(c, notificationCatalogUpdateSchema)
  if (!parsed.ok) return parsed.response
  const ctx = c.get('ctx') as RequestContext
  try {
    await updateCatalogAdmin(userPersistenceContext(ctx), parsed.data)
    return c.json(await getCatalogAdmin(userPersistenceContext(ctx)))
  } catch (error) {
    const mapped = adminError(error)
    return c.json(mapped.body, mapped.status as 400 | 500)
  }
})

notificationAdminRouter.get('/settings', async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const settings = await persistence.notifications.getTenantSettings(userPersistenceContext(ctx))
  return c.json(getOperationalSettings(settings))
})

notificationAdminRouter.patch('/settings', async (c) => {
  const parsed = await parseJson(c, notificationSettingsUpdateSchema)
  if (!parsed.ok) return parsed.response
  const ctx = c.get('ctx') as RequestContext
  try {
    return c.json(await updateOperationalSettings(userPersistenceContext(ctx), parsed.data))
  } catch (error) {
    const mapped = adminError(error)
    return c.json(mapped.body, mapped.status as 400 | 500)
  }
})


notificationAdminRouter.get('/status', async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const context = userPersistenceContext(ctx)
  const nowIso = new Date().toISOString()
  const [settings, email, stats, deadLetters, incidents] = await Promise.all([
    persistence.notifications.getTenantSettings(context),
    getEmailConfig(context),
    persistence.notificationDeliveries.stats(ctx.tenantId, nowIso),
    persistence.notificationDeliveries.listDeadLetters(ctx.tenantId, 20),
    listTenantIncidents(ctx.tenantId, 50),
  ])
  return c.json({
    enabled: settings?.enabled ?? false,
    settings: getOperationalSettings(settings),
    email,
    queue: stats,
    deadLetters: deadLetters.map(item => ({
      id: item.id, notificationId: item.notificationId, userId: item.userId,
      attempts: item.attempts, lastErrorCode: item.lastErrorCode, updatedAt: item.updatedAt,
    })),
    incidents,
    workersRunning: areNotificationWorkersRunning(),
  })
})

notificationAdminRouter.post('/deliveries/:id/retry', async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const id = c.req.param('id')
  const requeued = await persistence.notificationDeliveries.requeueDeadLetter(ctx.tenantId, id, new Date().toISOString())
  if (!requeued) return c.json({ error: 'Entrega não encontrada', code: 'NOT_FOUND', retryable: false }, 404)
  logger.info('notificações: entrega reprocessada pelo administrador', { tenantId: ctx.tenantId, actorUserId: ctx.userId, deliveryId: id })
  return c.json({ ok: true })
})

notificationAdminRouter.get('/incidents', async (c) => {
  const ctx = c.get('ctx') as RequestContext
  return c.json({ data: await listTenantIncidents(ctx.tenantId, 50) })
})

notificationAdminRouter.post('/incidents/:id/retry', async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const id = c.req.param('id')
  const incidents = await listTenantIncidents(ctx.tenantId, 200)
  const incident = incidents.find(item => item.id === id)
  if (!incident) return c.json({ error: 'Incidente não encontrado', code: 'NOT_FOUND', retryable: false }, 404)
  if (incident.status === 'OPEN') {
    await persistence.notificationIncidents.resolve(ctx.tenantId, id, new Date().toISOString())
  }
  const deadLetters = await persistence.notificationDeliveries.listDeadLetters(ctx.tenantId, 50)
  const nowIso = new Date().toISOString()
  let requeued = 0
  for (const delivery of deadLetters) {
    if (await persistence.notificationDeliveries.requeueDeadLetter(ctx.tenantId, delivery.id, nowIso)) requeued += 1
  }
  logger.info('notificações: incidente reprocessado pelo administrador', {
    tenantId: ctx.tenantId, actorUserId: ctx.userId, incidentId: id, requeued,
  })
  return c.json({ ok: true, requeued })
})
