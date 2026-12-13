import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AppShell } from '../components/AppShell'
import { useAuth } from '../contexts/AuthContext'
import { api } from '../lib/api'
import { canAccessAdmin } from '../permissions'

interface CatalogItem {
  key: string
  label: string
  description: string
  enabled: boolean
  mandatory: boolean
  appRequired: boolean
  supportsEmail: boolean
}
interface CatalogGroup { id: string; label: string; items: CatalogItem[] }
interface Settings {
  queueIntervalMinutes: number
  maxAttempts: number
  batchSize: number
  businessDays: string
  businessStartMinutes: number
  businessEndMinutes: number
  digestTimeMinutes: number
  retentionDays: number
  purgeIntervalHours: number
  timezone: string
  digestItemLimit: number
  lastPurgeAt: string | null
  lastPurgeRemoved: number
}
interface EmailConfig {
  provider: 'SMTP' | 'MICROSOFT_GRAPH' | null
  enabled: boolean
  fromAddress: string | null
  fromName: string | null
  replyTo: string | null
  smtpHost: string | null
  smtpPort: number | null
  smtpSecure: boolean
  smtpUser: string | null
  graphTenantId: string | null
  graphClientId: string | null
  graphSender: string | null
  hasSecret: boolean
  validationStatus: 'UNVALIDATED' | 'VALID' | 'INVALID'
  lastTestedAt: string | null
  pausedAt: string | null
  pauseReason: string | null
}
interface Incident {
  id: string
  kind: string
  status: 'OPEN' | 'RESOLVED'
  consecutiveFailures: number
  causeCode: string | null
  openedAt: string
  resolvedAt: string | null
  lastAlertAt: string | null
}
interface DeadLetter { id: string; userId: string; attempts: number; lastErrorCode: string | null; updatedAt: string }
interface StatusResponse {
  enabled: boolean
  settings: Settings
  email: EmailConfig
  queue: { pending: number; sending: number; oldestAgeSeconds: number; deadLetters: number }
  deadLetters: DeadLetter[]
  incidents: Incident[]
  workersRunning: boolean
}

function minutesToTime(value: number): string {
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
}
function timeToMinutes(value: string): number {
  const [hours, minutes] = value.split(':').map(Number)
  return (Number.isFinite(hours) ? hours! : 0) * 60 + (Number.isFinite(minutes) ? minutes! : 0)
}

export default function AdminNotificationsPage() {
  const { t } = useTranslation('common')
  const { user } = useAuth()
  const [status, setStatus] = useState<StatusResponse | null>(null)
  const [groups, setGroups] = useState<CatalogGroup[]>([])
  const [settings, setSettings] = useState<Settings | null>(null)
  const [email, setEmail] = useState<EmailConfig | null>(null)
  const [emailForm, setEmailForm] = useState({
    provider: 'SMTP' as 'SMTP' | 'MICROSOFT_GRAPH', fromAddress: '', fromName: '', replyTo: '',
    smtpHost: '', smtpPort: '587', smtpSecure: 'true', smtpUser: '', graphTenantId: '', graphClientId: '', graphSender: '', secret: '',
  })
  const [testTo, setTestTo] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    const [statusData, catalogData, settingsData, emailData] = await Promise.all([
      api.get<StatusResponse>('/tenant/notifications/status'),
      api.get<{ groups: CatalogGroup[] }>('/tenant/notifications/catalog'),
      api.get<Settings>('/tenant/notifications/settings'),
      api.get<EmailConfig>('/tenant/notifications/email'),
    ])
    setStatus(statusData)
    setGroups(catalogData.groups)
    setSettings(settingsData)
    setEmail(emailData)
    setEmailForm(previous => ({
      ...previous,
      provider: emailData.provider ?? 'SMTP',
      fromAddress: emailData.fromAddress ?? '',
      fromName: emailData.fromName ?? '',
      replyTo: emailData.replyTo ?? '',
      smtpHost: emailData.smtpHost ?? '',
      smtpPort: String(emailData.smtpPort ?? 587),
      smtpSecure: String(emailData.smtpSecure),
      smtpUser: emailData.smtpUser ?? '',
      graphTenantId: emailData.graphTenantId ?? '',
      graphClientId: emailData.graphClientId ?? '',
      graphSender: emailData.graphSender ?? '',
    }))
  }, [])

  useEffect(() => {
    let active = true
    load().catch(() => { if (active) setError(t('adminNotifications.errors.load')) })
    return () => { active = false }
  }, [load, t])

  if (user && !canAccessAdmin(user.globalGroup)) {
    return (
      <AppShell sectionLabel={t('admin')} contextLabel={t('adminNotifications.heading')}>
        <div className="max-w-xl mx-auto py-12">
          <div role="alert" className="rounded-xl border border-border bg-card p-6 text-center">
            <h2 className="text-lg font-semibold text-foreground">{t('adminNotifications.accessDenied')}</h2>
          </div>
        </div>
      </AppShell>
    )
  }

  async function saveSettings() {
    if (!settings) return
    setSaving(true); setError(''); setMessage('')
    try {
      const updated = await api.patch<Settings>('/tenant/notifications/settings', {
        queueIntervalMinutes: Number(settings.queueIntervalMinutes),
        maxAttempts: Number(settings.maxAttempts),
        batchSize: Number(settings.batchSize),
        businessDays: settings.businessDays,
        businessStartMinutes: Number(settings.businessStartMinutes),
        businessEndMinutes: Number(settings.businessEndMinutes),
        digestTimeMinutes: Number(settings.digestTimeMinutes),
        retentionDays: Number(settings.retentionDays),
        purgeIntervalHours: Number(settings.purgeIntervalHours),
        timezone: settings.timezone,
        digestItemLimit: Number(settings.digestItemLimit),
      })
      setSettings(updated)
      setMessage(t('adminNotifications.settings.saveOk'))
      await load()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('adminNotifications.errors.save'))
    } finally { setSaving(false) }
  }

  async function saveCatalog() {
    setSaving(true); setError(''); setMessage('')
    try {
      const items = groups.flatMap(group => group.items.map(item => ({ eventKey: item.key, enabled: item.enabled, mandatory: item.mandatory })))
      const updated = await api.patch<{ groups: CatalogGroup[] }>('/tenant/notifications/catalog', { items })
      setGroups(updated.groups)
      setMessage(t('adminNotifications.catalog.saveOk'))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('adminNotifications.errors.save'))
    } finally { setSaving(false) }
  }

  async function saveEmail() {
    setSaving(true); setError(''); setMessage('')
    try {
      const updated = await api.put<EmailConfig>('/tenant/notifications/email', {
        provider: emailForm.provider,
        fromAddress: emailForm.fromAddress,
        fromName: emailForm.fromName || null,
        replyTo: emailForm.replyTo || null,
        smtpHost: emailForm.smtpHost || null,
        smtpPort: emailForm.smtpPort ? Number(emailForm.smtpPort) : null,
        smtpSecure: emailForm.smtpSecure === 'true',
        smtpUser: emailForm.smtpUser || null,
        graphTenantId: emailForm.graphTenantId || null,
        graphClientId: emailForm.graphClientId || null,
        graphSender: emailForm.graphSender || null,
        ...(emailForm.secret ? { secret: emailForm.secret } : {}),
      })
      setEmail(updated)
      setEmailForm(previous => ({ ...previous, secret: '' }))
      setMessage(t('adminNotifications.email.saveOk'))
      setStatus(previous => previous ? { ...previous, email: updated } : previous)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('adminNotifications.errors.save'))
    } finally { setSaving(false) }
  }

  async function emailAction(path: string, body?: unknown, successKey: 'adminNotifications.email.testOk' | 'adminNotifications.email.sent' = 'adminNotifications.email.testOk') {
    setSaving(true); setError(''); setMessage('')
    try {
      const updated = await api.post<EmailConfig>(`/tenant/notifications/email/${path}`, body ?? {})
      if (updated && typeof updated === 'object' && 'validationStatus' in updated) setEmail(updated)
      setMessage(successKey === 'adminNotifications.email.sent' ? t('adminNotifications.email.sent') : t('adminNotifications.email.testOk'))
      await load()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('adminNotifications.errors.save'))
    } finally { setSaving(false) }
  }

  async function retryDeadLetter(id: string) {
    setError(''); setMessage('')
    try {
      await api.post(`/tenant/notifications/deliveries/${id}/retry`, {})
      setMessage(t('adminNotifications.deadLetters.retryOk'))
      await load()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('adminNotifications.errors.save'))
    }
  }

  async function retryIncident(id: string) {
    setError(''); setMessage('')
    try {
      await api.post(`/tenant/notifications/incidents/${id}/retry`, {})
      setMessage(t('adminNotifications.incidents.retryOk'))
      await load()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('adminNotifications.errors.save'))
    }
  }

  function updateSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
    setSettings(previous => previous ? { ...previous, [key]: value } : previous)
  }

  async function toggleModule() {
    if (!status) return
    if (status.enabled && !window.confirm(t('adminNotifications.status.confirmDisable'))) return
    setSaving(true); setError(''); setMessage('')
    try {
      await api.patch('/tenant/features/notifications', { enabled: !status.enabled })
      await load()
      setMessage(t('adminNotifications.status.toggleOk'))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('adminNotifications.errors.save'))
    } finally { setSaving(false) }
  }

  const emailReady = email?.enabled === true
  return (
    <AppShell sectionLabel={t('admin')} contextLabel={t('adminNotifications.heading')} contentClassName="overflow-y-auto">
      <div className="max-w-5xl mx-auto py-6 sm:py-9 space-y-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">{t('admin')}</p>
          <h2 className="text-2xl font-bold text-foreground mt-1">{t('adminNotifications.heading')}</h2>
          <p className="text-sm text-muted-foreground mt-1">{t('adminNotifications.description')}</p>
        </div>
        {message && <p role="status" className="rounded-lg bg-emerald-50 text-emerald-700 p-3 text-sm">{message}</p>}
        {error && <p role="alert" className="rounded-lg bg-red-50 text-red-700 p-3 text-sm">{error}</p>}

        <section className="rounded-xl border border-border bg-card p-5 space-y-3" aria-labelledby="notif-status-title">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 id="notif-status-title" className="font-semibold text-foreground">{t('adminNotifications.sections.status')}</h3>
            <button type="button" onClick={() => void toggleModule()} disabled={saving} className="rounded-lg border border-input px-3 py-1.5 text-sm font-semibold hover:bg-accent disabled:opacity-60">
              {status?.enabled ? t('adminNotifications.status.disable') : t('adminNotifications.status.enable')}
            </button>
          </div>
          {status && (
            <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <div><dt className="text-muted-foreground">{t('adminNotifications.status.module')}</dt><dd className="font-semibold">{status.enabled ? t('adminNotifications.status.enabled') : t('adminNotifications.status.disabled')}</dd></div>
              <div><dt className="text-muted-foreground">{t('adminNotifications.status.workers')}</dt><dd className="font-semibold">{status.workersRunning ? t('adminNotifications.status.workersOn') : t('adminNotifications.status.workersOff')}</dd></div>
              <div><dt className="text-muted-foreground">{t('adminNotifications.status.email')}</dt><dd className="font-semibold">{emailReady ? t('adminNotifications.status.emailActive') : t('adminNotifications.status.emailInactive')}</dd></div>
              <div><dt className="text-muted-foreground">{t('adminNotifications.status.queue')}</dt><dd className="font-semibold">{status.queue.pending + status.queue.sending} / {status.queue.deadLetters}</dd></div>
              <div><dt className="text-muted-foreground">{t('adminNotifications.status.oldest')}</dt><dd className="font-semibold">{status.queue.oldestAgeSeconds}{'s'}</dd></div>
              <div><dt className="text-muted-foreground">{t('adminNotifications.status.lastPurge')}</dt><dd className="font-semibold">{status.settings.lastPurgeAt ? new Date(status.settings.lastPurgeAt).toLocaleString() : t('adminNotifications.status.never')}</dd></div>
              <div><dt className="text-muted-foreground">{t('adminNotifications.status.incidents')}</dt><dd className="font-semibold">{status.incidents.filter(item => item.status === 'OPEN').length}</dd></div>
            </dl>
          )}
        </section>

        <section className="rounded-xl border border-border bg-card p-5 space-y-3" aria-labelledby="notif-email-title">
          <h3 id="notif-email-title" className="font-semibold text-foreground">{t('adminNotifications.sections.email')}</h3>
          {email && (
            <p className="text-sm text-muted-foreground">
              {t('adminNotifications.email.state', { status: email.enabled ? t('adminNotifications.status.enabled') : t('adminNotifications.status.disabled'), provider: email.provider ?? '—', validation: email.validationStatus })}
              {email.pausedAt && ` · ${t('adminNotifications.email.paused', { reason: email.pauseReason ?? '' })}`}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">{t('adminNotifications.email.provider')}
              <select value={emailForm.provider} onChange={event => setEmailForm({ ...emailForm, provider: event.target.value as 'SMTP' | 'MICROSOFT_GRAPH' })} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2">
                <option value="SMTP">{'SMTP'}</option>
                <option value="MICROSOFT_GRAPH">{'Microsoft Graph'}</option>
              </select>
            </label>
            <label className="text-sm">{t('adminNotifications.email.fromAddress')}
              <input type="email" value={emailForm.fromAddress} onChange={event => setEmailForm({ ...emailForm, fromAddress: event.target.value })} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2" />
            </label>
            <label className="text-sm">{t('adminNotifications.email.fromName')}
              <input value={emailForm.fromName} onChange={event => setEmailForm({ ...emailForm, fromName: event.target.value })} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2" />
            </label>
            <label className="text-sm">{t('adminNotifications.email.replyTo')}
              <input type="email" value={emailForm.replyTo} onChange={event => setEmailForm({ ...emailForm, replyTo: event.target.value })} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2" />
            </label>
            {emailForm.provider === 'SMTP' ? (
              <>
                <label className="text-sm">{t('adminNotifications.email.smtpHost')}
                  <input value={emailForm.smtpHost} onChange={event => setEmailForm({ ...emailForm, smtpHost: event.target.value })} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2" />
                </label>
                <label className="text-sm">{t('adminNotifications.email.smtpPort')}
                  <input type="number" value={emailForm.smtpPort} onChange={event => setEmailForm({ ...emailForm, smtpPort: event.target.value })} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2" />
                </label>
                <label className="text-sm">{t('adminNotifications.email.smtpUser')}
                  <input value={emailForm.smtpUser} onChange={event => setEmailForm({ ...emailForm, smtpUser: event.target.value })} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2" />
                </label>
                <label className="text-sm">{t('adminNotifications.email.smtpSecure')}
                  <select value={emailForm.smtpSecure} onChange={event => setEmailForm({ ...emailForm, smtpSecure: event.target.value })} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2">
                    <option value="true">{t('adminNotifications.email.yes')}</option>
                    <option value="false">{t('adminNotifications.email.no')}</option>
                  </select>
                </label>
              </>
            ) : (
              <>
                <label className="text-sm">{t('adminNotifications.email.graphTenant')}
                  <input value={emailForm.graphTenantId} onChange={event => setEmailForm({ ...emailForm, graphTenantId: event.target.value })} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2" />
                </label>
                <label className="text-sm">{t('adminNotifications.email.graphClient')}
                  <input value={emailForm.graphClientId} onChange={event => setEmailForm({ ...emailForm, graphClientId: event.target.value })} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2" />
                </label>
                <label className="text-sm">{t('adminNotifications.email.graphSender')}
                  <input value={emailForm.graphSender} onChange={event => setEmailForm({ ...emailForm, graphSender: event.target.value })} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2" />
                </label>
              </>
            )}
            <label className="text-sm">{t('adminNotifications.email.secret')}
              <input type="password" autoComplete="new-password" placeholder={email?.hasSecret ? t('adminNotifications.email.secretKept') : ''} value={emailForm.secret} onChange={event => setEmailForm({ ...emailForm, secret: event.target.value })} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2" />
            </label>
            <label className="text-sm">{t('adminNotifications.email.testTo')}
              <input type="email" value={testTo} onChange={event => setTestTo(event.target.value)} placeholder={t('adminNotifications.email.testSendPlaceholder')} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2" />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void saveEmail()} disabled={saving} className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60">{t('adminNotifications.email.save')}</button>
            <button type="button" onClick={() => void emailAction('test')} disabled={saving} className="rounded-lg border border-input px-3 py-2 text-sm font-semibold disabled:opacity-60">{t('adminNotifications.email.test')}</button>
            <button type="button" onClick={() => void emailAction('activate')} disabled={saving} className="rounded-lg border border-input px-3 py-2 text-sm font-semibold disabled:opacity-60">{t('adminNotifications.email.activate')}</button>
            <button type="button" onClick={() => void emailAction('test-send', { to: testTo }, 'adminNotifications.email.sent')} disabled={saving || !testTo} className="rounded-lg border border-input px-3 py-2 text-sm font-semibold disabled:opacity-60">{t('adminNotifications.email.testSend')}</button>
          </div>
        </section>

        {settings && (
          <section className="rounded-xl border border-border bg-card p-5 space-y-3" aria-labelledby="notif-settings-title">
            <h3 id="notif-settings-title" className="font-semibold text-foreground">{t('adminNotifications.sections.settings')}</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              {([
                ['queueIntervalMinutes', 'queueInterval'],
                ['maxAttempts', 'maxAttempts'],
                ['batchSize', 'batchSize'],
                ['retentionDays', 'retentionDays'],
                ['purgeIntervalHours', 'purgeIntervalHours'],
                ['digestItemLimit', 'digestItemLimit'],
              ] as const).map(([key, label]) => (
                <label key={key} className="text-sm">{t(`adminNotifications.settings.${label}`)}
                  <input type="number" value={settings[key]} onChange={event => updateSetting(key, Number(event.target.value))} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2" />
                </label>
              ))}
              <label className="text-sm">{t('adminNotifications.settings.timezone')}
                <input value={settings.timezone} onChange={event => updateSetting('timezone', event.target.value)} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2" />
              </label>
              <label className="text-sm">{t('adminNotifications.settings.businessDays')}
                <input value={settings.businessDays} onChange={event => updateSetting('businessDays', event.target.value)} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2" />
              </label>
              <label className="text-sm">{t('adminNotifications.settings.businessStart')}
                <input type="time" value={minutesToTime(settings.businessStartMinutes)} onChange={event => updateSetting('businessStartMinutes', timeToMinutes(event.target.value))} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2" />
              </label>
              <label className="text-sm">{t('adminNotifications.settings.businessEnd')}
                <input type="time" value={minutesToTime(settings.businessEndMinutes)} onChange={event => updateSetting('businessEndMinutes', timeToMinutes(event.target.value))} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2" />
              </label>
              <label className="text-sm">{t('adminNotifications.settings.digestTime')}
                <input type="time" value={minutesToTime(settings.digestTimeMinutes)} onChange={event => updateSetting('digestTimeMinutes', timeToMinutes(event.target.value))} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2" />
              </label>
            </div>
            <button type="button" onClick={() => void saveSettings()} disabled={saving} className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60">{t('adminNotifications.settings.save')}</button>
          </section>
        )}

        <section className="rounded-xl border border-border bg-card p-5 space-y-3" aria-labelledby="notif-catalog-title">
          <h3 id="notif-catalog-title" className="font-semibold text-foreground">{t('adminNotifications.sections.catalog')}</h3>
          {groups.map(group => (
            <div key={group.id} className="space-y-2">
              <h4 className="text-sm font-semibold text-muted-foreground">{group.label}</h4>
              <ul className="space-y-1">
                {group.items.map(item => (
                  <li key={item.key} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                    <span>{item.label}</span>
                    <span className="flex items-center gap-3">
                      <label className="flex items-center gap-1.5"><input type="checkbox" checked={item.enabled} disabled={item.appRequired} onChange={event => setGroups(previous => previous.map(g => g.id === group.id ? { ...g, items: g.items.map(i => i.key === item.key ? { ...i, enabled: event.target.checked } : i) } : g))} />{t('adminNotifications.catalog.enabled')}</label>
                      <label className="flex items-center gap-1.5"><input type="checkbox" checked={item.mandatory || item.appRequired} disabled={item.appRequired} onChange={event => setGroups(previous => previous.map(g => g.id === group.id ? { ...g, items: g.items.map(i => i.key === item.key ? { ...i, mandatory: event.target.checked } : i) } : g))} />{t('adminNotifications.catalog.mandatory')}</label>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <button type="button" onClick={() => void saveCatalog()} disabled={saving} className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60">{t('adminNotifications.catalog.save')}</button>
        </section>

        <section className="rounded-xl border border-border bg-card p-5 space-y-3" aria-labelledby="notif-incidents-title">
          <h3 id="notif-incidents-title" className="font-semibold text-foreground">{t('adminNotifications.sections.incidents')}</h3>
          {status?.incidents.length ? (
            <ul className="space-y-2">
              {status.incidents.map(incident => (
                <li key={incident.id} className="rounded-lg border border-border px-3 py-2 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${incident.status === 'OPEN' ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'}`}>
                      {incident.status === 'OPEN' ? t('adminNotifications.incidents.open') : t('adminNotifications.incidents.resolved')}
                    </span>
                    <span className="text-muted-foreground">{incident.kind} · {incident.causeCode ?? '—'} · {incident.consecutiveFailures}×</span>
                    <button type="button" onClick={() => void retryIncident(incident.id)} className="rounded-lg border border-input px-2 py-1 text-xs font-semibold">{t('adminNotifications.incidents.retry')}</button>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{t('adminNotifications.incidents.openedAt')}: {new Date(incident.openedAt).toLocaleString()}{incident.lastAlertAt ? ` · ${t('adminNotifications.incidents.lastAlert')}: ${new Date(incident.lastAlertAt).toLocaleString()}` : ''}</p>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">{t('adminNotifications.incidents.empty')}</p>}
        </section>

        <section className="rounded-xl border border-border bg-card p-5 space-y-3" aria-labelledby="notif-dead-title">
          <h3 id="notif-dead-title" className="font-semibold text-foreground">{t('adminNotifications.sections.deadLetters')}</h3>
          {status?.deadLetters.length ? (
            <ul className="space-y-2">
              {status.deadLetters.map(delivery => (
                <li key={delivery.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                  <span>{delivery.lastErrorCode ?? '—'}{' · '}{delivery.attempts}{'× · '}{new Date(delivery.updatedAt).toLocaleString()}</span>
                  <button type="button" onClick={() => void retryDeadLetter(delivery.id)} className="rounded-lg border border-input px-2 py-1 text-xs font-semibold">{t('adminNotifications.deadLetters.retry')}</button>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">{t('adminNotifications.deadLetters.empty')}</p>}
        </section>
      </div>
    </AppShell>
  )
}
