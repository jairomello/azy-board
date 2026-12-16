// Presença leve por projeto: batida de vida e consulta dos usuários online.
// [TENANT] O tenant e o usuário vêm sempre do contexto autenticado; nunca do cliente.
import { Hono } from 'hono'
import type { RequestContext } from '@azy-board/api-contracts'
import type { HonoEnv } from '../types/hono'
import { authMiddleware, requireRole } from '../middleware/auth'
import { persistence } from '../persistence/runtime'
import { userPersistenceContext } from '../persistence/context'

export const PRESENCE_TTL_MS = 60_000
export const PRESENCE_ROW_RETENTION_MS = 24 * 60 * 60 * 1000

export const presenceRouter = new Hono<HonoEnv>()
presenceRouter.use('*', authMiddleware)

// POST /projects/:projectId/presence — registra a batida do usuário autenticado.
presenceRouter.post('/', requireRole('VIEWER'), async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const projectId = c.req.param('projectId')!
  const now = Date.now()
  // [TENANT] Upsert e limpeza restritos ao tenant/projeto da sessão; identidade ignorada do corpo.
  await persistence.presence.heartbeat(
    userPersistenceContext(ctx),
    projectId,
    new Date(now).toISOString(),
    new Date(now - PRESENCE_ROW_RETENTION_MS).toISOString(),
  )
  return c.body(null, 204)
})

// GET /projects/:projectId/presence — lista os usuários ativos vistos nos últimos 60 s.
presenceRouter.get('/', requireRole('VIEWER'), async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const projectId = c.req.param('projectId')!
  const since = new Date(Date.now() - PRESENCE_TTL_MS).toISOString()
  // [TENANT] Consulta sempre escopada pelo tenant e projeto da sessão; omite contas inativas.
  const users = await persistence.presence.listOnline(userPersistenceContext(ctx), projectId, since)
  return c.json({ users })
})
