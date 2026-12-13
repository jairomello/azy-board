import { persistence } from '../../persistence/runtime'
import { logger } from '../logger'

const DAY_MS = 86_400_000

function dueEnd(dueDate: string): number {
  // Itens usam data (YYYY-MM-DD) ou ISO completo; data pura vence no fim do dia UTC.
  return Date.parse(dueDate.length === 10 ? `${dueDate}T23:59:59.999Z` : dueDate)
}

/**
 * Varre cards folha com prazo e emite eventos determinísticos `due_soon` (≤24h)
 * e `overdue`. A chave inclui item + prazo + tipo, então rodadas repetidas não
 * duplicam e alterar o prazo permite um novo aviso.
 */
export async function scanDueNotifications(now = new Date()): Promise<{ emitted: number }> {
  const tenants = await persistence.notifications.listEnabledTenants()
  const nowMs = now.getTime()
  const nowIso = now.toISOString()
  const horizon = new Date(nowMs + DAY_MS).toISOString().slice(0, 10)
  let emitted = 0

  for (const tenant of tenants) {
    const items = await persistence.notificationExpansion.listDueItems(tenant.tenantId, horizon)
    for (const item of items) {
      const due = dueEnd(item.dueDate)
      if (!Number.isFinite(due)) continue
      const kind = due < nowMs ? 'overdue' : 'due_soon'
      if (kind === 'due_soon' && due > nowMs + DAY_MS) continue
      await persistence.notificationEvents.append(
        { tenantId: tenant.tenantId, actorUserId: null, actorKind: 'SYSTEM' },
        {
          projectId: item.projectId,
          eventKey: kind === 'overdue' ? 'card.overdue' : 'card.due_soon',
          actorId: null,
          actorKind: 'SYSTEM',
          itemId: item.id,
          itemTitleSnapshot: item.title,
          payload: { dueDate: item.dueDate, assigneeId: item.assigneeId },
          occurredAt: nowIso,
          idempotencyKey: `due:${item.id}:${item.dueDate}:${kind}`,
        },
      )
      emitted += 1
    }
  }
  return { emitted }
}


/** Runner do scanner de prazos; default horário (o job é idempotente por chave). */
export function startDueScanner(options: { intervalMs?: number } = {}) {
  let running = false
  const timer = setInterval(() => {
    if (running) return
    running = true
    void scanDueNotifications()
      .catch(error => {
        logger.error('notificações: scanner de prazos falhou', { error: error instanceof Error ? error.message : String(error) })
      })
      .finally(() => { running = false })
  }, options.intervalMs ?? 60 * 60_000)
  timer.unref?.()
  return { stop: () => clearInterval(timer) }
}
