import { Suspense, lazy, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ApiError, api } from '../../lib/api'
import { buildSettingsHandlers } from '../../lib/realtimeEvents'
import { useWebSocket } from '../../hooks/useWebSocket'
import { AppShell } from '../../components/AppShell'
import { useToast } from '../../components/Toast'
import type { BoardMode, ColumnBaseStatus } from '@azy-board/domain'
import { useProjectSettingsData, type ProjectPatch, type SettingsSectionName } from './hooks/useProjectSettingsData'
import { runDeleteMutation } from './model/behavior'
import type { Column, CostCenter, Member, MemberBatchResult, Module, ProjectVersion, SettingsProject, Sprint, Squad } from './model/types'
import { GeneralSettingsSections } from './components/GeneralSettingsSections'
import { OrganizationSettingsSections } from './components/OrganizationSettingsSections'
import { DeliverySettingsSections } from './components/DeliverySettingsSections'
import { WhenSettingsSectionShown } from './components/SettingsSection'
import type { StatusMappingConversion, StatusMappingEntry } from './components/statusMappingText'
import { SettingsNavigationLayout } from './components/SettingsNavigationLayout'

// Integrações (Teams e MCP) só carregam o código e as consultas quando a seção aparece.
const IntegrationSettingsSections = lazy(async () => ({ default: (await import('./components/IntegrationSettingsSections')).IntegrationSettingsSections }))

export type { ProjectVersion } from './model/types'

const SETTINGS_SECTIONS: SettingsSectionName[] = ['columns', 'members', 'squads', 'modules', 'versions', 'costCenters', 'sprints', 'project']
function isSettingsSection(section: string): section is SettingsSectionName {
  return SETTINGS_SECTIONS.includes(section as SettingsSectionName)
}

// P9: as seções ficam sempre abertas nos cards da navegação por grupos
// (`SettingsNavigationLayout`); o estado de sanfona só vale para blocos de seções
// renderizados isoladamente, fora da tela.
const SECTIONS_ALWAYS_OPEN = { openSections: new Set<string>(), onToggleSection: () => {} }

/**
 * Trocar de projeto sem sair da tela (voltar/avançar entre as configurações de dois
 * projetos) remonta tudo: formulário, confirmações, erros e rascunhos são do projeto, e
 * a resposta de uma gravação do projeto anterior não escreve no novo.
 */
export default function ProjectSettingsScreen() {
  const { projectId } = useParams<{ projectId: string }>()
  return <ProjectSettingsContent key={projectId} />
}

function ProjectSettingsContent() {
  const { projectId } = useParams<{ projectId: string }>(); const { t } = useTranslation(['settings', 'common'])
  const { user, ...data } = useProjectSettingsData(projectId)
  const { toast } = useToast()
  // Formulário do projeto ainda sem os dados dele (carregando ou com erro na consulta):
  // nada grava a partir dele, para não gravar campos vazios. Ausente (testes que simulam o
  // hook) vale como pronto.
  const formReady = data.formReady !== false
  const { projectName, manager, managerUserId, boardMode, isRestricted, isHidden, advancedChecklists, hideModules, hideEpics, startDate, plannedEndDate, plannedPoints, plannedHours, scope, icon, color, columns, members, squads, modules, versions, costCenters, sprints, isAdmin } = data
  const [pendingBoardMode, setPendingBoardMode] = useState<BoardMode | null>(null)
  const [pendingCollapse, setPendingCollapse] = useState<'hideModules' | 'hideEpics' | null>(null)
  const [savingCollapse, setSavingCollapse] = useState(false); const [collapseError, setCollapseError] = useState('')
  const [savingBoardMode, setSavingBoardMode] = useState(false); const [boardModeError, setBoardModeError] = useState(''); const [savingVisibility, setSavingVisibility] = useState(false); const [visibilityError, setVisibilityError] = useState(''); const [savingAdvancedChecklists, setSavingAdvancedChecklists] = useState(false); const [advancedChecklistsError, setAdvancedChecklistsError] = useState(''); const [savingPlanning, setSavingPlanning] = useState(false); const [planningError, setPlanningError] = useState('');   const [savingManager, setSavingManager] = useState(false); const [managerError, setManagerError] = useState(''); const [savingAppearance, setSavingAppearance] = useState(false); const [appearanceError, setAppearanceError] = useState('')

  // Eventos do projeto invalidam a consulta da seção de Settings afetada.
  // Seções fora de Settings (ex.: tags) são ignoradas aqui — o board cuida delas.
  const _syncState = useWebSocket(projectId ?? null, buildSettingsHandlers(section => {
    if (isSettingsSection(section)) void data.invalidate(section)
  }), () => { void data.invalidateAll() })

  async function saveBoardMode(nextMode: BoardMode) { if (!projectId || !isAdmin || !formReady) return; setSavingBoardMode(true); setBoardModeError(''); try { const body: ProjectPatch = { boardMode: nextMode }; const updated = await api.patch<SettingsProject>(`/projects/${projectId}`, body); data.setBoardMode(nextMode); void data.applyProject(updated, body); setPendingBoardMode(null) } catch (error) { setBoardModeError(error instanceof Error ? error.message : 'Não foi possível alterar o formato do board') } finally { setSavingBoardMode(false) } }
  async function saveVisibility(field: 'isRestricted' | 'isHidden', value: boolean) { if (!projectId || !isAdmin || !formReady) return; const previous = field === 'isRestricted' ? isRestricted : isHidden; const apply = field === 'isRestricted' ? data.setIsRestricted : data.setIsHidden; apply(value); setSavingVisibility(true); setVisibilityError(''); const body: ProjectPatch = { [field]: value }; try { const updated = await api.patch<SettingsProject>(`/projects/${projectId}`, body); void data.applyProject(updated, body) } catch (error) { apply(data.serverValue?.(field) ?? previous); setVisibilityError(error instanceof Error ? error.message : t('settings:visibilitySaveError')) } finally { setSavingVisibility(false) } }
  async function saveAdvancedChecklists(value: boolean) { if (!projectId || !isAdmin || !formReady) return; const previous = advancedChecklists; data.setAdvancedChecklists(value); setSavingAdvancedChecklists(true); setAdvancedChecklistsError(''); try { const body: ProjectPatch = { advancedChecklists: value }; const updated = await api.patch<SettingsProject>(`/projects/${projectId}`, body); void data.applyProject(updated, body) } catch (error) { data.setAdvancedChecklists(data.serverValue?.('advancedChecklists') ?? previous); setAdvancedChecklistsError(error instanceof Error ? error.message : t('settings:advancedChecklistsSaveError')) } finally { setSavingAdvancedChecklists(false) } }
  // T61 — ocultar módulos/épicos. Ligar recolhe níveis (destrutivo): pede confirmação.
  async function saveCollapse(field: 'hideModules' | 'hideEpics', value: boolean) { if (!projectId || !isAdmin || !formReady) return; const apply = field === 'hideModules' ? data.setHideModules : data.setHideEpics; const previous = field === 'hideModules' ? hideModules : hideEpics; apply(value); setSavingCollapse(true); setCollapseError(''); const body: ProjectPatch = { [field]: value }; try { const updated = await api.patch<SettingsProject>(`/projects/${projectId}`, body); void data.applyProject(updated, body); await data.invalidate('modules') } catch (error) { apply(data.serverValue?.(field) ?? previous); setCollapseError(error instanceof Error ? error.message : t('settings:collapseSaveError')) } finally { setSavingCollapse(false) } }
  function requestCollapse(field: 'hideModules' | 'hideEpics', value: boolean) { if (value) setPendingCollapse(field); else void saveCollapse(field, value) }
  async function confirmCollapse() { if (!pendingCollapse) return; const field = pendingCollapse; await saveCollapse(field, true); setPendingCollapse(null) }
  // Falha ao gravar data ou estimativa: o campo volta ao valor do servidor. O escopo (texto
  // rico) mantém o texto digitado e mostra o erro.
  function revertPlanning(field: string) {
    const setters: Record<string, ((value: string) => void) | undefined> = { startDate: data.setStartDate, plannedEndDate: data.setPlannedEndDate, plannedPoints: data.setPlannedPoints, plannedHours: data.setPlannedHours }
    const server = field in setters ? data.serverValue?.(field as 'startDate') : undefined
    if (typeof server === 'string') setters[field]?.(server)
  }
  async function savePlanning(field: string, value: string | number | null) { if (!projectId || !isAdmin || !formReady) return; setSavingPlanning(true); setPlanningError(''); const body = { [field]: value } as ProjectPatch; try { const updated = await api.patch<SettingsProject>(`/projects/${projectId}`, body); void data.applyProject(updated, body) } catch (error) { revertPlanning(field); setPlanningError(error instanceof Error ? error.message : t('settings:planningSaveError')) } finally { setSavingPlanning(false) } }
  async function saveManager() {
    if (!projectId || !formReady) return
    setSavingManager(true); setManagerError('')
    const body: ProjectPatch = { managerUserId: managerUserId || null }
    try {
      const updated = await api.patch<SettingsProject>(`/projects/${projectId}`, body)
      // O cartão troca para o escolhido; sem ele na lista de membros (ainda carregando ou com
      // erro), o gerente não mudou de fato — o seletor só oferece membros — e o cartão fica.
      const chosen = members.find(member => member.userId === body.managerUserId)
      if (body.managerUserId === null) data.setManager(null)
      else if (chosen) data.setManager({ id: chosen.userId, name: chosen.name, email: chosen.email, avatarUrl: chosen.avatarUrl ?? null })
      void data.applyProject(updated, body)
    } catch (error) {
      data.setManagerUserId(data.serverValue?.('managerUserId') ?? managerUserId)
      setManagerError(error instanceof Error ? error.message : t('settings:managerSaveError'))
    } finally { setSavingManager(false) }
  }
  async function saveAppearance(next: { icon: string | null; color: string | null }) { if (!projectId || !isAdmin || !formReady) return; setSavingAppearance(true); setAppearanceError(''); try { const updated = await api.patch<SettingsProject>(`/projects/${projectId}`, next); data.setIcon(next.icon); data.setColor(next.color); void data.applyProject(updated, next) } catch (error) { setAppearanceError(error instanceof Error ? error.message : t('settings:projectAppearanceSaveError')) } finally { setSavingAppearance(false) } }

  // Sem status (modo mapeado), a coluna nasce vazia e recebe status pelo arrasto no editor.
  const createColumn = async (name: string, baseStatus?: ColumnBaseStatus) => { await api.post<Column>(`/projects/${projectId}/columns`, baseStatus ? { name, baseStatus } : { name }); await data.invalidate('columns') }
  const renameColumn = async (id: string, name: string) => { if (!name.trim()) return; await api.patch(`/projects/${projectId}/columns/${id}`, { name: name.trim() }); await data.invalidate('columns') }
  // `null` restaura o peso derivado do status base e da posição.
  const updateColumnWeight = async (id: string, progressWeight: number | null) => { await api.patch(`/projects/${projectId}/columns/${id}`, { progressWeight }); await data.invalidate('columns') }
  // Trocar o status base muda o status dos cards já posicionados na coluna; o backend
  // aplica na próxima movimentação e os cards existentes ficam com o status anterior.
  const updateColumnStatus = async (id: string, baseStatus: ColumnBaseStatus) => { await api.patch(`/projects/${projectId}/columns/${id}`, { baseStatus }); await data.invalidate('columns') }
  // Mapeamento status → coluna: a prévia devolve alertas e realocações; gravar invalida
  // as colunas (o board recebe o evento de metadados e os cards realocados).
  const saveStatusMapping = async (mapping: StatusMappingEntry[]) => { const result = await api.put<{ relocatedCount: number }>(`/projects/${projectId}/columns/status-mapping`, { mapping }); await data.invalidate('columns'); return result }
  // Conversão do modo clássico e volta: o modo vem da seção `project` e as colunas desenham o board.
  const loadStatusMappingConversion = () => api.get<StatusMappingConversion>(`/projects/${projectId}/columns/status-mapping/conversion`)
  const convertStatusMapping = async (mapping: StatusMappingEntry[]) => { await api.post(`/projects/${projectId}/columns/status-mapping/convert`, { mapping }); await data.invalidate('columns', 'project') }
  const revertStatusMapping = async () => { try { await api.post(`/projects/${projectId}/columns/status-mapping/revert`, {}); await data.invalidate('columns', 'project') } catch (error) { toast(error instanceof Error ? error.message : t('settings:statusMappingRevertError'), 'error') } }
  const deleteColumn = async (column: Column, moveToColumnId: string) => { await runDeleteMutation({ execute: () => api.delete(`/projects/${projectId}/columns/${column.id}`, { moveToColumnId: moveToColumnId || null }), onSuccess: () => { void data.invalidate('columns') }, onError: error => toast(error instanceof Error ? error.message : t('settings:deleteColumnError'), 'error') }) }
  const createSquad = async (name: string) => { if (!name.trim()) return; await api.post<{ id: string; name: string }>(`/projects/${projectId}/squads`, { name: name.trim() }); await data.invalidate('squads') }
  const renameSquad = async (id: string, name: string) => { if (!name.trim()) return; await api.patch(`/projects/${projectId}/squads/${id}`, { name: name.trim() }); await data.invalidate('squads') }
  const deleteSquad = async (squad: Squad) => { await runDeleteMutation({ execute: () => api.delete(`/projects/${projectId}/squads/${squad.id}`, { confirm: true }), onSuccess: () => { void data.invalidate('squads', 'members') }, onError: error => toast(error instanceof Error ? error.message : t('settings:deleteSquadError'), 'error') }) }
  // Refetch manual substituído por invalidação das chaves correspondentes.
  const refreshMembers = async () => { await data.invalidate('members', 'squads') }
  // change member-batch-add-grid — a grade confirma a seleção inteira em uma chamada e
  // usa o resultado por entrada para resumir o que aconteceu no dialog.
  const addMembers = async (members: Array<{ userId: string; role: string; squadId: string | null }>) => {
    const result = await api.post<MemberBatchResult>(`/projects/${projectId}/members/batch`, { members })
    await refreshMembers()
    return result
  }
  const editMember = async (member: Member, role: string, squadId: string) => { await api.patch(`/projects/${projectId}/members/${member.userId}`, { role, squadId: squadId || null }); await refreshMembers() }
  const removeMember = async (member: Member) => { await api.delete(`/projects/${projectId}/members/${member.userId}`); await data.invalidate('members', 'squads') }
  const createCostCenter = async (code: string, description: string) => { if (!code.trim()) return; await api.post<CostCenter>(`/projects/${projectId}/cost-centers`, { code: code.trim(), description: description.trim() || undefined }); await data.invalidate('costCenters') }
  const editCostCenter = async (id: string, code: string, description: string) => { await api.patch(`/projects/${projectId}/cost-centers/${id}`, { code: code.trim(), description: description.trim() || undefined }); await data.invalidate('costCenters') }
  const deleteCostCenter = async (id: string) => { await api.delete(`/projects/${projectId}/cost-centers/${id}`); await data.invalidate('costCenters') }
  const createModule = async (name: string) => { if (!name.trim()) return; await api.post<Module>(`/projects/${projectId}/modules`, { name: name.trim() }); await data.invalidate('modules') }
  const renameModule = async (id: string, name: string) => { if (!name.trim()) return; await api.patch(`/projects/${projectId}/modules/${id}`, { name: name.trim() }); await data.invalidate('modules') }
  const deleteModule = async (module: Module, targetModuleId: string) => { await runDeleteMutation({ execute: () => api.delete(`/projects/${projectId}/modules/${module.id}`, targetModuleId ? { targetModuleId } : { cascade: true }), onSuccess: () => { void data.invalidate('modules') }, onError: error => toast(error instanceof Error ? error.message : t('settings:deleteModuleError'), 'error') }) }
  const checkDeleteModule = async (module: Module) => { try { await api.delete(`/projects/${projectId}/modules/${module.id}`); await data.invalidate('modules'); return false } catch (error) { if (error instanceof ApiError && error.status === 409) return true; toast(error instanceof Error ? error.message : t('settings:deleteModuleError'), 'error'); return false } }
  const saveSprint = async (form: { name: string; startDate: string; endDate: string }, id: string | null) => { if (id) { await api.patch<Sprint>(`/projects/${projectId}/sprints/${id}`, form) } else { await api.post<Sprint>(`/projects/${projectId}/sprints`, form) } await data.invalidate('sprints') }
  const transitionSprint = async (sprint: Sprint, action: 'open' | 'close') => { if (!confirm(`${action === 'open' ? 'Abrir' : 'Fechar'} a sprint "${sprint.name}"?`)) return; await api.patch<{ sprint: Sprint }>(`/projects/${projectId}/sprints/${sprint.id}/${action}`, {}); await data.invalidate('sprints') }
  const createVersion = async (form: { name: string; releaseDate: string; description: string; status: ProjectVersion['status'] }) => { await api.post<ProjectVersion>(`/projects/${projectId}/versions`, { name: form.name.trim(), releaseDate: form.releaseDate || null, description: form.description || null, status: form.status }); await data.invalidate('versions') }
  const deleteVersion = async (id: string) => { if (!confirm('Excluir versão? Itens vinculados terão a versão removida.')) return; await api.delete(`/projects/${projectId}/versions/${id}`); await data.invalidate('versions') }
  const saveVersion = async (version: ProjectVersion, changes: Partial<ProjectVersion>) => { await api.patch(`/projects/${projectId}/versions/${version.id}`, changes); await data.invalidate('versions') }

  if (user?.globalGroup === 'TEAM_MEMBER') return <AppShell projectId={projectId} sectionLabel={t('settings:settings')} contextLabel={t('settings:accessDenied')}><div className="max-w-xl mx-auto py-12"><div role="alert" className="rounded-xl border border-border bg-card p-6 text-center"><h2 className="text-lg font-semibold text-foreground">{t('settings:accessDenied')}</h2><p className="text-sm text-muted-foreground mt-2">{t('settings:teamMemberSettingsDenied')}</p></div></div></AppShell>
  return <AppShell projectId={projectId} projectName={projectName} projectIcon={icon} projectColor={color} sectionLabel={t('settings:settings')} contextLabel={t('settings:projectStructure')} contentClassName="overflow-y-auto"><div className="max-w-6xl mx-auto py-6 sm:py-8"><div className="mb-7"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">{projectName}</p><h2 className="text-2xl font-bold text-foreground mt-1">{t('settings:settings')}</h2><p className="text-sm text-muted-foreground mt-1">{t('settings:projectSettingsDescription')}</p></div><SettingsNavigationLayout boardMode={boardMode} statusMappingMode={data.statusMappingMode}>
    <GeneralSettingsSections formReady={formReady} boardMode={boardMode} isRestricted={isRestricted} isHidden={isHidden} advancedChecklists={advancedChecklists} startDate={startDate} plannedEndDate={plannedEndDate} plannedPoints={plannedPoints} plannedHours={plannedHours} scope={scope} icon={icon} color={color} onAppearanceChange={next => void saveAppearance(next)} savingAppearance={savingAppearance} appearanceError={appearanceError} manager={manager} managerUserId={managerUserId} members={members} isAdmin={isAdmin} {...SECTIONS_ALWAYS_OPEN} onBoardModeChange={mode => mode === 'SIMPLE' ? setPendingBoardMode(mode) : void saveBoardMode(mode)} onVisibilityChange={(field, value) => void saveVisibility(field, value)} onAdvancedChecklistsChange={value => void saveAdvancedChecklists(value)} onPlanningChange={(field, value) => void savePlanning(field, value)} onPlanningFieldChange={(field, value) => ({ startDate: data.setStartDate, plannedEndDate: data.setPlannedEndDate, plannedPoints: data.setPlannedPoints, plannedHours: data.setPlannedHours }[field])(value)} onManagerChange={data.setManagerUserId} onScopeChange={data.setScope} pendingBoardMode={pendingBoardMode} savingBoardMode={savingBoardMode} boardModeError={boardModeError} savingVisibility={savingVisibility} visibilityError={visibilityError} savingAdvancedChecklists={savingAdvancedChecklists} advancedChecklistsError={advancedChecklistsError} savingPlanning={savingPlanning} planningError={planningError} savingManager={savingManager} onConfirmBoardMode={() => void saveBoardMode('SIMPLE')} onCancelBoardMode={() => setPendingBoardMode(null)} onSaveManager={() => void saveManager()} managerError={managerError} hideModules={hideModules} hideEpics={hideEpics} onCollapseChange={requestCollapse} pendingCollapse={pendingCollapse} savingCollapse={savingCollapse} collapseError={collapseError} onConfirmCollapse={() => void confirmCollapse()} onCancelCollapse={() => setPendingCollapse(null)} />
    <OrganizationSettingsSections projectId={projectId} columns={columns} members={members} squads={squads} costCenters={costCenters} manager={manager} isAdmin={isAdmin} currentUserId={user?.id} {...SECTIONS_ALWAYS_OPEN} onCreateColumn={createColumn} onRenameColumn={renameColumn} onDeleteColumn={deleteColumn} onUpdateColumnWeight={updateColumnWeight} onUpdateColumnStatus={updateColumnStatus} statusMappingMode={data.statusMappingMode} onSaveStatusMapping={saveStatusMapping} onLoadStatusMappingConversion={loadStatusMappingConversion} onConvertStatusMapping={convertStatusMapping} onRevertStatusMapping={revertStatusMapping} onCreateSquad={createSquad} onRenameSquad={renameSquad} onDeleteSquad={deleteSquad} onAddMembers={addMembers} onEditMember={editMember} onRemoveMember={removeMember} onCreateCostCenter={createCostCenter} onEditCostCenter={editCostCenter} onDeleteCostCenter={deleteCostCenter} />    <WhenSettingsSectionShown id="integrations"><Suspense fallback={null}><IntegrationSettingsSections projectId={projectId} modules={modules} isAdmin={isAdmin} {...SECTIONS_ALWAYS_OPEN} /></Suspense></WhenSettingsSectionShown>
    <DeliverySettingsSections projectId={projectId} boardMode={boardMode} modules={modules} sprints={sprints} versions={versions} isAdmin={isAdmin} {...SECTIONS_ALWAYS_OPEN} onCreateModule={createModule} onRenameModule={renameModule} onCheckDeleteModule={checkDeleteModule} onDeleteModule={deleteModule} onSaveSprint={saveSprint} onTransitionSprint={transitionSprint} onCreateVersion={createVersion} onDeleteVersion={deleteVersion} onSaveVersion={saveVersion} />
  </SettingsNavigationLayout></div></AppShell>
}
