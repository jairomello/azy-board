import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Bell, CheckCheck } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { api } from '../lib/api'
import { openAssistantWithPrompt } from '../lib/assistantOpen'

interface NotificationSummary {
  id: string
  title: string
  body: string
  createdAt: string
  readAt: string | null
  linkUrl: string | null
}

interface UnreadResponse {
  count: number
  retentionDays: number
}

interface ListResponse {
  data: NotificationSummary[]
  unreadCount: number
  retentionDays: number
}

export function NotificationBell() {
  const { features } = useAuth()
  const notificationsEnabled = features?.notifications === true
  const { t, i18n } = useTranslation('notifications')
  const navigate = useNavigate()
  const [unread, setUnread] = useState(0)
  const [items, setItems] = useState<NotificationSummary[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)

  const loadUnread = useCallback(async () => {
    if (!notificationsEnabled) return
    try {
      const data = await api.get<UnreadResponse>('/notifications/unread-count')
      setUnread(data.count)
    } catch {
      // O sino é secundário: falha de leitura não deve quebrar o shell.
    }
  }, [notificationsEnabled])

  const loadItems = useCallback(async () => {
    setLoading(true)
    try {
      const data = await api.get<ListResponse>('/notifications?unread=true&limit=5')
      setItems(data.data)
      setUnread(data.unreadCount)
    } catch {
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!notificationsEnabled) return
    void loadUnread()
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadUnread()
    }, 60_000)
    const onFocus = () => { void loadUnread() }
    window.addEventListener('focus', onFocus)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', onFocus)
    }
  }, [notificationsEnabled, loadUnread])

  useEffect(() => {
    if (!open) return
    void loadItems()
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [open, loadItems])

  if (!notificationsEnabled) return null

  const markAll = async () => {
    try {
      await api.post('/notifications/read-all', {})
      setUnread(0)
      setItems([])
    } catch {
      // mantém o estado atual
    }
  }

  const formatDate = (value: string) => new Intl.DateTimeFormat(i18n.language, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value))

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        className="shell-control relative flex h-9 w-9 items-center justify-center rounded-lg border border-border/70 bg-background/80 text-muted-foreground transition hover:bg-accent hover:text-foreground"
        aria-label={t('bell.label')}
        aria-expanded={open}
        onClick={() => setOpen(value => !value)}
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-destructive px-1 text-[10px] font-bold leading-4 text-white" aria-label={t('bell.unreadCount', { count: unread })}>
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-11 z-50 w-[380px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <h3 className="text-sm font-semibold text-foreground">{t('bell.label')}</h3>
            <button type="button" onClick={() => { void markAll() }} className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
              <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {t('bell.markAll')}
            </button>
          </div>
          <div className="max-h-80 overflow-y-auto">
            {loading ? (
              <p className="px-4 py-6 text-sm text-muted-foreground">{t('list.loadMore')}…</p>
            ) : items.length === 0 ? (
              <p className="px-4 py-6 text-sm text-muted-foreground">{t('bell.empty')}</p>
            ) : (
              items.map(item => (
                <button
                  key={item.id}
                  type="button"
                  className="block w-full border-b border-border/60 px-4 py-3 text-left transition hover:bg-accent/60"
                  onClick={() => { setOpen(false); navigate(`/notifications?id=${encodeURIComponent(item.id)}`) }}
                >
                  <p className="text-sm font-semibold text-foreground">{item.title}</p>
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{item.body}</p>
                  <p className="mt-1 text-[10px] text-muted-foreground">{formatDate(item.createdAt)}</p>
                </button>
              ))
            )}
          </div>
          <button
            type="button"
            className="block w-full border-t border-border px-4 py-3 text-center text-sm font-semibold text-primary hover:bg-accent/60"
            onClick={() => { setOpen(false); openAssistantWithPrompt(t('bell.askAgentPrompt')) }}
          >
            {t('bell.askAgent')}
          </button>
          <button
            type="button"
            className="block w-full border-t border-border px-4 py-3 text-center text-sm font-semibold text-primary hover:bg-accent/60"
            onClick={() => { setOpen(false); navigate('/notifications') }}
          >
            {t('bell.viewAll')}
          </button>
        </div>
      )}
    </div>
  )
}
