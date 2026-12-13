import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bell } from 'lucide-react'
import { AppShell } from '../components/AppShell'
import { useAuth } from '../contexts/AuthContext'
import { api } from '../lib/api'
import { canAccessAdmin } from '../permissions'

interface FeaturesResponse {
  notifications: { enabled: boolean }
}

export default function AdminFeaturesPage() {
  const { t } = useTranslation(['common', 'settings'])
  const { user } = useAuth()
  const [enabled, setEnabled] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    api.get<FeaturesResponse>('/tenant/features')
      .then(data => {
        if (active) setEnabled(data.notifications.enabled)
      })
      .catch(() => {
        if (active) setError(t('common:adminFeatures.saveFailed'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [t])

  if (user && !canAccessAdmin(user.globalGroup)) {
    return (
      <AppShell sectionLabel={t('common:admin')} contextLabel={t('common:adminFeatures.heading')}>
        <div className="max-w-xl mx-auto py-12">
          <div role="alert" className="rounded-xl border border-border bg-card p-6 text-center">
            <h2 className="text-lg font-semibold text-foreground">{t('common:adminFeatures.accessDenied')}</h2>
          </div>
        </div>
      </AppShell>
    )
  }

  async function toggle() {
    if (enabled && !window.confirm(t('common:adminFeatures.confirmDisable'))) return
    setSaving(true)
    setError(null)
    try {
      const data = await api.patch<FeaturesResponse>('/tenant/features/notifications', { enabled: !enabled })
      setEnabled(data.notifications.enabled)
    } catch {
      setError(t('common:adminFeatures.saveFailed'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <AppShell sectionLabel={t('common:admin')} contextLabel={t('common:adminFeatures.heading')} contentClassName="overflow-y-auto">
      <div className="max-w-3xl mx-auto py-6 sm:py-9 space-y-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">{t('common:admin')}</p>
          <h2 className="text-2xl font-bold text-foreground mt-1">{t('common:adminFeatures.heading')}</h2>
          <p className="text-sm text-muted-foreground mt-1">{t('common:adminFeatures.description')}</p>
        </div>

        <section className="rounded-xl border border-border bg-card p-5 sm:p-6" aria-labelledby="notifications-feature-title">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary text-primary">
                <Bell className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h3 id="notifications-feature-title" className="text-base font-semibold text-foreground">
                  {t('common:adminFeatures.notifications')}
                </h3>
                <p className="text-sm text-muted-foreground mt-1">{t('common:adminFeatures.notificationsDescription')}</p>
              </div>
            </div>
            <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-secondary text-muted-foreground'}`}>
              {enabled ? t('common:adminFeatures.enabled') : t('common:adminFeatures.disabled')}
            </span>
          </div>

          <p className="mt-4 text-sm text-muted-foreground">
            {enabled ? t('common:adminFeatures.whenEnabled') : t('common:adminFeatures.whenDisabled')}
          </p>

          {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}

          <div className="mt-5">
            <button
              type="button"
              onClick={() => { void toggle() }}
              disabled={loading || saving}
              className={`inline-flex items-center rounded-lg px-4 py-2 text-sm font-semibold text-white transition-colors disabled:opacity-60 ${enabled ? 'bg-destructive hover:bg-destructive/90' : 'bg-primary hover:bg-primary/90'}`}
            >
              {saving
                ? t('common:saving', { defaultValue: 'Salvando…' })
                : enabled
                  ? t('common:adminFeatures.deactivate')
                  : t('common:adminFeatures.activate')}
            </button>
          </div>
        </section>
      </div>
    </AppShell>
  )
}
