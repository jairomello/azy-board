import { Hono } from 'hono'
import type { HonoEnv } from '../types/hono'
import type { RequestContext } from '@azy-board/api-contracts'
import { authMiddleware, requireGlobalGroup } from '../middleware/auth'
import { isNotificationsEnabled, setNotificationsEnabled } from '../services/notificationFlag'
import { parseJson, notificationFeatureToggleSchema } from '../validation'

export const tenantFeaturesRouter = new Hono<HonoEnv>()

tenantFeaturesRouter.use('*', authMiddleware, requireGlobalGroup('ADMIN'))

tenantFeaturesRouter.get('/', async (c) => {
  const ctx = c.get('ctx') as RequestContext
  return c.json({ notifications: { enabled: await isNotificationsEnabled(ctx.tenantId) } })
})

tenantFeaturesRouter.patch('/notifications', async (c) => {
  const parsed = await parseJson(c, notificationFeatureToggleSchema)
  if (!parsed.ok) return parsed.response
  const ctx = c.get('ctx') as RequestContext
  await setNotificationsEnabled({ tenantId: ctx.tenantId, enabled: parsed.data.enabled, actorUserId: ctx.userId })
  return c.json({ notifications: { enabled: parsed.data.enabled } })
})
