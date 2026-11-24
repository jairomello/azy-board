import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { FilterFieldLabels } from './boardFilterFields'

/**
 * P6 — rótulos dos campos de filtro, únicos para o popover e para os chips.
 * Os nomes dos campos e dos sentinelas de vazio são os do painel anterior.
 */
export function useBoardFilterLabels(): FilterFieldLabels {
  // O `t` do react-i18next muda de identidade ao trocar de idioma: basta ele na memo.
  const { t } = useTranslation('board')
  return useMemo(() => ({
    fields: {
      squadId: t('filterSquad'),
      moduleId: t('filterModule'),
      sprintId: t('filterSprint'),
      assigneeId: t('filterAssignee'),
      versionId: t('filterVersion'),
      priority: t('filterPriority'),
      authorId: t('filterAuthor'),
      costCenterId: t('filterCostCenter'),
      updatedWithin: t('filterUpdated'),
      status: t('filterStatus'),
      types: t('filterType'),
      tagIds: t('filterTags'),
    },
    empty: {
      sprintId: t('noSprint'),
      versionId: t('noVersion'),
      assigneeId: t('unassigned'),
      authorId: t('noAuthor'),
      costCenterId: t('noCostCenter'),
    },
    noCatalog: { sprintId: t('noSprints'), versionId: t('noVersions'), costCenterId: t('noCostCenters') },
    priorityValues: { LOW: t('priorityLow'), MEDIUM: t('priorityMedium'), HIGH: t('priorityHigh'), CRITICAL: t('priorityCritical') },
    statusValues: {
      NOT_STARTED: t('statusNotStarted'),
      PLANNED: t('statusPlanned'),
      IN_PROGRESS: t('statusInProgress'),
      IN_HOMOLOGATION: t('statusInHomologation'),
      BLOCKED: t('statusBlocked'),
      DONE: t('statusDone'),
      CANCELLED: t('statusCancelled'),
    },
    typeValues: { TASK: t('typeTask'), BUG: t('typeBug') },
    updatedValues: {
      '1d': t('recentLastDay'),
      '2d': t('recent2d'),
      '3d': t('recent3d'),
      '5d': t('recent5d'),
      '1w': t('recentWeek'),
      'current-sprint': t('recentCurrentSprint'),
      '1m': t('recentMonth'),
    },
  }), [t])
}
