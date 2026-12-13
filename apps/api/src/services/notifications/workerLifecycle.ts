import { persistence } from '../../persistence/runtime'
import { logger } from '../logger'
import { startNotificationDispatcher } from './dispatcher'
import { startNotificationDigestDispatcher } from './digest'
import { startDueScanner } from './dueScanner'
import { getActiveEmailProvider } from './emailSettings'
import { startNotificationPurge } from './purge'
import { startInvitationEmailDispatcher } from './invitations'
import { startNotificationExpansionWorker } from './expansion'

interface WorkerHandle { stop(): void }

let handles: WorkerHandle[] = []

function startAll(): void {
  const providerForTenant = getActiveEmailProvider
  handles = [
    startNotificationExpansionWorker(),
    startNotificationDispatcher({ providerForTenant }),
    startNotificationDigestDispatcher({ providerForTenant }),
    startInvitationEmailDispatcher({ providerForTenant }),
    startDueScanner(),
    startNotificationPurge(),
  ]
  logger.info('notificações: workers iniciados', { workers: handles.length })
}

/**
 * Ajusta os jobs do módulo ao estado atual dos tenants. Roda no boot e no
 * toggle do flag: com pelo menos um tenant habilitado os timers existem; sem
 * nenhum, nenhum job é iniciado. Cada rodada ainda revalida o flag do tenant,
 * então desabilitar um tenant específico interrompe envios sem afetar os demais.
 */
export async function refreshNotificationWorkers(): Promise<boolean> {
  const enabled = await persistence.notifications.listEnabledTenants()
  if (enabled.length > 0 && handles.length === 0) startAll()
  else if (enabled.length === 0 && handles.length > 0) stopNotificationWorkers()
  return handles.length > 0
}

/** Encerra os timers; rodadas em andamento terminam sozinhas (guard `running`). */
export function stopNotificationWorkers(): void {
  for (const handle of handles) handle.stop()
  handles = []
}

export function areNotificationWorkersRunning(): boolean {
  return handles.length > 0
}
