/**
 * [TEST-ONLY] Prova que um evento novo em projeto arquivado não gera notificação.
 * Uso: SMOKE_ADMIN_EMAIL=... SMOKE_PROJECT_ID=... bun run --cwd apps/api src/scripts/seed-notification-archived-project.ts
 */
import { bootstrapRuntime, closeRuntime, persistence } from '../persistence/runtime'
import { expandPendingNotificationEvents } from '../services/notifications/expansion'

if (process.env.NODE_ENV === 'production') throw new Error('Seed de projeto arquivado não pode rodar em produção.')
const adminEmail = process.env.SMOKE_ADMIN_EMAIL?.trim().toLowerCase()
const projectId = process.env.SMOKE_PROJECT_ID?.trim()
if (!adminEmail || !projectId) throw new Error('SMOKE_ADMIN_EMAIL e SMOKE_PROJECT_ID são obrigatórios.')

await bootstrapRuntime()
try {
  const user = await persistence.identity.findUserByCanonicalEmail(adminEmail)
  if (!user) throw new Error('Usuário administrador do smoke não encontrado.')
  const state = await persistence.notificationExpansion.getProjectNotificationState(user.tenantId, projectId)
  if (!state?.isArchived) throw new Error('O projeto do smoke não está arquivado.')

  await persistence.notificationEvents.append(
    { tenantId: user.tenantId, actorUserId: null, actorKind: 'SYSTEM' },
    {
      projectId, eventKey: 'sprint.started', actorId: null, actorKind: 'SYSTEM',
      itemId: null, itemTitleSnapshot: null, payload: { sprintName: 'Smoke arquivado' },
      occurredAt: new Date().toISOString(), idempotencyKey: `smoke-archived:${projectId}:${Date.now()}`,
    },
  )
  await expandPendingNotificationEvents()

  const now = new Date()
  const page = await persistence.notificationCenter.list(
    { tenantId: user.tenantId, actorUserId: user.id, actorKind: 'USER', globalGroup: null },
    {
      unread: false, projectId, cursor: null, limit: 100,
      nowIso: now.toISOString(),
      retentionCutoff: new Date(now.getTime() - 90 * 86_400_000).toISOString(),
    },
  )
  if (page.items.length > 0) throw new Error('Evento de projeto arquivado gerou notificação.')
  console.log('Projeto arquivado ignorado pela expansão, sem notificação.')
} finally {
  await closeRuntime()
}
