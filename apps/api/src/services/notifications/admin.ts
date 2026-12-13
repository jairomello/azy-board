import {
  NOTIFICATION_CATALOG,
  NOTIFICATION_CATALOG_VERSION,
  notificationCatalogByGroup,
  isNotificationEventKey,
} from '@azy-board/domain'
import type { PersistenceContext, TenantNotificationSettingsRecord } from '../../persistence/models'
import { persistence } from '../../persistence/runtime'
import { logger } from '../logger'

export const NOTIFICATION_SETTING_DEFAULTS = {
  queueIntervalMinutes: 5,
  maxAttempts: 5,
  batchSize: 50,
  businessDays: '1,2,3,4,5',
  businessStartMinutes: 480,
  businessEndMinutes: 1080,
  digestTimeMinutes: 1080,
  retentionDays: 90,
  purgeIntervalHours: 24,
  timezone: 'America/Sao_Paulo',
  digestItemLimit: 50,
} as const

export class NotificationAdminError extends Error {
  readonly code: string
  constructor(code: string, message = code) {
    super(message)
    this.name = 'NotificationAdminError'
    this.code = code
  }
}

export interface CatalogUpdateInput {
  items: Array<{ eventKey: string; enabled: boolean; mandatory: boolean }>
}

export async function getCatalogAdmin(context: PersistenceContext) {
  const overrides = new Map(
    (await persistence.notificationExpansion.listCatalogOverrides(context.tenantId)).map(row => [row.eventKey, row]),
  )
  return {
    version: NOTIFICATION_CATALOG_VERSION,
    groups: notificationCatalogByGroup().map(group => ({
      id: group.id,
      label: group.label,
      items: group.items.map(item => {
        const override = overrides.get(item.key)
        return {
          key: item.key,
          label: item.label,
          description: item.description,
          supportsEmail: item.supportsEmail,
          appRequired: item.appRequired === true,
          recommendedMandatory: item.recommendedMandatory === true,
          enabled: override?.enabled ?? item.defaultEnabled,
          mandatory: item.appRequired === true ? true : override?.mandatory ?? false,
          defaultEnabled: item.defaultEnabled,
          defaultEmailEnabled: item.defaultEmailEnabled,
          defaultEmailTiming: item.defaultEmailTiming,
        }
      }),
    })),
  }
}

export async function updateCatalogAdmin(context: PersistenceContext, input: CatalogUpdateInput): Promise<void> {
  if (!input.items.length) throw new NotificationAdminError('CATALOG_EMPTY')
  const seen = new Set<string>()
  const entries = input.items.map(entry => {
    if (!isNotificationEventKey(entry.eventKey)) throw new NotificationAdminError('CATALOG_EVENT_UNKNOWN')
    if (seen.has(entry.eventKey)) throw new NotificationAdminError('CATALOG_EVENT_DUPLICATED')
    seen.add(entry.eventKey)
    const catalog = NOTIFICATION_CATALOG.find(item => item.key === entry.eventKey)
    if (!catalog) throw new NotificationAdminError('CATALOG_EVENT_UNKNOWN')
    // Itens exigidos pela aplicação não podem ser desabilitados e permanecem obrigatórios.
    if (catalog.appRequired && (!entry.enabled || !entry.mandatory)) throw new NotificationAdminError('CATALOG_ITEM_REQUIRED')
    return {
      eventKey: catalog.key,
      enabled: entry.enabled,
      mandatory: catalog.appRequired ? true : entry.mandatory,
      defaultEnabled: catalog.defaultEnabled,
      defaultEmailEnabled: catalog.defaultEmailEnabled,
      defaultEmailTiming: catalog.defaultEmailTiming,
    }
  })
  await persistence.notificationExpansion.saveCatalogOverrides(context, entries)
  logger.info('notificações: catálogo administrativo alterado', {
    tenantId: context.tenantId, actorUserId: context.actorUserId ?? null, items: entries.length,
  })
}

export interface OperationalSettingsUpdate {
  queueIntervalMinutes?: number
  maxAttempts?: number
  batchSize?: number
  businessDays?: string
  businessStartMinutes?: number
  businessEndMinutes?: number
  digestTimeMinutes?: number
  retentionDays?: number
  purgeIntervalHours?: number
  timezone?: string
  digestItemLimit?: number
}

function isValidTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format()
    return true
  } catch {
    return false
  }
}

function normalizeBusinessDays(value: string): string {
  const days = [...new Set(value.split(',').map(part => Number(part.trim())).filter(day => Number.isInteger(day) && day >= 1 && day <= 7))]
  return [...days].sort((a, b) => a - b).join(',')
}

/** Valida os parâmetros e devolve o patch normalizado ou o primeiro erro. */
export function validateOperationalSettings(input: OperationalSettingsUpdate): { ok: true; patch: OperationalSettingsUpdate } | { ok: false; code: string } {
  const ranges: Array<[keyof OperationalSettingsUpdate, number, number]> = [
    ['queueIntervalMinutes', 1, 1440],
    ['maxAttempts', 1, 20],
    ['batchSize', 1, 500],
    ['businessStartMinutes', 0, 1439],
    ['businessEndMinutes', 0, 1439],
    ['digestTimeMinutes', 0, 1439],
    ['retentionDays', 1, 3650],
    ['purgeIntervalHours', 1, 168],
    ['digestItemLimit', 10, 200],
  ]
  const patch: OperationalSettingsUpdate = {}
  for (const [key, min, max] of ranges) {
    const value = input[key]
    if (value === undefined) continue
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || !Number.isInteger(value)) {
      return { ok: false, code: `SETTINGS_${String(key).replace(/[A-Z]/g, letter => `_${letter}`).toUpperCase()}_INVALID` }
    }
    ;(patch as Record<string, number>)[key] = value
  }
  if (input.businessDays !== undefined) {
    const normalized = normalizeBusinessDays(input.businessDays)
    if (!normalized) return { ok: false, code: 'SETTINGS_BUSINESS_DAYS_INVALID' }
    patch.businessDays = normalized
  }
  if (input.timezone !== undefined) {
    if (!isValidTimezone(input.timezone)) return { ok: false, code: 'SETTINGS_TIMEZONE_INVALID' }
    patch.timezone = input.timezone
  }
  const start = patch.businessStartMinutes
  const end = patch.businessEndMinutes
  if (start !== undefined && end !== undefined && end <= start) return { ok: false, code: 'SETTINGS_BUSINESS_WINDOW_INVALID' }
  return { ok: true, patch }
}

export function getOperationalSettings(settings: TenantNotificationSettingsRecord | null) {
  return {
    enabled: settings?.enabled ?? false,
    queueIntervalMinutes: settings?.queueIntervalMinutes ?? NOTIFICATION_SETTING_DEFAULTS.queueIntervalMinutes,
    maxAttempts: settings?.maxAttempts ?? NOTIFICATION_SETTING_DEFAULTS.maxAttempts,
    batchSize: settings?.batchSize ?? NOTIFICATION_SETTING_DEFAULTS.batchSize,
    businessDays: settings?.businessDays ?? NOTIFICATION_SETTING_DEFAULTS.businessDays,
    businessStartMinutes: settings?.businessStartMinutes ?? NOTIFICATION_SETTING_DEFAULTS.businessStartMinutes,
    businessEndMinutes: settings?.businessEndMinutes ?? NOTIFICATION_SETTING_DEFAULTS.businessEndMinutes,
    digestTimeMinutes: settings?.digestTimeMinutes ?? NOTIFICATION_SETTING_DEFAULTS.digestTimeMinutes,
    retentionDays: settings?.retentionDays ?? NOTIFICATION_SETTING_DEFAULTS.retentionDays,
    purgeIntervalHours: settings?.purgeIntervalHours ?? NOTIFICATION_SETTING_DEFAULTS.purgeIntervalHours,
    timezone: settings?.timezone ?? NOTIFICATION_SETTING_DEFAULTS.timezone,
    digestItemLimit: settings?.digestItemLimit ?? NOTIFICATION_SETTING_DEFAULTS.digestItemLimit,
    lastPurgeAt: settings?.lastPurgeAt ?? null,
    lastPurgeRemoved: settings?.lastPurgeRemoved ?? 0,
  }
}

export async function updateOperationalSettings(context: PersistenceContext, input: OperationalSettingsUpdate) {
  const validation = validateOperationalSettings(input)
  if (!validation.ok) throw new NotificationAdminError(validation.code)
  const saved = await persistence.notifications.saveTenantSettings(context, validation.patch)
  logger.info('notificações: parâmetros operacionais alterados', {
    tenantId: context.tenantId, actorUserId: context.actorUserId ?? null, fields: Object.keys(validation.patch),
  })
  return getOperationalSettings(saved)
}
