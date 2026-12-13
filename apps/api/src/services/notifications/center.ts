import { DEFAULT_NOTIFICATION_SETTINGS } from '@azy-board/domain'
import type { NotificationListQuery, NotificationPage, NotificationRecord, PersistenceContext } from '../../persistence/models'
import { persistence } from '../../persistence/runtime'
import { sanitizeNotificationRecord } from './sanitize'

const DAY_MS = 86_400_000

export async function notificationRetentionDays(context: PersistenceContext): Promise<number> {
  const settings = await persistence.notifications.getTenantSettings(context)
  return settings?.retentionDays ?? DEFAULT_NOTIFICATION_SETTINGS.retentionDays
}

export async function notificationRetentionCutoff(context: PersistenceContext, now = new Date()): Promise<string> {
  const days = await notificationRetentionDays(context)
  return new Date(now.getTime() - days * DAY_MS).toISOString()
}

export async function listNotifications(
  context: PersistenceContext,
  query: Omit<NotificationListQuery, 'retentionCutoff' | 'nowIso'>,
): Promise<NotificationPage> {
  const now = new Date()
  const nowIso = now.toISOString()
  const retentionCutoff = await notificationRetentionCutoff(context, now)
  const page = await persistence.notificationCenter.list(context, { ...query, nowIso, retentionCutoff })
  return { ...page, items: page.items.map(sanitizeNotificationRecord) }
}

export async function getNotification(context: PersistenceContext, notificationId: string): Promise<NotificationRecord | null> {
  const record = await persistence.notificationCenter.get(context, notificationId, new Date().toISOString())
  return record ? sanitizeNotificationRecord(record) : null
}

export async function countUnreadNotifications(context: PersistenceContext): Promise<number> {
  const now = new Date()
  return persistence.notificationCenter.countUnread(context, now.toISOString(), await notificationRetentionCutoff(context, now))
}

export async function markNotificationRead(context: PersistenceContext, notificationId: string): Promise<boolean> {
  const existing = await getNotification(context, notificationId)
  if (!existing) return false
  if (existing.readAt) return true
  await persistence.notificationCenter.markRead(context, notificationId, new Date().toISOString())
  return true
}

export async function markAllNotificationsRead(context: PersistenceContext): Promise<number> {
  const now = new Date()
  return persistence.notificationCenter.markAllRead(context, now.toISOString(), now.toISOString(), await notificationRetentionCutoff(context, now))
}
