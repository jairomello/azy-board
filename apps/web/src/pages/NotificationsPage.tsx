import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Bell, CheckCheck, ExternalLink } from 'lucide-react'
import { AppShell } from '../components/AppShell'
import { api } from '../lib/api'
import { openAssistantWithPrompt } from '../lib/assistantOpen'

interface NotificationItem {
  id: string
  eventKey: string
  projectId: string | null
  itemId: string | null
  title: string
  body: string
  reasonCode: string | null
  linkUrl: string | null
  readAt: string | null
  expiresAt: string
  createdAt: string
}

interface NotificationListResponse {
  data: NotificationItem[]
  nextCursor: string | null
  unreadCount: number
  retentionDays: number
}

interface ProjectOption { id: string; name: string }

export default function NotificationsPage() {
  const { t, i18n } = useTranslation('notifications')
  const [searchParams] = useSearchParams()
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [projectId, setProjectId] = useState('')
  const [items, setItems] = useState<NotificationItem[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [unreadCount, setUnreadCount] = useState(0)
  const [retentionDays, setRetentionDays] = useState(90)
  const [selectedId, setSelectedId] = useState<string | null>(searchParams.get('id'))
  const [detail, setDetail] = useState<NotificationItem | null>(null)
  const [projects, setProjects] = useState<ProjectOption[]>([])
  const [loading, setLoading] = useState(true)

  const formatDate = (value: string) => new Intl.DateTimeFormat(i18n.language, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value))

  const buildQuery = useCallback((nextCursor?: string | null) => {
    const params = new URLSearchParams({ limit: '30' })
    if (unreadOnly) params.set('unread', 'true')
    if (projectId) params.set('projectId', projectId)
    if (nextCursor) params.set('cursor', nextCursor)
    return params.toString()
  }, [projectId, unreadOnly])

  const load = useCallback(async (append = false, nextCursor?: string | null) => {
    setLoading(true)
    try {
      const data = await api.get<NotificationListResponse>(`/notifications?${buildQuery(nextCursor)}`)
      setItems(previous => append ? [...previous, ...data.data] : data.data)
      setCursor(data.nextCursor)
      setUnreadCount(data.unreadCount)
      setRetentionDays(data.retentionDays)
    } finally {
      setLoading(false)
    }
  }, [buildQuery])

  useEffect(() => {
    void load(false)
  }, [load])

  useEffect(() => {
    api.get<ProjectOption[]>('/projects').then(setProjects).catch(() => setProjects([]))
  }, [])

  useEffect(() => {
    if (!selectedId) { setDetail(null); return }
    const local = items.find(item => item.id === selectedId)
    if (local) setDetail(local)
    api.get<{ notification: NotificationItem }>(`/notifications/${encodeURIComponent(selectedId)}`)
      .then(data => setDetail(data.notification))
      .catch(() => setDetail(null))
  }, [items, selectedId])

  const openItem = async (item: NotificationItem) => {
    setSelectedId(item.id)
    if (!item.readAt) {
      try {
        await api.post(`/notifications/${encodeURIComponent(item.id)}/read`, {})
        setItems(previous => previous.map(entry => entry.id === item.id ? { ...entry, readAt: new Date().toISOString() } : entry))
        setUnreadCount(previous => Math.max(0, previous - 1))
      } catch {
        // mantém o item como não lido
      }
    }
  }

  const markAll = async () => {
    try {
      await api.post('/notifications/read-all', {})
      setItems(previous => previous.map(item => ({ ...item, readAt: item.readAt ?? new Date().toISOString() })))
      setUnreadCount(0)
    } catch {
      // mantém o estado
    }
  }

  const dateLabel = useMemo(() => new Date(Date.now() + retentionDays * 86_400_000).toLocaleDateString(i18n.language), [retentionDays, i18n.language])

  return (
    <AppShell sectionLabel={t('list.title')} contextLabel={t('list.title')} contentClassName="overflow-y-auto">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-9">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">{t('list.title')}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{t('list.subtitle')}</p>
          </div>
          <button type="button" onClick={() => { void markAll() }} className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground hover:bg-accent">
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            {t('bell.markAll')}
          </button>
        </div>

        <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          <p className="font-semibold">{t('list.retention', { days: retentionDays })}</p>
          <p className="text-xs text-blue-800">{t('list.availableUntil', { date: dateLabel })}</p>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setUnreadOnly(false)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${!unreadOnly ? 'bg-primary text-white' : 'border border-border bg-card text-foreground'}`}>
            {t('list.all')}
          </button>
          <button type="button" onClick={() => setUnreadOnly(true)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${unreadOnly ? 'bg-primary text-white' : 'border border-border bg-card text-foreground'}`}>
            {t('list.unread')} {unreadCount > 0 ? `· ${unreadCount}` : ''}
          </button>
          <select
            value={projectId}
            onChange={event => setProjectId(event.target.value)}
            className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-foreground"
            aria-label={t('list.allProjects')}
          >
            <option value="">{t('list.allProjects')}</option>
            {projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
        </div>

        <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.65fr)]">
          <section className="overflow-hidden rounded-xl border border-border bg-card" aria-label={t('list.title')}>
            {items.length === 0 && !loading ? (
              <div className="px-6 py-16 text-center">
                <Bell className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />
                <p className="mt-3 text-sm font-semibold text-foreground">{t('list.empty')}</p>
                <p className="mt-1 text-xs text-muted-foreground">{t('list.emptyHint')}</p>
              </div>
            ) : (
              items.map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => { void openItem(item) }}
                  className={`block w-full border-b border-border/60 px-4 py-3 text-left transition hover:bg-accent/50 ${selectedId === item.id ? 'bg-accent/60' : ''}`}
                >
                  <div className="flex items-start gap-3">
                    <span className={`mt-1 h-2 w-2 flex-shrink-0 rounded-full ${item.readAt ? 'bg-muted-foreground/40' : 'bg-primary'}`} aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className={`truncate text-sm ${item.readAt ? 'font-medium text-foreground' : 'font-bold text-foreground'}`}>{item.title}</p>
                      <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{item.body}</p>
                      <p className="mt-1 text-[10px] text-muted-foreground">{formatDate(item.createdAt)}</p>
                    </div>
                  </div>
                </button>
              ))
            )}
            {cursor && (
              <button type="button" onClick={() => { void load(true, cursor) }} className="block w-full px-4 py-3 text-center text-sm font-semibold text-primary hover:bg-accent/50">
                {t('list.loadMore')}
              </button>
            )}
          </section>

          <aside className="rounded-xl border border-border bg-card p-5">
            {detail ? (
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{t('list.detail')}</p>
                <h2 className="mt-3 text-lg font-bold text-foreground">{detail.title}</h2>
                <p className="mt-2 text-sm text-muted-foreground">{detail.body}</p>
                {detail.reasonCode && <p className="mt-4 text-xs text-muted-foreground">{detail.reasonCode}</p>}
                {detail.linkUrl && (
                  <a href={detail.linkUrl} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white hover:bg-primary/90">
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('list.openItem')}
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => openAssistantWithPrompt(t('list.askAgentPrompt', { title: detail.title }))}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-semibold text-foreground hover:bg-accent"
                >
                  {t('list.askAgent')}
                </button>
                <div className="mt-5 space-y-1 border-t border-border pt-3 text-[10px] text-muted-foreground">
                  <p>{t('list.receivedAt', { date: formatDate(detail.createdAt) })}</p>
                  <p>{t('list.availableUntil', { date: new Date(detail.expiresAt).toLocaleDateString(i18n.language) })}</p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{t('list.detail')}</p>
            )}
          </aside>
        </div>
      </div>
    </AppShell>
  )
}
