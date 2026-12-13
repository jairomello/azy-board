import { persistence } from '../persistence/runtime'
import { logger } from './logger'
import { getOtelMeter, isOtelInitialized } from './telemetry'
import { refreshNotificationWorkers } from './notifications/workerLifecycle'

export interface NotificationFlagResolverOptions {
  ttlMs?: number
  now?: () => number
}

export interface NotificationFlagResolver {
  isEnabled(tenantId: string): Promise<boolean>
  invalidate(tenantId: string): void
  clear(): void
}

/**
 * Cache curto por tenant. Em ADVANCED, cada API tem seu cache; a consistência
 * vem do banco e o TTL limita a janela de divergência. Falha de leitura é
 * fail-closed: o módulo é tratado como desabilitado e não expõe dados.
 */
export function createNotificationFlagResolver(
  load: (tenantId: string) => Promise<boolean>,
  options: NotificationFlagResolverOptions = {},
): NotificationFlagResolver {
  const ttlMs = options.ttlMs ?? 30_000
  const now = options.now ?? Date.now
  const cache = new Map<string, { value: boolean; expiresAt: number }>()

  return {
    async isEnabled(tenantId) {
      const cached = cache.get(tenantId)
      const timestamp = now()
      if (cached && cached.expiresAt > timestamp) return cached.value
      try {
        const value = await load(tenantId)
        cache.set(tenantId, { value, expiresAt: timestamp + ttlMs })
        return value
      } catch {
        // Fail-closed: uma leitura com erro não pode expor o módulo.
        cache.set(tenantId, { value: false, expiresAt: timestamp + Math.min(ttlMs, 1_000) })
        return false
      }
    },
    invalidate(tenantId) {
      cache.delete(tenantId)
    },
    clear() {
      cache.clear()
    },
  }
}

const resolver = createNotificationFlagResolver(async tenantId =>
  persistence.notifications.isEnabled({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }),
)

export const isNotificationsEnabled = resolver.isEnabled
export const invalidateNotificationsFlag = resolver.invalidate

let flagChangeCounter: import('@opentelemetry/api').Counter | null = null

async function recordFlagChange(enabled: boolean): Promise<void> {
  if (!isOtelInitialized()) return
  if (!flagChangeCounter) {
    const meter = await getOtelMeter('azyboard-notifications')
    if (!meter) return
    flagChangeCounter = meter.createCounter('notifications.flag.changes', { description: 'Alterações do feature flag de notificações por tenant' })
  }
  flagChangeCounter.add(1, { enabled: String(enabled) })
}

export interface SetNotificationsEnabledInput {
  tenantId: string
  enabled: boolean
  actorUserId?: string | null
}

export async function setNotificationsEnabled(input: SetNotificationsEnabledInput): Promise<void> {
  await persistence.notifications.saveTenantSettings(
    { tenantId: input.tenantId, actorUserId: input.actorUserId ?? null, actorKind: input.actorUserId ? 'USER' : 'SYSTEM' },
    { enabled: input.enabled },
  )
  resolver.invalidate(input.tenantId)
  // Auditoria operacional: sem segredo, apenas tenant, ator e estado.
  logger.info('notificações: feature flag alterado', {
    tenantId: input.tenantId, actorUserId: input.actorUserId ?? null, enabled: input.enabled,
  })
  await recordFlagChange(input.enabled)
  // Habilitação inicia os jobs; desabilitação (do último tenant ativo) os para.
  await refreshNotificationWorkers()
}

/** Apenas para testes que precisam começar com cache limpo. */
export function clearNotificationsFlagCache(): void {
  resolver.clear()
}
