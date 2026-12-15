import { useCallback, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { BoardMode, StatusMappingMode } from '@azy-board/domain'
import { SettingsSectionSlotsContext, SettingsViewLeaveContext, type SettingsViewLeaveSubscribe } from './SettingsSection'
import {
  settingsGroupFromHash,
  visibleSettingsSections,
  type SettingsGroupId,
  type SettingsSectionId,
} from '../model/settingsNavigation'

const sectionDomId = (id: SettingsSectionId) => `settings-section-${id}`

// Portais das seções: a troca de grupo mantém o conteúdo montado e só muda o
// card exibido. A guarda de foco evita que um `autoFocus` de campo leve o foco
// para dentro do conteúdo ao voltar para um grupo.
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

interface Props {
  boardMode: BoardMode
  /** Modo mapeado: a seção de colunas vira o editor "Colunas e status". */
  statusMappingMode?: StatusMappingMode
  /** Blocos de seções (`*SettingsSections`): o conteúdo vai por portal para os cards. */
  children: ReactNode
}

/**
 * Conteúdo das Configurações do projeto, sem navegação interna. O grupo ativo
 * vem do hash da URL e é escolhido no submenu da sidebar; a troca de grupo
 * mantém os rascunhos e o comportamento de gravação/fechamento ao sair.
 */
export function SettingsContentLayout({ boardMode, statusMappingMode, children }: Props) {
  const { t } = useTranslation(['settings', 'common'])
  const location = useLocation()
  const activeGroup = settingsGroupFromHash(location.hash)
  const [shownGroup, setShownGroup] = useState<SettingsGroupId>(activeGroup)
  const contentRef = useRef<HTMLDivElement>(null)
  const { slots, slotRef } = useSectionSlots(contentRef)
  const leaveListeners = useRef(new Set<() => void>())
  const subscribeLeave = useCallback<SettingsViewLeaveSubscribe>(listener => {
    leaveListeners.current.add(listener)
    return () => { leaveListeners.current.delete(listener) }
  }, [])

  useLayoutEffect(() => {
    if (shownGroup === activeGroup) return
    const content = contentRef.current
    const active = document.activeElement
    if (content && active instanceof HTMLElement && content.contains(active)) active.blur()
    for (const listener of [...leaveListeners.current]) listener()
    setShownGroup(activeGroup)
  })

  const groupText: Record<SettingsGroupId, { label: string; description: string }> = {
    geral: { label: t('settings:settingsGroupGeneral'), description: t('settings:settingsGroupGeneralDescription') },
    pessoas: { label: t('settings:settingsGroupPeople'), description: t('settings:settingsGroupPeopleDescription') },
    fluxo: { label: t('settings:settingsGroupWorkflow'), description: t('settings:settingsGroupWorkflowDescription') },
    entrega: { label: t('settings:settingsGroupDelivery'), description: t('settings:settingsGroupDeliveryDescription') },
    integracoes: { label: t('settings:integrations'), description: t('settings:settingsGroupIntegrationsDescription') },
  }

  const sectionText: Record<SettingsSectionId, { title: string; description: string }> = {
    'board-format': { title: t('settings:boardFormat'), description: t('settings:settingsSectionBoardFormatDescription') },
    appearance: { title: t('common:appearance.choose'), description: t('settings:settingsSectionAppearanceDescription') },
    visibility: { title: t('settings:projectVisibility'), description: t('settings:settingsSectionVisibilityDescription') },
    manager: { title: t('settings:projectManager'), description: t('settings:settingsSectionManagerDescription') },
    'members-squads': { title: t('settings:membersAndSquads'), description: t('settings:settingsSectionMembersDescription') },
    columns: statusMappingMode === 'MAPPED'
      ? { title: t('settings:columnsAndStatuses'), description: t('settings:settingsSectionColumnsMappedDescription') }
      : { title: t('settings:columns'), description: t('settings:settingsSectionColumnsDescription') },
    checklists: { title: t('settings:advancedChecklists'), description: t('settings:settingsSectionChecklistsDescription') },
    planning: { title: t('settings:planning'), description: t('settings:settingsSectionPlanningDescription') },
    modules: { title: t('settings:modules'), description: t('settings:settingsSectionModulesDescription') },
    sprints: { title: t('settings:sprints'), description: t('settings:settingsSectionSprintsDescription') },
    versions: { title: t('settings:versions'), description: t('settings:settingsSectionVersionsDescription') },
    'cost-centers': { title: t('settings:costCenters'), description: t('settings:settingsSectionCostCentersDescription') },
    integrations: { title: t('settings:integrations'), description: t('settings:settingsSectionIntegrationsDescription') },
  }

  const sections = visibleSettingsSections(shownGroup, boardMode)

  return <>
    <div ref={contentRef} data-settings-content className="min-w-0 space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-foreground">{groupText[shownGroup].label}</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">{groupText[shownGroup].description}</p>
      </div>

      {sections.map(id => <div key={id} className="space-y-1.5">
        <section
          id={sectionDomId(id)}
          data-settings-section={id}
          aria-label={sectionText[id].title}
          tabIndex={-1}
          className="scroll-mt-4 overflow-hidden rounded-lg border border-border bg-card outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <header className="border-b border-border px-4 py-3">
            <h3 className="text-sm font-semibold text-foreground">{sectionText[id].title}</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">{sectionText[id].description}</p>
          </header>
          <div ref={slotRef(id)} data-settings-section-body className="min-w-0 p-4" />
        </section>
      </div>)}
    </div>

    <SettingsViewLeaveContext.Provider value={subscribeLeave}>
      <SettingsSectionSlotsContext.Provider value={slots}>{children}</SettingsSectionSlotsContext.Provider>
    </SettingsViewLeaveContext.Provider>
  </>
}
