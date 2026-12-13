import type { MiddlewareHandler } from 'hono'
import type { HonoEnv } from '../types/hono'

/**
 * Gate das rotas do módulo. Deve rodar depois do authMiddleware (que resolve o
 * flag por tenant). Com o módulo desabilitado a rota responde como inexistente,
 * sem executar query de negócio nem revelar a existência do recurso.
 */
export const requireNotificationsEnabled: MiddlewareHandler<HonoEnv> = async (c, next) => {
  if (c.get('notificationsEnabled') !== true) {
    return c.json({ error: 'Recurso não encontrado', code: 'NOT_FOUND', retryable: false }, 404)
  }
  await next()
}
