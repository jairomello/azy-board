import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  FolderKanban,
  LayoutDashboard,
  Menu,
  Settings,
  UserRound,
  X,
  Bot,
  ChevronDown,
  Paperclip,
  CircleHelp,
  SlidersHorizontal,
  Bell,
  Users,
  Workflow,
  CalendarRange,
  Plug,
} from 'lucide-react'
import { LanguageSelector } from './LanguageSelector'
import { ProfileDropdown } from './ProfileDropdown'
import { NotificationBell } from './NotificationBell'
import { ProjectPresenceBadge } from './ProjectPresenceBadge'
import { ThemeToggle } from './ThemeToggle'
import { BrandLogo } from './BrandLogo'
import { useAuth } from '../contexts/AuthContext'
import { useAssistantCacheInvalidation } from '../hooks/useAssistantCacheInvalidation'
import { useProjectPresence } from '../hooks/useProjectPresence'
import { canAccessAdmin, canAccessProjectSettings } from '../permissions'
import { useTranslation } from 'react-i18next'
import { useAssistant, type AssistantSelectedItem } from '../contexts/AssistantContext'
import type { AssistantScreen } from '@azy-board/assistant-contracts'
import type { AssistantScreenSnapshot } from '@azy-board/assistant-contracts'
import { isProjectNameTruncated, truncateProjectName } from '../lib/projectName'
import { projectIconComponent } from '../lib/iconCatalog'
import { getBuildInfo } from '../lib/buildInfo'
import { DEFAULT_SETTINGS_GROUP, SETTINGS_GROUPS, settingsGroupFromHash, type SettingsGroupId } from '../lib/settingsGroups'

interface AppShellProps {
  children: ReactNode
  projectId?: string
  projectName?: string
  projectIcon?: string | null
  projectColor?: string | null
  sectionLabel: string
  contextLabel?: string
  headerMeta?: ReactNode
  /** T92 — busca de cards no topo direito, independente da visão do board. */
  headerSearch?: ReactNode
  commandBar?: ReactNode
  statusRail?: ReactNode
  contentClassName?: string
  /** T59 — quando fornecido, o nome do projeto no header vira um controle que abre a modal de planejamento. */
  onProjectNameActivate?: () => void
  assistantSelectedItem?: AssistantSelectedItem | null
  assistantScreen?: AssistantScreen
  assistantBoardView?: 'kanban' | 'tree'
  assistantFilters?: Record<string, string | boolean | null>
  assistantScreenSnapshot?: AssistantScreenSnapshot | null
}

type NavPlacement = 'main' | 'bottom'

interface NavItem {
  /** Chave estável do item para o estado de expansão independente. */
  id: string
  label: string
  href?: string
  icon: typeof FolderKanban
  active: boolean
  placement?: NavPlacement
  children?: NavItem[]
  /** Board mantém os filhos visíveis mesmo sem um estado de expansão. */
  childrenAlwaysVisible?: boolean
  /** Rótulo acessível da lista de filhos (ex.: grupos de Configurações). */
  childrenLabel?: string
}

const SETTINGS_GROUP_ICONS: Record<SettingsGroupId, typeof FolderKanban> = {
  geral: Settings,
  pessoas: Users,
  fluxo: Workflow,
  entrega: CalendarRange,
  integracoes: Plug,
}

const SIDEBAR_EXPANDED_STORAGE_KEY = 'shell-sidebar-expanded'

function readSidebarExpandedPreference(): boolean | null {
  try {
    const raw = localStorage.getItem(SIDEBAR_EXPANDED_STORAGE_KEY)
    if (raw === 'true') return true
    if (raw === 'false') return false
  } catch {
    // localStorage indisponível (SecurityError): usa o fallback responsivo.
  }
  return null
}

function defaultSidebarExpanded(): boolean {
  const stored = readSidebarExpandedPreference()
  if (stored !== null) return stored
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true
  return window.matchMedia('(min-width: 1280px)').matches
}

export function AppShell({
  children,
  projectId,
  projectName,
  projectIcon,
  projectColor,
  sectionLabel,
  contextLabel,
  headerMeta,
  headerSearch,
  commandBar,
  statusRail,
  contentClassName = '',
  onProjectNameActivate,
  assistantSelectedItem,
  assistantScreen,
  assistantBoardView,
  assistantFilters,
  assistantScreenSnapshot,
}: AppShellProps) {
  const location = useLocation()
  const { user, features } = useAuth()
  const { setPageContext } = useAssistant()
  // Ponto único: mutações do assistente invalidam o cache das telas de dados.
  useAssistantCacheInvalidation(projectId)
  // Presença por projeto: só registra/consulta quando a tela é de um projeto.
  const presenceUsers = useProjectPresence(projectId)
  const { t: tCommon } = useTranslation('common')
  const { t: tDashboard } = useTranslation('dashboard')
  const { t: tAssistant } = useTranslation('assistant')
  const { t: tSettings } = useTranslation('settings')
  const buildInfo = getBuildInfo()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [sidebarExpanded, setSidebarExpanded] = useState(defaultSidebarExpanded)
  const [expandedNav, setExpandedNav] = useState<Record<string, boolean>>(() => ({
    settings: location.pathname.includes('/settings'),
    admin: location.pathname.startsWith('/admin'),
  }))
  const inferredScreen: AssistantScreen = location.pathname === '/projects'
    ? 'projects-index'
    : location.pathname.includes('/settings')
      ? 'project-settings'
      : location.pathname.includes('/dashboard')
        ? 'project-dashboard'
        : location.pathname.startsWith('/admin/users')
          ? 'admin-users'
          : location.pathname.startsWith('/admin/assistant')
            ? 'admin-assistant'
            : location.pathname.startsWith('/account')
              ? 'account'
              : location.pathname.includes('/board')
                ? (assistantBoardView === 'tree' ? 'project-board-tree' : 'project-board-kanban')
                : 'global-other'
  const displayTitle = projectId && projectName ? truncateProjectName(projectName) : (contextLabel ?? sectionLabel)
  const titleIsTruncated = Boolean(projectId && projectName && isProjectNameTruncated(projectName))
  const ProjectIcon = projectIcon ? projectIconComponent(projectIcon) : null

  useEffect(() => {
    if (projectId) localStorage.setItem('last-project-id', projectId)
  }, [projectId])

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_EXPANDED_STORAGE_KEY, String(sidebarExpanded))
    } catch {
      // localStorage indisponível: mantém somente em memória.
    }
  }, [sidebarExpanded])

  useEffect(() => {
    setPageContext({ screen: assistantScreen ?? inferredScreen, projectId, projectName, item: assistantSelectedItem ?? null, boardView: assistantBoardView, filters: assistantFilters, screenSnapshot: assistantScreenSnapshot ?? null })
    return () => setPageContext(null)
  }, [assistantBoardView, assistantFilters, assistantScreen, assistantScreenSnapshot, assistantSelectedItem, inferredScreen, projectId, projectName, setPageContext])

  useEffect(() => setMobileOpen(false), [location.pathname, location.hash])
  useEffect(() => {
    setExpandedNav(previous => {
      const next = { ...previous }
      if (location.pathname.includes('/settings')) next.settings = true
      if (location.pathname.startsWith('/admin')) next.admin = true
      return next
    })
  }, [location.pathname])

  const effectiveProjectId = projectId ?? localStorage.getItem('last-project-id') ?? undefined
  const navItems = useMemo<NavItem[]>(() => {
    const main: NavItem[] = [{
      id: 'projects',
      label: tCommon('projects', { defaultValue: 'Projects' }),
      href: '/projects',
      icon: FolderKanban,
      active: location.pathname === '/projects',
    }]
    if (effectiveProjectId) {
      const settingsActive = location.pathname.includes(`/projects/${effectiveProjectId}/settings`)
      const activeSettingsGroup = settingsActive ? settingsGroupFromHash(location.hash) : DEFAULT_SETTINGS_GROUP
      const settingsGroupLabels: Record<SettingsGroupId, string> = {
        geral: tSettings('settingsGroupGeneral'),
        pessoas: tSettings('settingsGroupPeople'),
        fluxo: tSettings('settingsGroupWorkflow'),
        entrega: tSettings('settingsGroupDelivery'),
        integracoes: tSettings('integrations'),
      }
      const boardChildren: NavItem[] = []
      if (canAccessProjectSettings(user?.globalGroup)) {
        boardChildren.push({
          id: 'settings',
          label: tCommon('settings'),
          href: settingsActive ? `/projects/${effectiveProjectId}/settings#${activeSettingsGroup}` : `/projects/${effectiveProjectId}/settings`,
          icon: Settings,
          active: settingsActive,
          childrenLabel: tSettings('settingsNavGroupsLabel'),
          children: SETTINGS_GROUPS.map(group => ({
            id: `settings-${group.id}`,
            label: settingsGroupLabels[group.id],
            href: `/projects/${effectiveProjectId}/settings#${group.id}`,
            icon: SETTINGS_GROUP_ICONS[group.id],
            active: settingsActive && activeSettingsGroup === group.id,
          })),
        })
      }
      boardChildren.push({
        id: 'dashboard',
        label: tDashboard('navDashboard', { defaultValue: 'Dashboard' }),
        href: `/projects/${effectiveProjectId}/dashboard`,
        icon: BarChart3,
        active: location.pathname.includes(`/projects/${effectiveProjectId}/dashboard`),
      })
      main.push({
        id: 'board',
        label: tCommon('board', { defaultValue: 'Board' }),
        href: `/projects/${effectiveProjectId}/board`,
        icon: LayoutDashboard,
        active: location.pathname.includes(`/projects/${effectiveProjectId}/board`),
        children: boardChildren,
        childrenAlwaysVisible: true,
      })
    }

    const bottom: NavItem[] = [{
      id: 'help',
      label: tCommon('help.navLabel', { defaultValue: 'Ajuda' }),
      href: '/help',
      icon: CircleHelp,
      active: location.pathname.startsWith('/help'),
      placement: 'bottom',
    }]
    if (user && canAccessAdmin(user.globalGroup)) {
      bottom.push({
        id: 'admin',
        label: tCommon('admin'),
        icon: UserRound,
        active: location.pathname.startsWith('/admin'),
        placement: 'bottom',
        children: [
          {
            id: 'admin-features',
            label: tCommon('adminFeatures.heading', { defaultValue: 'Recursos' }),
            href: '/admin/features',
            icon: SlidersHorizontal,
            active: location.pathname === '/admin/features',
          },
          {
            id: 'admin-users',
            label: tCommon('users'),
            href: '/admin/users',
            icon: UserRound,
            active: location.pathname === '/admin/users',
          },
          {
            id: 'admin-attachments',
            label: tCommon('attachments'),
            href: '/admin/attachments',
            icon: Paperclip,
            active: location.pathname === '/admin/attachments',
          },
          ...(features?.notifications === true
            ? [{
                id: 'admin-notifications',
                label: tCommon('adminNotifications.heading'),
                href: '/admin/notifications',
                icon: Bell,
                active: location.pathname === '/admin/notifications',
              }]
            : []),
          ...(user.globalGroup === 'ROOT'
            ? [{
                id: 'admin-assistant',
                label: tAssistant('tenantConfiguration', { defaultValue: 'Config. Tenant' }),
                href: '/admin/assistant',
                icon: Bot,
                active: location.pathname === '/admin/assistant',
              }]
            : []),
        ],
      })
    }
    bottom.push({
      id: 'account',
      label: tCommon('account'),
      href: '/account',
      icon: UserRound,
      active: location.pathname === '/account',
      placement: 'bottom',
    })
    return [...main, ...bottom]
  }, [effectiveProjectId, location.hash, location.pathname, user, tCommon, tDashboard, tSettings, tAssistant, features])
  const mainNavItems = navItems.filter(item => (item.placement ?? 'main') === 'main')
  const bottomNavItems = navItems.filter(item => item.placement === 'bottom')

  const toggleNavItem = (id: string, fallbackActive = false) => {
    setExpandedNav(previous => ({ ...previous, [id]: !(previous[id] ?? fallbackActive) }))
  }

  function renderNavItem(item: NavItem, depth = 0): ReactNode {
    const Icon = item.icon
    const hasChildren = Boolean(item.children?.length)
    const expandable = hasChildren && !item.childrenAlwaysVisible
    const expanded = Boolean(item.childrenAlwaysVisible || (expandedNav[item.id] ?? item.active))
    const labelClass = `text-sm font-medium hidden ${sidebarExpanded ? 'min-[1280px]:block' : 'min-[1280px]:hidden'}`
    const childLabelClass = `text-xs font-medium hidden ${sidebarExpanded ? 'min-[1280px]:block' : 'min-[1280px]:hidden'}`
    const rowClass = depth === 0
      ? `group h-10 w-full flex items-center gap-3 px-2.5 rounded-lg transition-colors ${item.active ? 'bg-shell-active text-shell-foreground shadow-[inset_3px_0_0_var(--shell-accent)]' : 'text-shell-muted hover:text-shell-foreground hover:bg-white/10'}`
      : `group h-9 w-full flex items-center gap-2 rounded-lg px-2 text-xs transition-colors ${item.active ? 'bg-shell-active text-shell-foreground' : 'text-shell-muted hover:bg-white/10 hover:text-shell-foreground'}`
    const content = <><Icon className={depth === 0 ? 'w-[18px] h-[18px] flex-shrink-0' : 'h-4 w-4 flex-shrink-0'} /><span className={depth === 0 ? labelClass : childLabelClass}>{item.label}</span></>
    const row = item.href ? (
      <Link
        to={item.href}
        aria-current={item.active ? 'page' : undefined}
        aria-label={item.label}
        title={item.label}
        className={rowClass}
      >
        {content}
      </Link>
    ) : (
      <button
        type="button"
        aria-label={item.label}
        aria-expanded={expandable ? expanded : undefined}
        title={item.label}
        onClick={() => toggleNavItem(item.id, item.active)}
        className={rowClass}
      >
        {content}
      </button>
    )
    const rowWithControl = expandable ? (
      <div className="flex items-center">
        <div className="min-w-0 flex-1">{row}</div>
        <button
          type="button"
          aria-label={item.label}
          aria-expanded={expanded}
          aria-controls={`nav-children-${item.id}`}
          onClick={() => toggleNavItem(item.id, item.active)}
          className="mr-1 rounded p-1 text-shell-muted hover:bg-white/10 hover:text-shell-foreground"
        >
          <ChevronDown className={`h-4 w-4 transition-transform ${expanded ? 'rotate-180' : ''}`} />
        </button>
      </div>
    ) : row

    const childrenClass = item.childrenAlwaysVisible
      ? `mt-1 space-y-1 ${sidebarExpanded ? 'ml-2 border-l border-shell-border pl-1.5' : 'ml-2 pl-1.5 max-lg:ml-2 max-lg:pl-1.5 min-[1280px]:ml-0 min-[1280px]:border-0 min-[1280px]:pl-0'}`
      : `mt-1 space-y-1 ml-2 border-l border-shell-border pl-1.5 hidden max-lg:block ${sidebarExpanded ? 'min-[1280px]:block' : ''}`

    return (
      <div key={item.id} data-nav-item={item.id}>
        {rowWithControl}
        {hasChildren && expanded && (
          <div id={`nav-children-${item.id}`} role="group" aria-label={item.childrenLabel} className={childrenClass}>
            {item.children!.map(child => renderNavItem(child, depth + 1))}
          </div>
        )}
      </div>
    )
  }

  const sidebar = (
    <div className="h-full min-h-0 flex flex-col">
      <div data-shell-sidebar-brand className="h-16 flex-shrink-0 px-3 min-[1280px]:px-4">
        <Link
          data-shell-desktop-brand
          to="/projects"
          className={`h-full w-full flex items-center justify-start lg:justify-center ${sidebarExpanded ? 'min-[1280px]:justify-start' : 'min-[1280px]:justify-center'} rounded-lg text-shell-foreground`}
          aria-label="AzyBoard"
        >
          <BrandLogo
            markClassName="w-10 h-10 rounded-xl bg-white/95 p-1.5 shadow-[0_6px_18px_rgba(0,0,0,0.14)]"
            wordmarkClassName={`text-base lg:hidden ${sidebarExpanded ? 'min-[1280px]:block' : 'min-[1280px]:hidden'}`}
          />
        </Link>
      </div>

      <div className="min-h-0 flex-1 flex flex-col px-3 pb-4">
        <p className={`mt-7 mb-2 px-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-shell-muted hidden ${sidebarExpanded ? 'min-[1280px]:block' : 'min-[1280px]:hidden'}`}>
          {tCommon('workspace')}
        </p>
        <nav data-shell-main-nav className="min-h-0 flex-1 space-y-1 overflow-y-auto mt-4 min-[1280px]:mt-0" aria-label={tCommon('navigation')}>
          {mainNavItems.map(item => renderNavItem(item))}
        </nav>

        <nav data-shell-bottom-nav className="mt-3 space-y-1 border-t border-shell-border pt-3" aria-label={tCommon('globalNavigation', { defaultValue: 'Navegação global' })}>
          {bottomNavItems.map(item => renderNavItem(item))}
        </nav>

        <div className="mt-3 px-2">
          <div className={`hidden ${sidebarExpanded ? 'min-[1280px]:block' : 'min-[1280px]:hidden'}`}>
            <p className="text-xs font-medium text-shell-foreground truncate flex items-center gap-1.5">
              {ProjectIcon ? <ProjectIcon className="w-3.5 h-3.5 flex-shrink-0" style={{ color: projectColor ?? undefined }} /> : null}
              <span className="truncate">{projectName ?? tCommon('workspace')}</span>
            </p>
            <p className="text-[11px] text-shell-muted mt-0.5">{tCommon('connectedWork')}</p>
            <p data-build-version className="text-[11px] text-shell-muted mt-0.5">
              {tCommon('buildVersion', { version: buildInfo.version })}
            </p>
          </div>
          <div className={`hidden min-[1280px]:flex mt-3 ${sidebarExpanded ? 'justify-end -mr-1' : 'justify-center'}`}>
            <button
              type="button"
              aria-label={sidebarExpanded ? tCommon('collapseSidebar') : tCommon('expandSidebar')}
              title={sidebarExpanded ? tCommon('collapseSidebar') : tCommon('expandSidebar')}
              onClick={() => setSidebarExpanded((expanded) => !expanded)}
              className="inline-flex items-center justify-center h-7 w-7 rounded-md text-shell-muted hover:text-shell-foreground hover:bg-white/10"
            >
              {sidebarExpanded ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  )

  return (
    <div
      data-shell-layout
      className={`h-screen overflow-hidden bg-canvas text-foreground flex flex-col lg:grid lg:grid-cols-[68px_minmax(0,1fr)] ${sidebarExpanded ? 'min-[1280px]:grid-cols-[220px_minmax(0,1fr)]' : 'min-[1280px]:grid-cols-[68px_minmax(0,1fr)]'} lg:grid-rows-[64px_minmax(0,1fr)] lg:p-1`}
    >
      {mobileOpen && (
        <div className="fixed inset-x-0 top-[76px] bottom-0 z-50 lg:hidden">
          <button
            className="absolute inset-0 bg-black/45 backdrop-blur-sm"
            aria-label={tCommon('closeNavigation')}
            onClick={() => setMobileOpen(false)}
          />
          <aside data-shell-mobile-drawer className="absolute inset-y-3 left-3 w-[250px] rounded-2xl bg-shell-sidebar border border-shell-border shadow-2xl overflow-hidden [&_span]:!block">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 p-2 rounded-lg text-shell-muted hover:text-shell-foreground hover:bg-white/10 z-10"
               aria-label={tCommon('closeMenu')}
            >
              <X className="w-4 h-4" />
            </button>
            {sidebar}
          </aside>
        </div>
      )}

      {/* Escala de camadas do shell. A ordem de pintura entre irmãos é decidida
          aqui e precisa ser: conteúdo da workspace (auto) < slot `commandBar`
          (z-20) < header (z-30) < sidebar (z-40) < overlays globais (z-50:
          modais e drawer mobile).
          O header fica ACIMA da command bar porque os popovers que ele hospeda
          (perfil, idioma e tema) ficam presos no seu contexto de empilhamento —
          o `z-50` de cada popover vale só dentro dele.
          A sidebar fica acima do header para preservar a emenda visual em `lg`
          (`-ml-3` + `rounded-l-none`). */}
      <header
        data-shell-header
        className="shell-surface relative z-30 mx-3 mt-3 h-16 flex-shrink-0 rounded-2xl border border-shell-border bg-shell-header text-shell-foreground shadow-[0_10px_28px_rgba(20,35,50,0.13)] px-3 sm:px-5 flex items-center gap-3 lg:col-start-2 lg:row-start-1 lg:-ml-4 lg:mr-0 lg:mt-0 lg:pl-11 lg:rounded-l-none lg:rounded-r-2xl lg:border-l-0"
      >
        <button
          onClick={() => setMobileOpen(true)}
          className="lg:hidden w-9 h-9 rounded-lg flex items-center justify-center text-shell-muted hover:text-shell-foreground hover:bg-white/10"
           aria-label={tCommon('openMenu')}
        >
          <Menu className="w-5 h-5" />
        </button>
        <Link
          data-shell-mobile-brand
          to="/projects"
           aria-label={`${tCommon('appName')} — ${tCommon('projects', { defaultValue: 'Projects' })}`}
          className="flex-shrink-0 text-shell-foreground lg:hidden"
        >
          <BrandLogo
            markClassName="w-9 h-9 rounded-lg bg-white/95 p-1 shadow-sm"
            wordmarkClassName="hidden xl:block text-sm"
          />
        </Link>
        <div className="hidden sm:block lg:hidden w-px h-8 bg-white/15 flex-shrink-0" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[11px] text-shell-muted">
            {projectName && (
              <span className="flex items-center gap-1 min-w-0">
                {ProjectIcon ? <ProjectIcon className="w-3 h-3 flex-shrink-0" style={{ color: projectColor ?? undefined }} /> : null}
                <span className="truncate">{projectName}</span>
              </span>
            )}
            {projectName && <span aria-hidden>•</span>}
            <span>{sectionLabel}</span>
          </div>
          <div className="flex items-center gap-3 min-w-0">
            {onProjectNameActivate && projectId && projectName ? (
              <button
                type="button"
                data-project-name-activate
                onClick={onProjectNameActivate}
                title={titleIsTruncated ? projectName : undefined}
                aria-label={projectName}
                className="min-w-0 truncate text-left text-sm sm:text-base font-semibold hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
              >
                {displayTitle}
              </button>
            ) : (
              <h1 className="text-sm sm:text-base font-semibold truncate" title={titleIsTruncated ? projectName : undefined} aria-label={titleIsTruncated ? projectName : undefined}>{displayTitle}</h1>
            )}
            {headerMeta}
          </div>
        </div>
        <div className="flex items-center gap-2 [&_.shell-control]:border-white/15 [&_.shell-control]:bg-white/10 [&_.shell-control]:text-shell-muted [&_.shell-control:hover]:text-shell-foreground">
          <ProjectPresenceBadge users={presenceUsers} />
          {headerSearch}
          <NotificationBell />
          <div className="hidden md:block"><LanguageSelector /></div>
          <ThemeToggle />
          <ProfileDropdown />
        </div>
      </header>

      <aside
        data-shell-sidebar
        className="relative z-40 hidden lg:block lg:col-start-1 lg:row-start-1 lg:row-span-2 min-h-0 overflow-hidden rounded-2xl border border-shell-border bg-shell-sidebar shadow-[12px_0_24px_-10px_rgba(3,15,23,0.72),0_16px_40px_rgba(3,15,23,0.24)] lg:border-r-0"
      >
        {sidebar}
      </aside>

      <div data-shell-workspace className="min-h-0 min-w-0 flex-1 flex flex-col lg:col-start-2 lg:row-start-2 lg:pl-3">
        {commandBar && (
          <div className="relative z-20 mx-3 mt-3 flex-shrink-0 rounded-xl border border-border/80 bg-surface-floating/90 shadow-[0_8px_24px_rgba(20,35,50,0.09)] backdrop-blur-xl lg:mx-0">
            {commandBar}
          </div>
        )}

        <main className={`min-h-0 flex-1 mx-3 mt-3 lg:mx-0 ${statusRail ? 'mb-2' : 'mb-3'} ${contentClassName}`}>
          {children}
        </main>

        {statusRail && (
          <div className="mx-3 mb-3 flex-shrink-0 rounded-lg border border-border/70 bg-surface-floating/90 shadow-sm backdrop-blur-xl lg:mx-0">
            {statusRail}
          </div>
        )}
      </div>
    </div>
  )
}
