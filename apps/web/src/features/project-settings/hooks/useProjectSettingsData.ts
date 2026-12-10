import { useCallback, useEffect, useRef, useState } from 'react'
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

const sameValue = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)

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

  // Estado de UI do formulário do General, semeado a partir da consulta `project` (o
  // estado remoto permanece no cache). Depois de semeado, quando o servidor muda (resposta
  // de uma gravação, inclusive de uma tela já desmontada, ou mudança de outra pessoa), os
  // campos que não foram editados aqui acompanham o servidor; os editados ficam.
  const [data, setData] = useState<ProjectSettingsData>(EMPTY_PROJECT)
  const seededFrom = useRef<{ projectId: string; form: ProjectSettingsData } | null>(null)
  const [seededFor, setSeededFor] = useState<string | null>(null)
  useEffect(() => {
    const project = projectQuery.data
    if (!project || !projectId) return
    const next = formFromProject(project)
    const previous = seededFrom.current?.projectId === projectId ? seededFrom.current.form : null
    seededFrom.current = { projectId, form: next }
    if (!previous) { setData(next); setSeededFor(projectId); return }
    setData(current => {
      let merged = current
      for (const field of Object.keys(next) as Array<keyof ProjectSettingsData>) {
        if (sameValue(current[field], previous[field]) && !sameValue(current[field], next[field])) merged = { ...merged, [field]: next[field] }
      }
      return merged
    })
  }, [projectQuery.data, projectId])
  // Formulário com os dados deste projeto. Enquanto carrega (ou se a consulta falhar), os
  // campos estão vazios: quem grava a partir dele espera este sinal.
  const formReady = seededFor === projectId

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

  // Reconcilia a partir da resposta da mutação (seção `project`).
  const applyProject = useCallback((project: SettingsProject) => {
    queryClient.setQueryData(key('project'), project)
  }, [queryClient, key])

  return {
    user,
    ...data,
     setProjectName: (value: string) => setData(previous => updateSettingsField(previous, 'projectName', value)),
     setManager: (value: Manager | null) => setData(previous => updateSettingsField(previous, 'manager', value)),
     setManagerUserId: (value: string) => setData(previous => updateSettingsField(previous, 'managerUserId', value)),
     setBoardMode: (value: BoardMode) => setData(previous => updateSettingsField(previous, 'boardMode', value)),
     setIsRestricted: (value: boolean) => setData(previous => updateSettingsField(previous, 'isRestricted', value)),
     setIsHidden: (value: boolean) => setData(previous => updateSettingsField(previous, 'isHidden', value)),
     setAdvancedChecklists: (value: boolean) => setData(previous => updateSettingsField(previous, 'advancedChecklists', value)),
     setHideModules: (value: boolean) => setData(previous => updateSettingsField(previous, 'hideModules', value)),
     setHideEpics: (value: boolean) => setData(previous => updateSettingsField(previous, 'hideEpics', value)),
     setStartDate: (value: string) => setData(previous => updateSettingsField(previous, 'startDate', value)),
     setPlannedEndDate: (value: string) => setData(previous => updateSettingsField(previous, 'plannedEndDate', value)),
     setPlannedPoints: (value: string) => setData(previous => updateSettingsField(previous, 'plannedPoints', value)),
     setPlannedHours: (value: string) => setData(previous => updateSettingsField(previous, 'plannedHours', value)),
     setScope: (value: string) => setData(previous => updateSettingsField(previous, 'scope', value)),
     setIcon: (value: string | null) => setData(previous => updateSettingsField(previous, 'icon', value)),
     setColor: (value: string | null) => setData(previous => updateSettingsField(previous, 'color', value)),
    columns, members, squads, modules, versions, costCenters, sprints,
    // Lido direto da consulta: o modo não é editável nas Settings.
    statusMappingMode: projectQuery.data?.statusMappingMode ?? 'LEGACY',
    invalidate, invalidateAll, applyProject,
    currentMember, isAdmin, formReady,
  }
}
