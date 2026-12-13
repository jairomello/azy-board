import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bell, BellOff } from 'lucide-react'
import { useOptionalAuth } from '../contexts/AuthContext'
import { api } from '../lib/api'

export function WatchCardButton({ projectId, itemId }: { projectId: string; itemId: string }) {
  const features = useOptionalAuth()?.features
  const notificationsEnabled = features?.notifications === true
  const { t } = useTranslation('notifications')
  const [watching, setWatching] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!notificationsEnabled || itemId === '__new__') { setLoading(false); return }
    api.get<{ watching: boolean }>(`/projects/${projectId}/items/${itemId}/watch`)
      .then(data => setWatching(data.watching))
      .catch(() => setError(true))
      .finally(() => setLoading(false))
  }, [notificationsEnabled, itemId, projectId])

  if (!notificationsEnabled || itemId === '__new__') return null

  const toggle = async () => {
    setError(false)
    try {
      if (watching) {
        await api.delete(`/projects/${projectId}/items/${itemId}/watch`)
        setWatching(false)
      } else {
        await api.post(`/projects/${projectId}/items/${itemId}/watch`, {})
        setWatching(true)
      }
    } catch {
      setError(true)
    }
  }

  return (
    <span className="inline-flex items-center gap-1">
      <button
        type="button"
        onClick={() => { void toggle() }}
        disabled={loading}
        title={error ? t('watch.fail') : undefined}
        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold transition ${watching ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground hover:text-foreground'}`}
      >
        {watching ? <BellOff className="h-3 w-3" aria-hidden="true" /> : <Bell className="h-3 w-3" aria-hidden="true" />}
        {watching ? t('watch.following') : t('watch.follow')}
      </button>
      {error && <span role="alert" className="text-[10px] text-destructive">{t('watch.fail')}</span>}
    </span>
  )
}
