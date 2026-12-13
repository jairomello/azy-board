import type { DigestUserRecord } from '../../persistence/models'
import type { TenantNotificationSettingsRecord } from '../../persistence/models'
import { isProjectEligibleForNotifications } from '@azy-board/domain'
import { persistence } from '../../persistence/runtime'
import { recordDigestSent } from './observability'
import { logger } from '../logger'
import type { EmailProvider } from './emailProvider'
import { publicBaseUrl } from './templates'

const DAY_MS = 86_400_000
const MAX_DIGEST_ITEMS = 50

interface DigestItem {
  id: string
  title: string
  body: string
  projectId: string | null
  itemId: string | null
  linkUrl: string | null
  createdAt: string
}

function localParts(now: Date, timezone: string): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(now)
  const value = (type: string) => parts.find(part => part.type === type)?.value ?? '00'
  const hour = Number(value('hour')) % 24
  return { date: `${value('year')}-${value('month')}-${value('day')}`, minutes: hour * 60 + Number(value('minute')) }
}

function digestCopy(language: string, date: string): { subject: string; intro: string; footer: string; open: string } {
  if (language === 'en') {
    return { subject: `Your Azy Board daily digest — ${date}`, intro: 'Here is what happened in your projects today.', footer: 'You receive this digest because digest notifications are enabled for some events.', open: 'Open Azy Board' }
  }
  if (language === 'es') {
    return { subject: `Tu resumen diario de Azy Board — ${date}`, intro: 'Esto es lo que pasó en tus proyectos hoy.', footer: 'Recibes este boletín porque algunas notificaciones están configuradas como boletín.', open: 'Abrir Azy Board' }
  }
  return { subject: `Seu resumo diário do Azy Board — ${date}`, intro: 'Aqui está o que aconteceu nos seus projetos hoje.', footer: 'Você recebe este boletim porque alguns itens estão configurados como boletim diário.', open: 'Abrir Azy Board' }
}

function buildDigestEmail(user: DigestUserRecord, items: DigestItem[], date: string) {
  const copy = digestCopy(user.language, date)
  const visible = items.slice(0, MAX_DIGEST_ITEMS)
  const groups = new Map<string, DigestItem[]>()
  for (const item of visible) {
    const key = item.projectId ?? 'outros'
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  const base = publicBaseUrl()
  const textLines: string[] = [copy.intro, '']
  for (const [projectId, group] of groups) {
    textLines.push(projectId === 'outros' ? 'Outros' : `Projeto ${projectId}`)
    for (const item of group) textLines.push(`- ${item.title}: ${item.body}`)
    textLines.push('')
  }
  if (items.length > visible.length) textLines.push(`... e mais ${items.length - visible.length} notificações no painel.`)
  textLines.push(`${copy.open}: ${base}/notifications`, '', copy.footer)
  const htmlGroups = [...groups.entries()].map(([projectId, group]) => `<h3 style="font-size:14px;margin:18px 0 8px">${projectId === 'outros' ? 'Outros' : `Projeto ${projectId}`}</h3><ul style="margin:0;padding-left:18px">${group.map(item => `<li style="margin-bottom:6px"><strong>${escapeHtml(item.title)}</strong><br/><span style="color:#475569">${escapeHtml(item.body)}</span></li>`).join('')}</ul>`).join('')
  return {
    to: user.email,
    subject: copy.subject,
    text: textLines.join('\n').slice(0, 20_000),
    html: `<div style="font-family:Arial,sans-serif;line-height:1.5;color:#0f172a;max-width:640px"><h2>${escapeHtml(copy.subject)}</h2><p>${escapeHtml(copy.intro)}</p>${htmlGroups}<p style="margin-top:20px"><a href="${escapeHtml(base)}/notifications" style="background:#0f766e;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">${escapeHtml(copy.open)}</a></p><p style="font-size:12px;color:#64748b">${escapeHtml(copy.footer)}</p></div>`,
    headers: { 'List-Unsubscribe': `<${base}/account>` },
  }
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

export interface DigestResult { sent: number; empty: number; failed: number; skipped: number }

export interface DigestOptions {
  /** Provedor fixo (testes). */
  provider?: EmailProvider
  /** Provedor resolvido por tenant nos jobs em background. */
  providerForTenant?: (tenantId: string) => Promise<EmailProvider | null>
  now?: Date
}

export async function runNotificationDigestRound(options: DigestOptions): Promise<DigestResult> {
  const now = options.now ?? new Date()
  const nowIso = now.toISOString()
  const result: DigestResult = { sent: 0, empty: 0, failed: 0, skipped: 0 }
  const tenants = await persistence.notifications.listEnabledTenants()

  for (const tenant of tenants) {
    let settings: TenantNotificationSettingsRecord | null = null
    try {
      settings = await persistence.notifications.getTenantSettings({ tenantId: tenant.tenantId, actorUserId: null, actorKind: 'SYSTEM' })
    } catch {
      continue
    }
    if (!settings?.enabled) continue
    const provider = options.providerForTenant
      ? await options.providerForTenant(tenant.tenantId)
      : options.provider
    if (!provider) { result.skipped += 1; continue }
    const users = await persistence.notificationDigest.listDigestUsers(tenant.tenantId)
    for (const user of users) {
      const local = localParts(now, user.timezone || settings.timezone)
      if (local.minutes < settings.digestTimeMinutes) { result.skipped += 1; continue }
      const runId = await persistence.notificationDigest.claimRun(tenant.tenantId, user.userId, local.date, nowIso)
      if (!runId) { result.skipped += 1; continue }
      try {
        const since = (await persistence.notificationDigest.lastDigestAt(tenant.tenantId, user.userId)) ?? new Date(now.getTime() - DAY_MS).toISOString()
        const items = (await persistence.notificationDigest.listDigestNotifications(tenant.tenantId, user.userId, since, nowIso))
          .filter(item => item.projectId === null || isProjectEligibleForNotifications({ isArchived: item.projectArchived === true }))
        if (!items.length) {
          await persistence.notificationDigest.markRunEmpty(tenant.tenantId, runId, nowIso)
          result.empty += 1
          continue
        }
        await provider.send(buildDigestEmail(user, items, local.date))
        await persistence.notificationDigest.markRunSent(tenant.tenantId, runId, items.length, nowIso)
        result.sent += 1
        void recordDigestSent(tenant.tenantId, 1)
      } catch (error) {
        result.failed += 1
        await persistence.notificationDigest.markRunFailed(tenant.tenantId, runId, error instanceof Error ? error.message : String(error), nowIso)
        logger.error('notificações: falha no boletim diário', { tenantId: tenant.tenantId, userId: user.userId, error: error instanceof Error ? error.message : String(error) })
      }
    }
  }
  return result
}

export function startNotificationDigestDispatcher(options: DigestOptions & { intervalMs?: number }) {
  let running = false
  const timer = setInterval(() => {
    if (running) return
    running = true
    void runNotificationDigestRound(options).finally(() => { running = false })
  }, options.intervalMs ?? 60_000)
  timer.unref?.()
  return { stop: () => clearInterval(timer) }
}
