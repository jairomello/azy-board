import { useTranslation } from 'react-i18next'
import type { BoardMode } from '@azy-board/domain'
import { VisibilityToggles } from '../../../components/VisibilityToggles'
import { AppearancePicker } from '../../../components/AppearancePicker'
import { ProjectPlanningFields } from '../../../components/ProjectPlanningFields'
import { SettingsSection, useSettingsViewLeave } from './SettingsSection'
import type { Manager, Member } from '../model/types'

interface GeneralSettingsProps {
  boardMode: BoardMode
  isRestricted: boolean
  isHidden: boolean
  advancedChecklists: boolean
  hideModules: boolean
  hideEpics: boolean
  startDate: string
  plannedEndDate: string
  plannedPoints: string
  plannedHours: string
  scope: string
  icon: string | null
  color: string | null
  manager: Manager | null
  managerUserId: string
  members: Member[]
  isAdmin: boolean
  /** Dados do projeto carregados; ausente = carregados (telas e testes que não informam). */
  formReady?: boolean
  openSections: Set<string>
  onToggleSection: (id: string) => void
  onBoardModeChange: (mode: BoardMode) => void
  onAppearanceChange: (value: { icon: string | null; color: string | null }) => void
  savingAppearance: boolean
  appearanceError: string
  onVisibilityChange: (field: 'isRestricted' | 'isHidden', value: boolean) => void
  onAdvancedChecklistsChange: (value: boolean) => void
  onPlanningChange: (field: string, value: string | number | null) => void
  onPlanningFieldChange: (field: 'startDate' | 'plannedEndDate' | 'plannedPoints' | 'plannedHours', value: string) => void
  onManagerChange: (value: string) => void
  onScopeChange: (value: string) => void
  pendingBoardMode: BoardMode | null
  savingBoardMode: boolean
  boardModeError: string
  savingVisibility: boolean
  visibilityError: string
  savingAdvancedChecklists: boolean
  advancedChecklistsError: string
  savingPlanning: boolean
  planningError: string
  savingManager: boolean
  managerError?: string
  onConfirmBoardMode: () => void
  onCancelBoardMode: () => void
  onSaveManager: () => void
  /** T61 — opções de ocultar módulos/épicos. */
  onCollapseChange: (field: 'hideModules' | 'hideEpics', value: boolean) => void
  pendingCollapse: 'hideModules' | 'hideEpics' | null
  savingCollapse: boolean
  collapseError: string
  onConfirmCollapse: () => void
  onCancelCollapse: () => void
}

export function GeneralSettingsSections({
  boardMode, isRestricted, isHidden, advancedChecklists, hideModules, hideEpics, startDate, plannedEndDate, plannedPoints, plannedHours,
  scope, icon, color, manager, managerUserId, members, isAdmin, formReady = true, openSections, onToggleSection,
  onBoardModeChange, onAppearanceChange, savingAppearance, appearanceError, onVisibilityChange, onAdvancedChecklistsChange, onPlanningChange, onPlanningFieldChange, onManagerChange, onScopeChange,
  pendingBoardMode, savingBoardMode, boardModeError, savingVisibility, visibilityError,
  savingAdvancedChecklists, advancedChecklistsError, savingPlanning, planningError, savingManager, managerError, onConfirmBoardMode, onCancelBoardMode, onSaveManager,
  onCollapseChange, pendingCollapse, savingCollapse, collapseError, onConfirmCollapse, onCancelCollapse,
}: GeneralSettingsProps) {
  const { t } = useTranslation(['settings', 'common'])
  const section = (id: string) => ({ isOpen: openSections.has(id), onToggle: onToggleSection })
  // Sem os dados do projeto os campos estão vazios: ficam desabilitados (sem o aviso de
  // "somente administradores", que é sobre permissão) até o projeto chegar.
  const editable = isAdmin && formReady
  // Trocar de grupo fecha as confirmações abertas como canceladas: nada é gravado.
  useSettingsViewLeave(() => {
    if (pendingBoardMode) onCancelBoardMode()
    if (pendingCollapse) onCancelCollapse()
  })

  return <>
    <SettingsSection id="board-format" title={t('settings:boardFormat')} {...section('board-format')}>
      <p className="text-sm text-muted-foreground mb-4">{t('settings:boardFormatDescription')}</p>
      <div className="flex flex-col sm:flex-row gap-3">
        <label className={`flex-1 rounded-lg border p-3 cursor-pointer transition ${boardMode === 'SIMPLE' ? 'border-primary bg-primary/5' : 'border-border'}`}>
          <input type="radio" name="board-mode" value="SIMPLE" checked={boardMode === 'SIMPLE'} disabled={!editable || savingBoardMode} onChange={() => onBoardModeChange('SIMPLE')} className="sr-only" />
          <span className="block text-sm font-semibold text-foreground">{t('settings:simple')}</span>
          <span className="block text-xs text-muted-foreground mt-1">{t('settings:simpleBoardDescription')}</span>
        </label>
        <label className={`flex-1 rounded-lg border p-3 cursor-pointer transition ${boardMode === 'HIERARCHICAL' ? 'border-primary bg-primary/5' : 'border-border'}`}>
          <input type="radio" name="board-mode" value="HIERARCHICAL" checked={boardMode === 'HIERARCHICAL'} disabled={!editable || savingBoardMode} onChange={() => onBoardModeChange('HIERARCHICAL')} className="sr-only" />
          <span className="block text-sm font-semibold text-foreground">{t('settings:hierarchical')}</span>
          <span className="block text-xs text-muted-foreground mt-1">{t('settings:hierarchicalBoardDescription')}</span>
        </label>
      </div>
      {boardMode === 'HIERARCHICAL' && (
        <div className="mt-4 space-y-2 border-t border-border pt-4">
          <p className="text-sm text-muted-foreground">{t('settings:hierarchyLevelsDescription')}</p>
          <label className="flex items-start gap-3 cursor-pointer">
            <input type="checkbox" checked={hideModules} disabled={!editable || savingCollapse} onChange={event => onCollapseChange('hideModules', event.target.checked)} className="mt-0.5 h-4 w-4 accent-primary" />
            <span className="text-sm text-foreground">{t('settings:hideModules')}</span>
          </label>
          <label className="flex items-start gap-3 cursor-pointer">
            <input type="checkbox" checked={hideEpics} disabled={!editable || savingCollapse} onChange={event => onCollapseChange('hideEpics', event.target.checked)} className="mt-0.5 h-4 w-4 accent-primary" />
            <span className="text-sm text-foreground">{t('settings:hideEpics')}</span>
          </label>
          {collapseError && <p className="text-sm text-destructive">{collapseError}</p>}
        </div>
      )}
      {!isAdmin && <p className="text-xs text-muted-foreground mt-3">{t('settings:adminOnly')}</p>}
      {boardModeError && <p className="text-sm text-destructive mt-3">{boardModeError}</p>}
    </SettingsSection>

    <SettingsSection id="appearance" title={t('common:appearance.choose')} {...section('appearance')}>
      <p className="text-sm text-muted-foreground mb-4">{t('settings:projectAppearanceDescription')}</p>
      <AppearancePicker icon={icon} color={color} onChange={onAppearanceChange} disabled={!editable || savingAppearance} />
      {!isAdmin && <p className="text-xs text-muted-foreground mt-3">{t('settings:adminOnly')}</p>}
      {appearanceError && <p className="text-sm text-destructive mt-3">{appearanceError}</p>}
    </SettingsSection>

    <SettingsSection id="visibility" title={t('settings:projectVisibility')} {...section('visibility')}>
      <p className="text-sm text-muted-foreground mb-4">{t('settings:projectVisibilityDescription')}</p>
      <VisibilityToggles restricted={isRestricted} hidden={isHidden}
        onChangeRestricted={value => onVisibilityChange('isRestricted', value)} onChangeHidden={value => onVisibilityChange('isHidden', value)}
        restrictedLabel={t('settings:visibilityRestricted')} restrictedHint={t('settings:visibilityRestrictedDescription')}
        hiddenLabel={t('settings:visibilityHidden')} hiddenHint={t('settings:visibilityHiddenDescription')}
        restrictedId="project-restricted" hiddenId="project-hidden" disabled={!editable || savingVisibility} />
      {!isAdmin && <p className="text-xs text-muted-foreground mt-3">{t('settings:adminOnly')}</p>}
      {visibilityError && <p className="text-sm text-destructive mt-3">{visibilityError}</p>}
    </SettingsSection>

    <SettingsSection id="checklists" title={t('settings:advancedChecklists')} {...section('checklists')}>
      <p className="text-sm text-muted-foreground mb-4">{t('settings:advancedChecklistsDescription')}</p>
      <label className="flex items-start gap-3 cursor-pointer">
        <input
          type="checkbox"
          role="switch"
          aria-checked={advancedChecklists}
          checked={advancedChecklists}
          disabled={!editable || savingAdvancedChecklists}
          onChange={event => onAdvancedChecklistsChange(event.target.checked)}
          className="mt-0.5 h-4 w-4 accent-primary"
        />
        <span>
          <span className="block text-sm font-medium text-foreground">{t('settings:advancedChecklistsToggle')}</span>
          <span className="block text-xs text-muted-foreground mt-1">{t('settings:advancedChecklistsHint')}</span>
        </span>
      </label>
      {!isAdmin && <p className="text-xs text-muted-foreground mt-3">{t('settings:adminOnly')}</p>}
      {advancedChecklistsError && <p className="text-sm text-destructive mt-3">{advancedChecklistsError}</p>}
    </SettingsSection>

    <SettingsSection id="planning" title={t('settings:planning')} {...section('planning')}>
      <p className="text-sm text-muted-foreground mb-4">{t('settings:planningDescription')}</p>
      <ProjectPlanningFields
        startDate={startDate}
        plannedEndDate={plannedEndDate}
        plannedPoints={plannedPoints}
        plannedHours={plannedHours}
        scope={scope}
        isAdmin={isAdmin}
        loading={!formReady}
        saving={savingPlanning}
        error={planningError}
        onPlanningChange={onPlanningChange}
        onPlanningFieldChange={onPlanningFieldChange}
        onScopeChange={onScopeChange}
      />
    </SettingsSection>

    <SettingsSection id="manager" title={t('settings:projectManager')} {...section('manager')}>
      {manager && <div className="mb-3 flex items-center gap-3 bg-card border border-border rounded-lg px-4 py-3"><div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center text-sm font-medium text-foreground flex-shrink-0">{manager.name[0]?.toUpperCase()}</div><div><p className="text-sm font-medium text-foreground">{manager.name}</p><p className="text-xs text-muted-foreground">{manager.email}</p></div></div>}
      {isAdmin && <div className="flex gap-3"><select value={managerUserId} disabled={!formReady} onChange={e => onManagerChange(e.target.value)} className="flex-1 rounded-lg border border-input bg-background px-3 py-2 text-sm"><option value="">{t('settings:noManager')}</option>{members.map(member => <option key={member.userId} value={member.userId}>{member.name} ({member.email})</option>)}</select><button onClick={onSaveManager} disabled={savingManager || !formReady} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">{savingManager ? 'Salvando...' : 'Salvar'}</button></div>}
      {managerError && <p className="text-sm text-destructive mt-3">{managerError}</p>}
    </SettingsSection>

    {pendingBoardMode === 'SIMPLE' && <div className="fixed inset-0 z-50 flex items-center justify-center p-4"><div className="absolute inset-0 bg-black/50" onClick={onCancelBoardMode} /><div role="dialog" aria-modal="true" aria-labelledby="simple-mode-title" className="relative bg-card border border-border rounded-xl shadow-2xl w-full max-w-md p-6"><h3 id="simple-mode-title" className="font-semibold text-foreground mb-2">{t('settings:simpleBoardQuestion')}</h3><p className="text-sm text-muted-foreground mb-4">{t('settings:simpleBoardConversionDescription')}</p><div className="flex gap-2 justify-end"><button onClick={onCancelBoardMode} disabled={savingBoardMode} className="px-3 py-1.5 text-sm bg-muted text-muted-foreground rounded-lg">{t('common:cancel')}</button><button onClick={onConfirmBoardMode} disabled={savingBoardMode} className="px-4 py-1.5 text-sm bg-primary text-primary-foreground rounded-lg">{savingBoardMode ? t('settings:converting') : t('settings:confirmConversion')}</button></div></div></div>}

    {pendingCollapse && <div className="fixed inset-0 z-50 flex items-center justify-center p-4"><div className="absolute inset-0 bg-black/50" onClick={onCancelCollapse} /><div role="dialog" aria-modal="true" aria-labelledby="collapse-title" className="relative bg-card border border-border rounded-xl shadow-2xl w-full max-w-md p-6"><h3 id="collapse-title" className="font-semibold text-foreground mb-2">{t('settings:collapseConfirmTitle')}</h3><p className="text-sm text-muted-foreground mb-4">{t('settings:collapseConfirmDescription')}</p><div className="flex gap-2 justify-end"><button onClick={onCancelCollapse} disabled={savingCollapse} className="px-3 py-1.5 text-sm bg-muted text-muted-foreground rounded-lg">{t('common:cancel')}</button><button onClick={onConfirmCollapse} disabled={savingCollapse} className="px-4 py-1.5 text-sm bg-primary text-primary-foreground rounded-lg">{savingCollapse ? t('common:loading') : t('settings:collapseConfirm')}</button></div></div></div>}
  </>
}
