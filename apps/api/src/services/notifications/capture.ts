import type { PersistenceContext } from '../../persistence/models'
import type { NotificationEventInput, NotificationEventRecord } from '../../persistence/models'
import { persistence } from '../../persistence/runtime'

/**
 * Captura o evento na transação corrente. Chamadas repetidas com a mesma
 * idempotency_key devolvem o mesmo registro, sem duplicar notificações.
 * A expansão de destinatários é assíncrona (ver notificationExpansion).
 */
export async function captureNotificationEvent(
  context: PersistenceContext,
  input: NotificationEventInput,
): Promise<NotificationEventRecord> {
  return persistence.notificationEvents.append(context, input)
}
