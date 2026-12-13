import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bell, ChevronDown, RotateCcw, Save } from 'lucide-react'
import { api, ApiError } from '../lib/api'
import { openAssistantWithPrompt } from '../lib/assistantOpen'
import { useToast } from './Toast'

type Timing = 'IMMEDIATE' | 'DIGEST' | 'BOTH'

interface PreferenceItem {
  key: string
  label: string
  description: string
  mandatory: boolean
  enabled: boolean
  emailEnabled: boolean
  emailTiming: Timing
}

interface PreferenceGroup { id: string; label: string; items: PreferenceItem[] }
interface PreferencesResponse { groups: PreferenceGroup[]; timezone: string; retentionDays: number }
interface ProjectFilterItem { projectId: string; name: string; enabled: boolean }
interface ProjectFilterPage { data: ProjectFilterItem[]; page: number; limit: number; total: number; hasMore: boolean }

export function NotificationPreferencesSection() {
  const { t } = useTranslation('notifications')
  const { toast } = useToast()
  const [groups, setGroups] = useState<PreferenceGroup[]>([])
  const [timezone, setTimezone] = useState('America/Sao_Paulo')
  const [retentionDays, setRetentionDays] = useState(90)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [projects, setProjects] = useState<ProjectFilterItem[]>([])
  const [projectPage, setProjectPage] = useState(1)
  const [projectTotal, setProjectTotal] = useState(0)
  const [projectHasMore, setProjectHasMore] = useState(false)
  const [projectOpen, setProjectOpen] = useState(false)
  const [projectLoaded, setProjectLoaded] = useState(false)
  const [projectLoading, setProjectLoading] = useState(false)
  const [projectSaving, setProjectSaving] = useState<string | null>(null)
  const [projectError, setProjectError] = useState<string | null>(null)
  const allItems = groups.flatMap(group => group.items)
  const inAppCount = allItems.filter(item => item.enabled).length
  const emailCount = allItems.filter(item => item.enabled && item.emailEnabled).length

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await api.get<PreferencesResponse>('/notifications/preferences')
      setGroups(data.groups)
      setTimezone(data.timezone)
      setRetentionDays(data.retentionDays)
    } catch {
      setError(t('preferences.error'))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => { void load() }, [load])

  const loadProjects = useCallback(async (page: number, append: boolean) => {
    setProjectLoading(true)
    setProjectError(null)
    try {
      const data = await api.get<ProjectFilterPage>(`/notifications/project-filters?page=${page}&limit=20`)
      setProjects(previous => append ? [...previous, ...data.data] : data.data)
      setProjectPage(data.page)
      setProjectTotal(data.total)
      setProjectHasMore(data.hasMore)
    } catch {
      setProjectError(t('projectFilters.error'))
    } finally {
      setProjectLoading(false)
      setProjectLoaded(true)
    }
  }, [t])

  useEffect(() => {
    if (projectOpen && !projectLoaded) void loadProjects(1, false)
  }, [loadProjects, projectLoaded, projectOpen])

  async function toggleProject(projectId: string, enabled: boolean) {
    setProjectSaving(projectId)
    setProjectError(null)
    setProjects(previous => previous.map(project => project.projectId === projectId ? { ...project, enabled } : project))
    try {
      await api.put(`/notifications/project-filters/${projectId}`, { enabled })
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 404) {
        setProjects(previous => previous.filter(project => project.projectId !== projectId))
        setProjectTotal(previous => Math.max(0, previous - 1))
        setProjectError(t('projectFilters.unavailable'))
      } else {
        setProjects(previous => previous.map(project => project.projectId === projectId ? { ...project, enabled: !enabled } : project))
        setProjectError(t('projectFilters.error'))
      }
    } finally {
      setProjectSaving(null)
    }
  }

  const enabledProjects = projects.filter(project => project.enabled).length

  const updateItem = (eventKey: string, patch: Partial<PreferenceItem>) => {
    setGroups(previous => previous.map(group => ({
      ...group,
      items: group.items.map(item => item.key === eventKey ? { ...item, ...patch } : item),
    })))
  }

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      const items = groups.flatMap(group => group.items).map(item => ({
        eventKey: item.key, enabled: item.enabled, emailEnabled: item.emailEnabled, emailTiming: item.emailTiming,
      }))
      const data = await api.put<PreferencesResponse>('/notifications/preferences', { items, timezone })
      setGroups(data.groups)
      setTimezone(data.timezone)
      setRetentionDays(data.retentionDays)
      toast(t('preferences.saved'), 'success')
    } catch {
      setError(t('preferences.error'))
    } finally {
      setSaving(false)
    }
  }

  const restore = async () => {
    setSaving(true)
    setError(null)
    try {
      const data = await api.delete<PreferencesResponse>('/notifications/preferences')
      setGroups(data.groups)
      setTimezone(data.timezone)
      setRetentionDays(data.retentionDays)
      toast(t('preferences.saved'), 'success')
    } catch {
      setError(t('preferences.error'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="bg-card border border-border rounded-xl px-5 py-5 mb-5 shadow-sm" aria-labelledby="notification-preferences-title">
      <div className="flex items-start gap-3 mb-5">
        <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
          <Bell className="w-[18px] h-[18px]" aria-hidden="true" />
        </div>
        <div className="flex-1">
          <h3 id="notification-preferences-title" className="font-semibold text-foreground">{t('preferences.title')}</h3>
          <p className="text-xs text-muted-foreground mt-0.5">{t('preferences.description')}</p>
          <p className="text-[11px] text-muted-foreground mt-1">{t('preferences.retention', { days: retentionDays })}</p>
          <p className="text-[11px] text-muted-foreground mt-1">{t('preferences.summary', { inApp: inAppCount, total: allItems.length, email: emailCount })}</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <button type="button" onClick={() => { void restore() }} disabled={saving} className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-[11px] font-semibold text-foreground hover:bg-accent disabled:opacity-60">
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {t('preferences.restore')}
          </button>
          <button type="button" onClick={() => openAssistantWithPrompt(t('preferences.askAgentPrompt'))} className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-[11px] font-semibold text-foreground hover:bg-accent">
            {t('preferences.askAgent')}
          </button>
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">{t('preferences.save')}…</p>
      ) : (
        <div className="space-y-4">
          {groups.map(group => (
            <div key={group.id}>
              <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.12em] text-primary">{group.label}</p>
              <div className="divide-y divide-border rounded-lg border border-border">
                {group.items.map(item => (
                  <div key={item.key} className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-foreground">{item.label}</p>
                        {item.mandatory && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[9px] font-bold text-amber-800">{t('preferences.mandatory')}</span>}
                      </div>
                      <p className="text-[11px] text-muted-foreground">{item.description}</p>
                    </div>
                    <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={item.enabled}
                        disabled={item.mandatory}
                        onChange={event => updateItem(item.key, { enabled: event.target.checked, ...(event.target.checked ? {} : { emailEnabled: false }) })}
                      />
                      {t('preferences.inApp')}
                    </label>
                    <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={item.emailEnabled}
                        disabled={!item.enabled}
                        onChange={event => updateItem(item.key, { emailEnabled: event.target.checked })}
                      />
                      {t('preferences.email')}
                    </label>
                    <select
                      value={item.emailTiming}
                      disabled={!item.enabled || !item.emailEnabled}
                      onChange={event => updateItem(item.key, { emailTiming: event.target.value as Timing })}
                      className="rounded-md border border-border bg-background px-2 py-1 text-[11px] text-foreground disabled:opacity-50"
                      aria-label={`${t('preferences.when')}: ${item.label}`}
                    >
                      <option value="IMMEDIATE">{t('preferences.immediate')}</option>
                      <option value="DIGEST">{t('preferences.digest')}</option>
                      <option value="BOTH">{t('preferences.both')}</option>
                    </select>
                  </div>
                ))}
              </div>
            </div>
          ))}

          <div className="border-t border-border pt-4" aria-labelledby="project-filters-title">
            <button
              type="button"
              onClick={() => setProjectOpen(open => !open)}
              aria-expanded={projectOpen}
              aria-controls="project-filters-content"
              aria-label={projectOpen ? t('projectFilters.collapse') : t('projectFilters.expand')}
              className="flex w-full items-start justify-between gap-3 text-left"
            >
              <div className="min-w-0">
                <h4 id="project-filters-title" className="text-sm font-semibold text-foreground">{t('projectFilters.title')}</h4>
                <p className="text-[11px] text-muted-foreground mt-0.5">{t('projectFilters.description')}</p>
              </div>
              <span className="flex shrink-0 items-center gap-2 text-[11px] font-medium text-muted-foreground">
                {projectLoaded && t('projectFilters.summary', { enabled: enabledProjects, total: projectTotal })}
                <ChevronDown className={`h-4 w-4 transition-transform ${projectOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
              </span>
            </button>
            {projectOpen && (
              <div id="project-filters-content">
                {projectError && <p role="alert" className="mt-2 text-sm text-destructive">{projectError}</p>}
                {projectLoading && projects.length === 0 ? (
                  <p className="mt-3 text-sm text-muted-foreground">{t('projectFilters.loading')}</p>
                ) : projects.length === 0 ? (
                  <p className="mt-3 text-sm text-muted-foreground">{t('projectFilters.empty')}</p>
                ) : (
                  <ul className="mt-3 divide-y divide-border rounded-lg border border-border">
                    {projects.map(project => (
                      <li key={project.projectId} className="flex items-center justify-between gap-3 px-3 py-2.5">
                        <span className={`min-w-0 flex-1 truncate text-sm ${project.enabled ? 'text-foreground' : 'text-muted-foreground'}`}>{project.name}</span>
                        <label className="flex shrink-0 items-center gap-1.5 text-[11px] text-muted-foreground">
                          <input
                            type="checkbox"
                            checked={project.enabled}
                            disabled={projectSaving === project.projectId}
                            aria-label={t('projectFilters.toggle', { name: project.name })}
                            onChange={event => { void toggleProject(project.projectId, event.target.checked) }}
                          />
                          {t('projectFilters.receive')}
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
                {projectHasMore && (
                  <button type="button" onClick={() => { void loadProjects(projectPage + 1, true) }} disabled={projectLoading} className="mt-2 rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-accent disabled:opacity-60">
                    {t('projectFilters.loadMore')}
                  </button>
                )}
              </div>
            )}
          </div>

          <label className="block text-xs font-medium text-foreground">
            {t('preferences.timezone')}
            <input
              type="text"
              value={timezone}
              onChange={event => setTimezone(event.target.value)}
              className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
              aria-label={t('preferences.timezone')}
            />
          </label>

          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

          <div className="flex justify-end">
            <button type="button" onClick={() => { void save() }} disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary/90 disabled:opacity-60">
              <Save className="h-4 w-4" aria-hidden="true" />
              {t('preferences.save')}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
