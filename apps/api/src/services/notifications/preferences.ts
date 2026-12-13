import { NOTIFICATION_CATALOG, notificationCatalogByGroup, resolveNotificationPreference, isNotificationEmailTiming, isNotificationEventKey, type NotificationEmailTiming } from '@azy-board/domain'
import type { PersistenceContext } from '../../persistence/models'
import { persistence } from '../../persistence/runtime'

export interface NotificationPreferencesInput {
  items?: Array<{ eventKey: string; enabled: boolean; emailEnabled: boolean; emailTiming: NotificationEmailTiming }>
  timezone?: string
}

function isValidTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format()
    return true
  } catch {
    return false
  }
}

export async function getNotificationPreferences(context: PersistenceContext) {
  const [settings, overrides, userRows, userTimezone] = await Promise.all([
    persistence.notifications.getTenantSettings(context),
    persistence.notificationExpansion.listCatalogOverrides(context.tenantId),
    persistence.notificationPreferences.getUserPreferences(context.tenantId, context.actorUserId ?? ''),
    persistence.notificationPreferences.getUserTimezone(context.tenantId, context.actorUserId ?? ''),
  ])
  const overrideMap = new Map(overrides.map(row => [row.eventKey, row]))
  const userMap = new Map(userRows.map(row => [row.eventKey, row]))
  const groups = notificationCatalogByGroup().map(group => ({
    id: group.id,
    label: group.label,
    items: group.items.filter(item => {
      const override = overrideMap.get(item.key)
      // Item desabilitado pelo administrador deixa de ser configurável.
      return !override || override.enabled
    }).map(item => {
      const override = overrideMap.get(item.key)
      const preference = resolveNotificationPreference(item, override, userMap.get(item.key))
      return {
        key: item.key,
        label: item.label,
        description: item.description,
        mandatory: preference.mandatory,
        enabled: preference.enabled,
        emailEnabled: preference.emailEnabled,
        emailTiming: preference.emailTiming,
        defaultEnabled: item.defaultEnabled,
        defaultEmailEnabled: item.defaultEmailEnabled,
        defaultEmailTiming: item.defaultEmailTiming,
      }
    }),
  }))
  return {
    groups,
    timezone: userTimezone ?? settings?.timezone ?? 'America/Sao_Paulo',
    retentionDays: settings?.retentionDays ?? 90,
  }
}

export async function updateNotificationPreferences(context: PersistenceContext, input: NotificationPreferencesInput) {
  const userId = context.actorUserId
  if (!userId) throw new Error('NOTIFICATION_PREFERENCES_USER_REQUIRED')
  const settings = await persistence.notifications.getTenantSettings(context)
  const overrides = new Map((await persistence.notificationExpansion.listCatalogOverrides(context.tenantId)).map(row => [row.eventKey, row]))

  for (const item of input.items ?? []) {
    if (!isNotificationEventKey(item.eventKey)) throw new Error('NOTIFICATION_EVENT_UNKNOWN')
    if (!isNotificationEmailTiming(item.emailTiming)) throw new Error('NOTIFICATION_TIMING_INVALID')
    const catalog = NOTIFICATION_CATALOG.find(entry => entry.key === item.eventKey)
    if (!catalog) throw new Error('NOTIFICATION_EVENT_UNKNOWN')
    const mandatory = overrides.get(item.eventKey)?.mandatory ?? false
    await persistence.notificationPreferences.saveUserPreference(context.tenantId, userId, item.eventKey, {
      enabled: mandatory ? true : Boolean(item.enabled),
      emailEnabled: Boolean(item.emailEnabled),
      emailTiming: item.emailTiming,
    })
  }

  if (input.timezone) {
    if (!isValidTimezone(input.timezone)) throw new Error('NOTIFICATION_TIMEZONE_INVALID')
    await persistence.notificationPreferences.saveUserTimezone(context.tenantId, userId, input.timezone)
  } else if (!settings?.timezone) {
    // mantém o fuso atual
  }

  return getNotificationPreferences(context)
}

export async function resetNotificationPreferences(context: PersistenceContext) {
  const userId = context.actorUserId
  if (!userId) throw new Error('NOTIFICATION_PREFERENCES_USER_REQUIRED')
  await persistence.notificationPreferences.deleteUserPreferences(context.tenantId, userId)
  const settings = await persistence.notifications.getTenantSettings(context)
  if (settings?.timezone) {
    await persistence.notificationPreferences.saveUserTimezone(context.tenantId, userId, settings.timezone)
  }
  return getNotificationPreferences(context)
}
