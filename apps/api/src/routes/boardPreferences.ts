// Change concluidas-recentes — preferências do Board do usuário da sessão em um
// projeto (hoje: ordem e período da coluna de concluídas). Salvas no servidor para
// seguirem o usuário em qualquer navegador.
import { Hono } from 'hono'
import type { RequestContext } from '@azy-board/api-contracts'
import { parseBoardPreferences } from '@azy-board/domain'
import type { HonoEnv } from '../types/hono'
import { authMiddleware, requireRole } from '../middleware/auth'
import { boardPreferencesSchema, parseJson } from '../validation'
import { persistence } from '../persistence/runtime'
import { userPersistenceContext } from '../persistence/context'

export const boardPreferencesRouter = new Hono<HonoEnv>()
boardPreferencesRouter.use('*', authMiddleware)

// GET /projects/:projectId/board-preferences — preferência do próprio usuário.
boardPreferencesRouter.get('/', requireRole('VIEWER'), async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const projectId = c.req.param('projectId')!
  // [TENANT] Alvo derivado só da sessão (anti-IDOR): não há userId no caminho.
  const stored = await persistence.identity.getProjectPreferences(userPersistenceContext(ctx), ctx.userId, projectId)
  return c.json(parseBoardPreferences(stored))
})

// PUT /projects/:projectId/board-preferences — grava (merge por chave) e devolve o estado.
boardPreferencesRouter.put('/', requireRole('VIEWER'), async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const projectId = c.req.param('projectId')!
  const parsed = await parseJson(c, boardPreferencesSchema)
  if (!parsed.ok) return parsed.response
  const stored = await persistence.identity.mergeProjectPreferences(userPersistenceContext(ctx), ctx.userId, projectId, parsed.data)
  return c.json(parseBoardPreferences(stored))
})
