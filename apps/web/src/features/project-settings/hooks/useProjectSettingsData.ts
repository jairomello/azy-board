import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../../lib/api'
import { queryKeys } from '../../../lib/queryKeys'
import { useAuth } from '../../../contexts/AuthContext'
import type { BoardMode } from '@azy-board/domain'
import type {
  Column,
  CostCenter,
  Manager,
  Member,
  Module,
  ProjectSettingsData,
  ProjectVersion,
  SettingsProject,
  Sprint,
  Squad,
} from '../model/types'
import { canAccessProjectSettings, updateSettingsField } from '../model/behavior'

// Seções de metadados vindas do servidor (eventos do WebSocket).
export type SettingsSectionName =
  | 'columns' | 'members' | 'squads' | 'modules' | 'versions' | 'costCenters' | 'sprints' | 'project'

// Seções do cache de Settings. `memberCandidates` não é carregada aqui: a grade de
// adição de membros busca sob demanda no dialog (`useMemberCandidates`), mas a chave
// continua neste namespace para que invalidar `members` alcance as páginas carregadas.
export type SettingsQuerySection = SettingsSectionName | 'memberCandidates'

const EMPTY_PROJECT: ProjectSettingsData = {
  projectName: '', manager: null, managerUserId: '', boardMode: 'HIERARCHICAL',
  isRestricted: false, isHidden: false, advancedChecklists: false, hideModules: false, hideEpics: false, startDate: '', plannedEndDate: '',
  plannedPoints: '', plannedHours: '', scope: '', icon: null, color: null,
}

function formFromProject(project: SettingsProject): ProjectSettingsData {
  return {
    projectName: project.name,
    manager: project.manager ?? null,
    managerUserId: project.manager?.id ?? '',
    boardMode: project.boardMode ?? 'HIERARCHICAL',
    isRestricted: Boolean(project.isRestricted),
    isHidden: Boolean(project.isHidden),
    advancedChecklists: Boolean(project.advancedChecklists),
    hideModules: Boolean(project.hideModules),
    hideEpics: Boolean(project.hideEpics),
    startDate: project.startDate ?? '',
    plannedEndDate: project.plannedEndDate ?? '',
    plannedPoints: project.plannedPoints != null ? String(project.plannedPoints) : '',
    plannedHours: project.plannedHours != null ? String(project.plannedHours) : '',
    scope: project.scope ?? '',
    icon: project.icon ?? null,
    color: project.color ?? null,
  }
}

/** Campos que uma gravação do projeto pode mandar (corpo do PATCH). */
export type ProjectPatch = Partial<Pick<ProjectSettingsData,
  'boardMode' | 'isRestricted' | 'isHidden' | 'advancedChecklists' | 'hideModules' | 'hideEpics' | 'icon' | 'color'>> & {
  startDate?: string | null
  plannedEndDate?: string | null
  plannedPoints?: number | null
  plannedHours?: number | null
  scope?: string | null
  managerUserId?: string | null
}

// A resposta do PATCH é o registro do projeto: traz `managerUserId`, sem o gerente resolvido
// (nome, e-mail) e sem os módulos que o GET devolve. Somada ao cache, não o substitui: o que
// a resposta não traz continua como estava, e o gerente é resolvido pela lista de membros.
function mergeProject(current: SettingsProject | undefined, updated: SettingsProject, members: Member[] | undefined) {
  if (!current) return null
  const { managerUserId, ...rest } = updated
  let manager = current.manager ?? null
  let resolved = true
  if (updated.manager !== undefined) manager = updated.manager
  else if (managerUserId !== undefined) {
    if (managerUserId === null) manager = null
    else if (current.manager?.id !== managerUserId) {
      const member = members?.find(item => item.userId === managerUserId)
      manager = member ? { id: member.userId, name: member.name, email: member.email, avatarUrl: member.avatarUrl ?? null } : null
      resolved = Boolean(member)
    }
  }
  return { project: { ...current, ...rest, manager }, resolved }
}

// Gravações do projeto que terminaram, para a tela do mesmo projeto montada DEPOIS de a
// gravação começar (sair e voltar ao projeto antes da resposta): ela semeou o formulário do
// cache ainda antigo e recebe aqui o que foi gravado. Não é acompanhamento do servidor: só
// gravações feitas nesta aba chegam, e só nos campos que elas mandaram.
interface SavedProjectFields { seq: number; scope: string; origin: object; values: Partial<ProjectSettingsData> }
let savedSeq = 0
let savedLog: SavedProjectFields[] = []
const savedListeners = new Set<() => void>()
function publishSaved(entry: Omit<SavedProjectFields, 'seq'>) {
  savedSeq += 1
  savedLog = [...savedLog.slice(-49), { ...entry, seq: savedSeq }]
  for (const listener of savedListeners) listener()
}
function subscribeSaved(listener: () => void) {
  savedListeners.add(listener)
  return () => { savedListeners.delete(listener) }
}
const readSaved = () => savedLog

function formFieldsOf(sent: ProjectPatch): Array<keyof ProjectSettingsData> {
  return (Object.keys(sent) as Array<keyof ProjectPatch>).flatMap(field => field === 'managerUserId' ? ['managerUserId', 'manager'] as const : [field])
}

// Cada seção é uma consulta da camada de cache única, com chave por
// identidade/projeto/seção e AbortSignal. Os estados de formulário do General
// são de UI e são semeados a partir da consulta `project`.
export function useProjectSettingsData(projectId: string | undefined) {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const key = useCallback(
    (section: SettingsQuerySection) => queryKeys.settings(user?.id, projectId, section),
    [user?.id, projectId],
  )

  const columnsQuery = useQuery({ queryKey: key('columns'), enabled: Boolean(projectId), queryFn: ({ signal }) => api.get<Column[]>(`/projects/${projectId}/columns`, { signal }) })
  const membersQuery = useQuery({ queryKey: key('members'), enabled: Boolean(projectId), queryFn: ({ signal }) => api.get<Member[]>(`/projects/${projectId}/members`, { signal }) })
  const squadsQuery = useQuery({ queryKey: key('squads'), enabled: Boolean(projectId), queryFn: ({ signal }) => api.get<Squad[]>(`/projects/${projectId}/squads`, { signal }) })
  const modulesQuery = useQuery({ queryKey: key('modules'), enabled: Boolean(projectId), queryFn: ({ signal }) => api.get<Module[]>(`/projects/${projectId}/modules`, { signal }) })
  const versionsQuery = useQuery({ queryKey: key('versions'), enabled: Boolean(projectId), queryFn: ({ signal }) => api.get<ProjectVersion[]>(`/projects/${projectId}/versions`, { signal }) })
  const costCentersQuery = useQuery({ queryKey: key('costCenters'), enabled: Boolean(projectId), queryFn: ({ signal }) => api.get<CostCenter[]>(`/projects/${projectId}/cost-centers`, { signal }) })
  const sprintsQuery = useQuery({ queryKey: key('sprints'), enabled: Boolean(projectId), queryFn: ({ signal }) => api.get<Sprint[]>(`/projects/${projectId}/sprints`, { signal }).catch(() => [] as Sprint[]) })
  const projectQuery = useQuery({ queryKey: key('project'), enabled: Boolean(projectId), queryFn: ({ signal }) => api.get<SettingsProject>(`/projects/${projectId}`, { signal }) })

  // Quem administra o projeto é quem pode ver a grade de adição de membros.
  const currentMember = (membersQuery.data ?? []).find(member => member.userId === user?.id)
  const isAdmin = canAccessProjectSettings(user?.globalGroup) && (currentMember?.role === 'ADMIN' || ['MANAGER', 'ADMIN', 'ROOT'].includes(user?.globalGroup ?? ''))

  const columns = columnsQuery.data ?? []
  const members = membersQuery.data ?? []
  const squads = squadsQuery.data ?? []
  const modules = modulesQuery.data ?? []
  const versions = versionsQuery.data ?? []
  const costCenters = costCentersQuery.data ?? []
  const sprints = sprintsQuery.data ?? []

  // Estado de UI do formulário do General, semeado UMA vez a partir da consulta `project`
  // (a tela é remontada a cada projeto). Depois disso o formulário não acompanha o servidor:
  // o que outra pessoa muda aparece ao recarregar, como antes. As exceções são as gravações
  // desta aba (respostas e gravações de uma tela anterior do mesmo projeto, abaixo).
  const [data, setData] = useState<ProjectSettingsData>(EMPTY_PROJECT)
  const [seededFor, setSeededFor] = useState<string | null>(null)
  const origin = useRef({})
  const seenSaved = useRef(0)
  const touched = useRef(new Set<keyof ProjectSettingsData>())
  useEffect(() => {
    const project = projectQuery.data
    if (!project || !projectId || seededFor === projectId) return
    seenSaved.current = savedSeq
    setData(formFromProject(project))
    setSeededFor(projectId)
  }, [projectQuery.data, projectId, seededFor])
  const formReady = seededFor === projectId

  // Gravação de uma tela anterior deste projeto que terminou depois de esta semear: entra nos
  // campos que ela mandou, menos os que já foram mexidos aqui.
  const saved = useSyncExternalStore(subscribeSaved, readSaved)
  const scope = JSON.stringify(key('project'))
  useEffect(() => {
    if (!formReady) return
    const pending = saved.filter(entry => entry.seq > seenSaved.current && entry.scope === scope && entry.origin !== origin.current)
    if (saved.length) seenSaved.current = Math.max(seenSaved.current, saved[saved.length - 1]!.seq)
    if (!pending.length) return
    setData(current => {
      let next = current
      for (const entry of pending) {
        for (const [field, value] of Object.entries(entry.values) as Array<[keyof ProjectSettingsData, unknown]>) {
          if (!touched.current.has(field)) next = { ...next, [field]: value }
        }
      }
      return next
    })
  }, [saved, scope, formReady])

  // Padrão reconciliado: mutações pedem a invalidação da(s) seção(ões) afetada(s)
  // após o sucesso; o cache nunca é editado antes da resposta.
  // A grade de candidatos do dialog é um recorte dos usuários do tenant cruzado com as
  // memberships, então invalidar `members` invalida também as páginas já carregadas.
  const invalidate = useCallback((...sections: SettingsSectionName[]) => {
    const targets = new Set<SettingsQuerySection>(sections.flatMap(section => section === 'members' ? [section, 'memberCandidates'] : [section]))
    const list = Array.from(targets)
    // Colunas (inclusive o mapeamento de status) também desenham o board: sem isso, voltar
    // ao board em até 30 s (staleTime) mostrava as colunas antigas, sem as zonas novas.
    const invalidations = list.map(section => queryClient.invalidateQueries({ queryKey: key(section) }))
    if (sections.includes('columns')) invalidations.push(queryClient.invalidateQueries({ queryKey: queryKeys.board(user?.id, projectId) }))
    return Promise.all(invalidations)
  }, [queryClient, key, user?.id, projectId])

  // Invalida todas as seções de Settings (ex.: reconexão do WebSocket).
  const invalidateAll = useCallback(() => {
    return queryClient.invalidateQueries({ queryKey: queryKeys.settings(user?.id, projectId) })
  }, [queryClient, user?.id, projectId])

  // Reconcilia a partir da resposta da gravação (seção `project`), somada ao cache (ver
  // mergeProject). Uma consulta do projeto ainda em voo foi lida antes da gravação: é
  // refeita (invalidar cancela a que está em voo), para a resposta velha não virar o cache.
  const applyProject = useCallback((updated: SettingsProject, sent?: ProjectPatch) => {
    const projectKey = key('project')
    const wasFetching = queryClient.isFetching({ queryKey: projectKey }) > 0
    const merged = mergeProject(queryClient.getQueryData<SettingsProject>(projectKey), updated, queryClient.getQueryData<Member[]>(key('members')))
    if (merged) queryClient.setQueryData(projectKey, merged.project)
    if (wasFetching || !merged || !merged.resolved) void queryClient.invalidateQueries({ queryKey: projectKey })
    if (sent && merged) {
      const form = formFromProject(merged.project)
      const values: Partial<ProjectSettingsData> = {}
      for (const field of formFieldsOf(sent)) (values as Record<string, unknown>)[field] = form[field]
      publishSaved({ scope: JSON.stringify(projectKey), origin: origin.current, values })
    }
  }, [queryClient, key])

  // Valor que o servidor tem hoje para um campo do formulário (último retrato no cache):
  // é para onde a tela volta quando uma gravação falha.
  const serverValue = useCallback(<K extends keyof ProjectSettingsData>(field: K): ProjectSettingsData[K] | undefined => {
    const project = queryClient.getQueryData<SettingsProject>(key('project'))
    return project ? formFromProject(project)[field] : undefined
  }, [queryClient, key])

  const setField = useCallback(<K extends keyof ProjectSettingsData>(field: K, value: ProjectSettingsData[K]) => {
    touched.current.add(field)
    setData(previous => updateSettingsField(previous, field, value))
  }, [])

  return {
    user,
    ...data,
     setProjectName: (value: string) => setField('projectName', value),
     setManager: (value: Manager | null) => setField('manager', value),
     setManagerUserId: (value: string) => setField('managerUserId', value),
     setBoardMode: (value: BoardMode) => setField('boardMode', value),
     setIsRestricted: (value: boolean) => setField('isRestricted', value),
     setIsHidden: (value: boolean) => setField('isHidden', value),
     setAdvancedChecklists: (value: boolean) => setField('advancedChecklists', value),
     setHideModules: (value: boolean) => setField('hideModules', value),
     setHideEpics: (value: boolean) => setField('hideEpics', value),
     setStartDate: (value: string) => setField('startDate', value),
     setPlannedEndDate: (value: string) => setField('plannedEndDate', value),
     setPlannedPoints: (value: string) => setField('plannedPoints', value),
     setPlannedHours: (value: string) => setField('plannedHours', value),
     setScope: (value: string) => setField('scope', value),
     setIcon: (value: string | null) => setField('icon', value),
     setColor: (value: string | null) => setField('color', value),
    columns, members, squads, modules, versions, costCenters, sprints,
    // Lido direto da consulta: o modo não é editável nas Settings.
    statusMappingMode: projectQuery.data?.statusMappingMode ?? 'LEGACY',
    invalidate, invalidateAll, applyProject, serverValue,
    currentMember, isAdmin, formReady,
  }
}
