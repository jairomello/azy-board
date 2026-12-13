import type { PersistenceContext } from '../../persistence/models'
import { persistence } from '../../persistence/runtime'
import { logger } from '../logger'

export class ProjectFilterError extends Error {
  readonly code: string
  constructor(code: string) {
    super(code)
    this.name = 'ProjectFilterError'
    this.code = code
  }
}

export async function listProjectFilters(context: PersistenceContext, input: { page: number; limit: number }) {
  if (!context.actorUserId) throw new ProjectFilterError('PROJECT_FILTER_USER_REQUIRED')
  const page = Math.max(1, Math.trunc(input.page) || 1)
  const limit = Math.min(50, Math.max(1, Math.trunc(input.limit) || 20))
  const offset = (page - 1) * limit
  const result = await persistence.notificationProjectFilters.listEligibleProjects(context.tenantId, context.actorUserId, { limit, offset })
  return {
    data: result.items,
    page,
    limit,
    total: result.total,
    hasMore: offset + result.items.length < result.total,
  }
}

export async function setProjectFilter(context: PersistenceContext, projectId: string, enabled: boolean) {
  if (!context.actorUserId) throw new ProjectFilterError('PROJECT_FILTER_USER_REQUIRED')
  if (!(await persistence.notificationProjectFilters.isEligibleProject(context.tenantId, context.actorUserId, projectId))) {
    throw new ProjectFilterError('PROJECT_FILTER_NOT_FOUND')
  }
  await persistence.notificationProjectFilters.setExcluded(context, projectId, !enabled)
  logger.info('notificações: filtro de projeto alterado', {
    tenantId: context.tenantId, userId: context.actorUserId, projectId, enabled,
  })
  return { projectId, enabled }
}
