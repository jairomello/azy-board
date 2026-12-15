import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { CalendarRange, Plug, Search, Settings, Users, Workflow, type LucideIcon } from 'lucide-react'
import type { BoardMode, StatusMappingMode } from '@azy-board/domain'
import { SettingsSectionSlotsContext, SettingsViewLeaveContext, type SettingsViewLeaveSubscribe } from './SettingsSection'
import {
  SETTINGS_GROUPS,
  highlightSettingsText,
  matchesSettingsQuery,
  normalizeSettingsQuery,
  settingsGroupFromHash,
  visibleSettingsSections,
  type SettingsGroupId,
  type SettingsSectionId,
  type SettingsSectionText,
} from '../model/settingsNavigation'

const GROUP_ICONS: Record<SettingsGroupId, LucideIcon> = { geral: Settings, pessoas: Users, fluxo: Workflow, entrega: CalendarRange, integracoes: Plug }

const sectionDomId = (id: SettingsSectionId) => `settings-section-${id}`

// Corpos dos cards indexados pelo id da seção. As refs são estáveis por id para que
// o React só as chame ao montar/desmontar o card, sem laço de atualização.
//
// Guarda de foco: levar o conteúdo de uma seção para o card não pode mover o foco
// para dentro do conteúdo (ex.: o `autoFocus` do campo de uma coluna em edição ao
// voltar ao grupo Fluxo, ou ao aparecer na busca). O foco de antes da montagem é
// anotado quando um card nasce e, se a montagem dos portais o levou para o conteúdo,
// ele é devolvido. Só os links de seção põem o foco no conteúdo, de propósito.
function useSectionSlots(contentRef: RefObject<HTMLElement>) {
  const [slots, setSlots] = useState<Readonly<Record<string, HTMLElement>>>({})
  const refs = useRef(new Map<string, (element: HTMLElement | null) => void>())
  const focusBeforeMount = useRef<Element | null | undefined>(undefined)
  const slotRef = useCallback((id: string) => {
    let ref = refs.current.get(id)
    if (!ref) {
      ref = element => {
        if (element && focusBeforeMount.current === undefined) focusBeforeMount.current = document.activeElement
        setSlots(previous => {
          if ((previous[id] ?? null) === element) return previous
          const next = { ...previous }
          if (element) next[id] = element
          else delete next[id]
          return next
        })
      }
      refs.current.set(id, ref)
    }
    return ref
  }, [])
  // Roda no mesmo commit em que os portais montam, depois do `autoFocus` dos filhos.
  useLayoutEffect(() => {
    const before = focusBeforeMount.current
    if (before === undefined) return
    focusBeforeMount.current = undefined
    const content = contentRef.current
    const active = document.activeElement
    if (!content || active === before || !(active instanceof HTMLElement) || !content.contains(active)) return
    if (before instanceof HTMLElement && before !== document.body && before.isConnected) before.focus({ preventScroll: true })
    else active.blur()
  }, [slots])
  return { slots, slotRef }
}

// Na tela fica o grupo ativo ou, com termo, os resultados da busca.
const SEARCH_VIEW = 'busca'
type SettingsView = SettingsGroupId | typeof SEARCH_VIEW

function Highlighted({ text, query }: { text: string; query: string }) {
  return <>{highlightSettingsText(text, query).map((part, index) => part.match
    ? <mark key={index} className="rounded-sm bg-primary/20 text-inherit">{part.text}</mark>
    : <span key={index}>{part.text}</span>)}</>
}

interface Props {
  boardMode: BoardMode
  /** Modo mapeado (#35): a seção de colunas vira o editor "Colunas e status". */
  statusMappingMode?: StatusMappingMode
  /** Blocos de seções (`*SettingsSections`): o conteúdo vai por portal para os cards. */
  children: ReactNode
}

/**
 * P9 — casca de navegação das Configurações do projeto: grupos na lateral (faixa
 * horizontal rolável abaixo de `md`), busca, grupo ativo no hash da URL e seções
 * abertas em cards. Não conhece ações nem dados das seções.
 */
export function SettingsNavigationLayout({ boardMode, statusMappingMode, children }: Props) {
  const { t } = useTranslation(['settings', 'common'])
  const location = useLocation()
  const activeGroup = settingsGroupFromHash(location.hash)
  const [query, setQuery] = useState('')
  const searching = normalizeSettingsQuery(query) !== ''
  const rootRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const groupsListRef = useRef<HTMLUListElement>(null)
  const { slots, slotRef } = useSectionSlots(contentRef)

  // Troca de grupo por qualquer caminho (link, hash, voltar/avançar) tem o mesmo
  // efeito do clique no link de grupo: o conteúdo continua o da visão anterior por
  // um commit (sem pintura) enquanto o elemento focado nele perde o foco — e salva,
  // nos campos que gravam ao sair — e os diálogos abertos a partir das seções são
  // fechados como cancelados. Só então as seções saem e os portais mudam de lugar.
  const desiredView: SettingsView = searching ? SEARCH_VIEW : activeGroup
  const [shownView, setShownView] = useState<SettingsView>(desiredView)
  const leaving = shownView !== desiredView
  const shownQuery = useRef(query)
  const contentSearching = shownView === SEARCH_VIEW
  const contentQuery = contentSearching ? (leaving ? shownQuery.current : query) : ''
  const leaveListeners = useRef(new Set<() => void>())
  const subscribeLeave = useCallback<SettingsViewLeaveSubscribe>(listener => {
    leaveListeners.current.add(listener)
    return () => { leaveListeners.current.delete(listener) }
  }, [])
  useLayoutEffect(() => {
    if (!leaving) {
      if (contentSearching) shownQuery.current = query
      return
    }
    const content = contentRef.current
    const active = document.activeElement
    if (content && active instanceof HTMLElement && content.contains(active)) active.blur()
    for (const listener of [...leaveListeners.current]) listener()
    setShownView(desiredView)
  })

  const groupText: Record<SettingsGroupId, { label: string; description: string }> = {
    geral: { label: t('settings:settingsGroupGeneral'), description: t('settings:settingsGroupGeneralDescription') },
    pessoas: { label: t('settings:settingsGroupPeople'), description: t('settings:settingsGroupPeopleDescription') },
    fluxo: { label: t('settings:settingsGroupWorkflow'), description: t('settings:settingsGroupWorkflowDescription') },
    entrega: { label: t('settings:settingsGroupDelivery'), description: t('settings:settingsGroupDeliveryDescription') },
    integracoes: { label: t('settings:integrations'), description: t('settings:settingsGroupIntegrationsDescription') },
  }
  const sectionText: Record<SettingsSectionId, SettingsSectionText> = {
    'board-format': { title: t('settings:boardFormat'), description: t('settings:settingsSectionBoardFormatDescription'), keywords: t('settings:settingsSectionBoardFormatKeywords') },
    appearance: { title: t('common:appearance.choose'), description: t('settings:settingsSectionAppearanceDescription'), keywords: t('settings:settingsSectionAppearanceKeywords') },
    visibility: { title: t('settings:projectVisibility'), description: t('settings:settingsSectionVisibilityDescription'), keywords: t('settings:settingsSectionVisibilityKeywords') },
    manager: { title: t('settings:projectManager'), description: t('settings:settingsSectionManagerDescription'), keywords: t('settings:settingsSectionManagerKeywords') },
    'members-squads': { title: t('settings:membersAndSquads'), description: t('settings:settingsSectionMembersDescription'), keywords: t('settings:settingsSectionMembersKeywords') },
    columns: statusMappingMode === 'MAPPED'
      ? { title: t('settings:columnsAndStatuses'), description: t('settings:settingsSectionColumnsMappedDescription'), keywords: t('settings:settingsSectionColumnsKeywords') }
      : { title: t('settings:columns'), description: t('settings:settingsSectionColumnsDescription'), keywords: t('settings:settingsSectionColumnsKeywords') },
    checklists: { title: t('settings:advancedChecklists'), description: t('settings:settingsSectionChecklistsDescription'), keywords: t('settings:settingsSectionChecklistsKeywords') },
    planning: { title: t('settings:planning'), description: t('settings:settingsSectionPlanningDescription'), keywords: t('settings:settingsSectionPlanningKeywords') },
    modules: { title: t('settings:modules'), description: t('settings:settingsSectionModulesDescription'), keywords: t('settings:settingsSectionModulesKeywords') },
    sprints: { title: t('settings:sprints'), description: t('settings:settingsSectionSprintsDescription'), keywords: t('settings:settingsSectionSprintsKeywords') },
    versions: { title: t('settings:versions'), description: t('settings:settingsSectionVersionsDescription'), keywords: t('settings:settingsSectionVersionsKeywords') },
    'cost-centers': { title: t('settings:costCenters'), description: t('settings:settingsSectionCostCentersDescription'), keywords: t('settings:settingsSectionCostCentersKeywords') },
    integrations: { title: t('settings:integrations'), description: t('settings:settingsSectionIntegrationsDescription'), keywords: t('settings:settingsSectionIntegrationsKeywords') },
  }

  const groups = useMemo(() => SETTINGS_GROUPS.map(group => ({ id: group.id, sections: visibleSettingsSections(group.id, boardMode) })), [boardMode])
  const shown: Array<{ id: SettingsSectionId; group: SettingsGroupId }> = shownView === SEARCH_VIEW
    ? groups.flatMap(group => group.sections.filter(id => matchesSettingsQuery(sectionText[id], contentQuery)).map(id => ({ id, group: group.id })))
    : (groups.find(group => group.id === shownView)?.sections ?? []).map(id => ({ id, group: shownView }))
  const highlight = contentSearching ? contentQuery.trim() : ''

  // Ao trocar de grupo com a página rolada, volta ao topo da navegação.
  const previousGroup = useRef(activeGroup)
  useEffect(() => {
    if (previousGroup.current === activeGroup) return
    previousGroup.current = activeGroup
    const root = rootRef.current
    if (root && root.getBoundingClientRect().top < 0) root.scrollIntoView?.({ block: 'start' })
  }, [activeGroup])

  // Na faixa horizontal (abaixo de md) o grupo ativo pode estar fora da parte visível:
  // ao abrir e ao trocar de grupo, a faixa rola até ele. Na lateral não há o que rolar.
  useEffect(() => {
    if (searching) return
    groupsListRef.current?.querySelector<HTMLElement>('a[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [activeGroup, searching])

  function goToSection(id: SettingsSectionId) {
    const section = document.getElementById(sectionDomId(id))
    if (!section) return
    section.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
    section.focus({ preventScroll: true })
  }

  return <>
    <div ref={rootRef} className="grid gap-4 md:grid-cols-[240px_minmax(0,1fr)] md:items-start md:gap-6">
      <nav aria-label={t('settings:settingsNavLabel')} className="min-w-0 rounded-lg border border-border bg-card p-2 md:sticky md:top-0">
        <div className="relative mb-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            name="settings-search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            aria-label={t('settings:settingsSearchPlaceholder')}
            placeholder={t('settings:settingsSearchPlaceholder')}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            data-form-type="other"
            data-lpignore="true"
            data-1p-ignore="true"
            data-bwignore="true"
            className="w-full min-w-0 rounded-md border border-input bg-background py-2 pl-9 pr-3 text-sm text-foreground transition placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <ul ref={groupsListRef} aria-label={t('settings:settingsNavGroupsLabel')} className="flex gap-1 overflow-x-auto md:flex-col md:overflow-visible">
          {groups.map(group => {
            const Icon = GROUP_ICONS[group.id]
            const current = !searching && group.id === activeGroup
            return <li key={group.id} className="shrink-0 md:shrink">
              <Link
                to={{ pathname: location.pathname, search: location.search, hash: `#${group.id}` }}
                aria-current={current ? 'page' : undefined}
                onClick={() => setQuery('')}
                className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md md:whitespace-normal px-2.5 py-2 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary ${current ? 'bg-primary/10 font-semibold text-primary' : 'text-foreground hover:bg-muted'}`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0">{groupText[group.id].label}</span>
                <span data-settings-group-count aria-hidden="true" className="ml-auto pl-2 text-xs font-normal text-muted-foreground">{group.sections.length}</span>
              </Link>
              {current && group.sections.length > 1 && (
                <ul aria-label={t('settings:settingsNavSectionsOf', { group: groupText[group.id].label })} className="hidden md:flex flex-col pb-1 pl-8 pt-0.5">
                  {group.sections.map(id => <li key={id}>
                    <button type="button" onClick={() => goToSection(id)} className="w-full rounded-md px-1.5 py-1 text-left text-xs text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary">
                      {sectionText[id].title}
                    </button>
                  </li>)}
                </ul>
              )}
            </li>
          })}
        </ul>
      </nav>

      {/* Não é <main>: o AppShell já tem o landmark principal da página. */}
      <div ref={contentRef} data-settings-content className="min-w-0 space-y-4">
        {shownView === SEARCH_VIEW
          ? <div>
            <h2 className="text-lg font-semibold text-foreground">{t('settings:settingsSearchResults')}</h2>
            <p aria-live="polite" className="mt-0.5 text-sm text-muted-foreground">
              {shown.length ? t('settings:settingsSearchCount', { count: shown.length, query: contentQuery.trim() }) : t('settings:settingsSearchEmpty', { query: contentQuery.trim() })}
            </p>
          </div>
          : <div>
            <h2 className="text-lg font-semibold text-foreground">{groupText[shownView].label}</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">{groupText[shownView].description}</p>
          </div>}

        {shown.map(({ id, group }) => <div key={id} className="space-y-1.5">
          {contentSearching && <p data-settings-result-group className="text-xs font-medium text-muted-foreground">{groupText[group].label}</p>}
          <section
            id={sectionDomId(id)}
            data-settings-section={id}
            // Nome acessível pelo texto puro: o destaque da busca (<mark>) não o altera.
            aria-label={sectionText[id].title}
            tabIndex={-1}
            className="scroll-mt-4 overflow-hidden rounded-lg border border-border bg-card outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <header className="border-b border-border px-4 py-3">
              <h3 className="text-sm font-semibold text-foreground"><Highlighted text={sectionText[id].title} query={highlight} /></h3>
              <p className="mt-0.5 text-xs text-muted-foreground"><Highlighted text={sectionText[id].description} query={highlight} /></p>
            </header>
            <div ref={slotRef(id)} data-settings-section-body className="min-w-0 p-4" />
          </section>
        </div>)}
      </div>
    </div>

    <SettingsViewLeaveContext.Provider value={subscribeLeave}>
      <SettingsSectionSlotsContext.Provider value={slots}>{children}</SettingsSectionSlotsContext.Provider>
    </SettingsViewLeaveContext.Provider>
  </>
}
