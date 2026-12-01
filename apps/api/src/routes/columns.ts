import { Hono } from 'hono'
import type { HonoEnv } from '../types/hono'
import { authMiddleware, requireRole } from '../middleware/auth'
import type { RequestContext } from '@azy-board/api-contracts'
import {
  applyMapping, columnStatuses, diagnoseMapping, isColumnStatus, mappedStatusColumnAlert, planRelocations, proposeLegacyConversion,
  resolveColumnProgressWeights, sameStatusMapping, validateMapping,
  type ColumnBaseStatus, type MappingIssue, type ProgressColumn, type StatusMappingEntry,
} from '@azy-board/domain'
import { columnSchema, deleteColumnSchema, parseJson, reorderSchema, statusMappingSchema, updateColumnSchema } from '../validation'
import { persistence } from '../persistence/runtime'
import { userMutationContext, userPersistenceContext } from '../persistence/context'
import type { ColumnRecord, PersistenceContext } from '../persistence/models'
import { emitDomainEvent } from '../services/domainEventOutbox'


export const columnsRouter = new Hono<HonoEnv>()
columnsRouter.use('*', authMiddleware)

// Contrato de coluna: o peso efetivo (derivado ou explícito) alimenta o cálculo de avanço
// no web; o override permite ao editor saber se há valor explícito a restaurar.
function columnWithEffectiveWeight(column: ColumnRecord, columns: readonly ColumnRecord[]) {
  const effective = resolveColumnProgressWeights(columns.map(toProgressColumn))
  return {
    ...column,
    progressWeightOverride: column.progressWeight,
    progressWeight: effective.get(column.id) ?? 0,
  }
}

function toProgressColumn(column: ColumnRecord): ProgressColumn {
  return { id: column.id, baseStatus: column.baseStatus, position: column.position, progressWeight: column.progressWeight, statuses: column.statuses }
}

const BOARD_CARD_TYPES = ['TASK', 'BUG', 'STORY', 'EXTERNAL'] as const

/**
 * Plano do mapeamento status → coluna: erros que bloqueiam, alertas que não bloqueiam
 * (com a contagem de cards de cada status sem coluna) e cards a realocar.
 */
async function loadColumnsAndBoardItems(context: PersistenceContext, projectId: string) {
  const [columns, items] = await Promise.all([
    persistence.projects.listColumns(context, projectId),
    persistence.items.listItems(context, projectId, { types: [...BOARD_CARD_TYPES] }),
  ])
  // Só cards posicionados no board entram na realocação; arquivados ficam de fora.
  const boardItems = items.filter(item => item.status !== 'ARCHIVED' && item.columnId !== null)
  return { columns, boardItems }
}

/** Alertas do mapeamento, com a contagem de cards de cada status sem coluna. */
function mappingWarnings(nextColumns: readonly ColumnRecord[], boardItems: ReadonlyArray<{ status: string }>) {
  const statusCount = new Map<string, number>()
  for (const item of boardItems) statusCount.set(item.status, (statusCount.get(item.status) ?? 0) + 1)
  const warnings: Array<MappingIssue & { count?: number }> = diagnoseMapping(nextColumns)
    .map(issue => issue.code === 'UNMAPPED_STATUS' ? { ...issue, count: statusCount.get(issue.status!) ?? 0 } : issue)
  return warnings
}

function columnsResponse(columns: readonly ColumnRecord[]) {
  const weights = resolveColumnProgressWeights(columns.map(toProgressColumn))
  return columns.map(column => ({ ...column, progressWeightOverride: column.progressWeight, progressWeight: weights.get(column.id) ?? 0 }))
}

async function buildMappingPlan(context: PersistenceContext, projectId: string, mapping: StatusMappingEntry[]) {
  const { columns, boardItems } = await loadColumnsAndBoardItems(context, projectId)
  const errors = validateMapping(columns, mapping)
  const nextColumns = applyMapping(columns, mapping)
  const warnings = mappingWarnings(nextColumns, boardItems)
  const relocations = errors.length ? [] : planRelocations(nextColumns, boardItems)
  const grouped = new Map<string, { status: string; fromColumnId: string | null; toColumnId: string; count: number }>()
  for (const relocation of relocations) {
    const key = [relocation.status, relocation.fromColumnId ?? '', relocation.toColumnId].join('|')
    const entry = grouped.get(key) ?? { status: relocation.status, fromColumnId: relocation.fromColumnId, toColumnId: relocation.toColumnId, count: 0 }
    entry.count += 1
    grouped.set(key, entry)
  }
  return { columns, nextColumns, errors, warnings, relocations, relocationSummary: [...grouped.values()] }
}

// GET /projects/:projectId/columns
columnsRouter.get('/', requireRole('VIEWER'), async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const projectId = c.req.param('projectId')!

  const result = await persistence.projects.listColumns(userPersistenceContext(ctx), projectId)
  const weights = resolveColumnProgressWeights(result.map(toProgressColumn))

  return c.json(result.map(column => ({
    ...column,
    progressWeightOverride: column.progressWeight,
    progressWeight: weights.get(column.id) ?? 0,
  })))
})

// POST /projects/:projectId/columns
columnsRouter.post('/', requireRole('ADMIN'), async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const projectId = c.req.param('projectId')!
  const parsed = await parseJson(c, columnSchema)
  if (!parsed.ok) return parsed.response
  const body = parsed.data

  const projectContext = userPersistenceContext(ctx)
  const project = await persistence.projects.getProject(projectContext, projectId)
  let statuses: ColumnBaseStatus[] | null = null
  if (project?.statusMappingMode === 'MAPPED') {
    // Modo mapeado: sem status pedido, a coluna nasce vazia (o admin arrasta os status no
    // editor "Colunas e status"). Com status pedido, ela o recebe só se ele ainda não
    // tiver coluna; senão também nasce vazia.
    const existing = await persistence.projects.listColumns(projectContext, projectId)
    const mapped = new Set(existing.flatMap(column => columnStatuses(column)))
    statuses = body.baseStatus && !mapped.has(body.baseStatus) ? [body.baseStatus] : []
  }

  const created = await persistence.projects.createColumn(projectContext, projectId, {
    name: body.name, baseStatus: body.baseStatus ?? 'NOT_STARTED',
    ...(body.progressWeight !== undefined ? { progressWeight: body.progressWeight } : {}),
    ...(statuses ? { statuses } : {}),
  })

  const columns = await persistence.projects.listColumns(projectContext, projectId)
  return c.json(columnWithEffectiveWeight(created, columns), 201)
})

// PATCH /projects/:projectId/columns/reorder — antes de /:colId para não colidir
columnsRouter.patch('/reorder', requireRole('MEMBER'), async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const projectId = c.req.param('projectId')!
  const parsed = await parseJson(c, reorderSchema)
  if (!parsed.ok) return parsed.response
  const body = parsed.data

  await persistence.projects.reorderColumns(userPersistenceContext(ctx), projectId, body.order)

  return c.json({ ok: true })
})

// PATCH /projects/:projectId/columns/:colId
columnsRouter.patch('/:colId', requireRole('ADMIN'), async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const projectId = c.req.param('projectId')!
  const colId = c.req.param('colId')!
  const parsed = await parseJson(c, updateColumnSchema)
  if (!parsed.ok) return parsed.response
  const body = parsed.data

  const existing = await persistence.projects.getColumn(userPersistenceContext(ctx), projectId, colId)
  if (!existing) return c.json({ error: 'Coluna não encontrada' }, 404)

  // Coluna mapeada: o baseStatus é o status padrão e precisa ser um dos status dela;
  // a troca só reordena a lista (o padrão vem primeiro) e não altera os cards.
  if (body.baseStatus !== undefined && existing.statuses !== null) {
    if (!existing.statuses.includes(body.baseStatus)) {
      return c.json({ error: 'O status padrão precisa ser um dos status da coluna', code: 'STATUS_NOT_IN_COLUMN' }, 422)
    }
    const columns = await persistence.projects.listColumns(userPersistenceContext(ctx), projectId)
    await persistence.projects.replaceStatusMapping(userMutationContext(ctx, 'REST'), projectId, {
      columns: columns.map(column => {
        const statuses = column.id === colId
          ? [body.baseStatus!, ...existing.statuses!.filter(status => status !== body.baseStatus)]
          : columnStatuses(column)
        return { columnId: column.id, statuses, baseStatus: statuses[0] ?? column.baseStatus }
      }),
      relocations: [],
    })
  }

  const updated = await persistence.projects.updateColumn(userPersistenceContext(ctx), projectId, colId, {
    ...(body.name !== undefined ? { name: body.name } : {}),
    ...(body.baseStatus !== undefined ? { baseStatus: body.baseStatus } : {}),
    ...(body.progressWeight !== undefined ? { progressWeight: body.progressWeight } : {}),
  })
  if (!updated) return c.json({ error: 'Coluna não encontrada' }, 404)
  const columns = await persistence.projects.listColumns(userPersistenceContext(ctx), projectId)
  return c.json({ column: columnWithEffectiveWeight(updated, columns) })
})

// POST /projects/:projectId/columns/status-mapping/preview — diagnóstico sem gravar
columnsRouter.post('/status-mapping/preview', requireRole('ADMIN'), async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const projectId = c.req.param('projectId')!
  const parsed = await parseJson(c, statusMappingSchema)
  if (!parsed.ok) return parsed.response
  const projectContext = userPersistenceContext(ctx)
  const project = await persistence.projects.getProject(projectContext, projectId)
  if (!project) return c.json({ error: 'Projeto não encontrado' }, 404)
  const plan = await buildMappingPlan(projectContext, projectId, parsed.data.mapping)
  return c.json({
    statusMappingMode: project.statusMappingMode,
    errors: plan.errors,
    warnings: plan.warnings,
    relocations: plan.relocationSummary,
    relocatedCount: plan.relocations.length,
  })
})

// PUT /projects/:projectId/columns/status-mapping — grava o mapeamento inteiro (modo MAPPED)
columnsRouter.put('/status-mapping', requireRole('ADMIN'), async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const projectId = c.req.param('projectId')!
  const parsed = await parseJson(c, statusMappingSchema)
  if (!parsed.ok) return parsed.response
  const projectContext = userPersistenceContext(ctx)
  const project = await persistence.projects.getProject(projectContext, projectId)
  if (!project) return c.json({ error: 'Projeto não encontrado' }, 404)
  // Projetos existentes (LEGACY) não mudam: a conversão é uma change futura.
  if (project.statusMappingMode !== 'MAPPED') {
    return c.json({ error: 'Este projeto usa o modo clássico de colunas (1 status por coluna)', code: 'STATUS_MAPPING_LEGACY' }, 422)
  }
  const plan = await buildMappingPlan(projectContext, projectId, parsed.data.mapping)
  if (plan.errors.length) return c.json({ error: 'Mapeamento inválido', code: 'INVALID_STATUS_MAPPING', errors: plan.errors }, 400)

  const { relocated } = await persistence.projects.replaceStatusMapping(userMutationContext(ctx, 'REST'), projectId, {
    columns: plan.nextColumns.map(column => {
      const statuses = columnStatuses(column).filter(isColumnStatus)
      return { columnId: column.id, statuses, baseStatus: statuses[0] ?? column.baseStatus }
    }),
    relocations: plan.relocations.map(relocation => ({ itemId: relocation.itemId, status: relocation.status, toColumnId: relocation.toColumnId })),
  })
  if (plan.relocations.length) {
    void emitDomainEvent({ tenantId: ctx.tenantId, projectId, type: 'ITEM_UPDATED', payload: { itemIds: plan.relocations.map(relocation => relocation.itemId) } })
  }

  const columns = await persistence.projects.listColumns(projectContext, projectId)
  return c.json({
    columns: columnsResponse(columns),
    warnings: plan.warnings,
    relocatedCount: relocated,
  })
})

/**
 * Conversão de um projeto clássico (LEGACY) para o modo mapeado: cada coluna recebe o
 * próprio status base; status repetido fica na primeira coluna e as seguintes ficam sem
 * status. Nenhum card muda de lugar — os que ficarem fora da coluna mapeada ganham o alerta.
 */
async function buildConversionPlan(context: PersistenceContext, projectId: string) {
  const { columns, boardItems } = await loadColumnsAndBoardItems(context, projectId)
  const proposal = proposeLegacyConversion(columns)
  const nextColumns = applyMapping(columns, proposal.mapping)
  return {
    proposal,
    nextColumns,
    warnings: mappingWarnings(nextColumns, boardItems),
    alertedCount: boardItems.filter(item => mappedStatusColumnAlert(item, nextColumns) !== null).length,
  }
}

const MODE_CONFLICTS = new Set(['STATUS_MAPPING_MODE_CHANGED', 'STATUS_MAPPING_COLUMNS_CHANGED'])

// GET /projects/:projectId/columns/status-mapping/conversion — prévia da conversão, sem gravar
columnsRouter.get('/status-mapping/conversion', requireRole('ADMIN'), async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const projectId = c.req.param('projectId')!
  const projectContext = userPersistenceContext(ctx)
  const project = await persistence.projects.getProject(projectContext, projectId)
  if (!project) return c.json({ error: 'Projeto não encontrado' }, 404)
  if (project.statusMappingMode === 'MAPPED') {
    return c.json({ error: 'O projeto já usa colunas e status', code: 'STATUS_MAPPING_ALREADY_MAPPED' }, 409)
  }
  const plan = await buildConversionPlan(projectContext, projectId)
  return c.json({ mapping: plan.proposal.mapping, duplicates: plan.proposal.duplicates, warnings: plan.warnings, alertedCount: plan.alertedCount })
})

// POST /projects/:projectId/columns/status-mapping/convert — converte com o mapeamento da prévia
columnsRouter.post('/status-mapping/convert', requireRole('ADMIN'), async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const projectId = c.req.param('projectId')!
  const parsed = await parseJson(c, statusMappingSchema)
  if (!parsed.ok) return parsed.response
  const projectContext = userPersistenceContext(ctx)
  const project = await persistence.projects.getProject(projectContext, projectId)
  if (!project) return c.json({ error: 'Projeto não encontrado' }, 404)
  if (project.statusMappingMode === 'MAPPED') {
    return c.json({ error: 'O projeto já usa colunas e status', code: 'STATUS_MAPPING_ALREADY_MAPPED' }, 409)
  }
  const plan = await buildConversionPlan(projectContext, projectId)
  // A prévia foi feita sobre outras colunas (criadas, excluídas ou com outro status base).
  if (!sameStatusMapping(plan.proposal.mapping, parsed.data.mapping)) {
    return c.json({ error: 'As colunas mudaram desde a prévia. Abra a conversão de novo.', code: 'STATUS_MAPPING_CONVERSION_STALE' }, 409)
  }
  try {
    await persistence.projects.replaceStatusMapping(userMutationContext(ctx, 'REST'), projectId, {
      columns: plan.nextColumns.map(column => ({ columnId: column.id, statuses: columnStatuses(column), baseStatus: column.baseStatus })),
      relocations: [],
      modeChange: { from: 'LEGACY', to: 'MAPPED' },
    })
  } catch (error) {
    if (error instanceof Error && MODE_CONFLICTS.has(error.message)) {
      return c.json({ error: 'O projeto mudou durante a conversão. Abra a conversão de novo.', code: 'STATUS_MAPPING_CONVERSION_STALE' }, 409)
    }
    throw error
  }
  const columns = await persistence.projects.listColumns(projectContext, projectId)
  return c.json({ statusMappingMode: 'MAPPED', columns: columnsResponse(columns), warnings: plan.warnings, alertedCount: plan.alertedCount })
})

// POST /projects/:projectId/columns/status-mapping/revert — volta ao modo clássico sem mover cards
columnsRouter.post('/status-mapping/revert', requireRole('ADMIN'), async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const projectId = c.req.param('projectId')!
  const projectContext = userPersistenceContext(ctx)
  const project = await persistence.projects.getProject(projectContext, projectId)
  if (!project) return c.json({ error: 'Projeto não encontrado' }, 404)
  if (project.statusMappingMode !== 'MAPPED') {
    return c.json({ error: 'O projeto já usa o modo clássico de colunas', code: 'STATUS_MAPPING_ALREADY_LEGACY' }, 409)
  }
  // Cada coluna volta a aceitar só o status padrão (baseStatus), que a conversão preservou.
  const current = await persistence.projects.listColumns(projectContext, projectId)
  try {
    await persistence.projects.replaceStatusMapping(userMutationContext(ctx, 'REST'), projectId, {
      columns: current.map(column => ({ columnId: column.id, statuses: null, baseStatus: column.baseStatus })),
      relocations: [],
      modeChange: { from: 'MAPPED', to: 'LEGACY' },
    })
  } catch (error) {
    if (error instanceof Error && MODE_CONFLICTS.has(error.message)) {
      return c.json({ error: 'O projeto mudou durante a operação. Tente de novo.', code: 'STATUS_MAPPING_CONVERSION_STALE' }, 409)
    }
    throw error
  }
  const columns = await persistence.projects.listColumns(projectContext, projectId)
  return c.json({ statusMappingMode: 'LEGACY', columns: columnsResponse(columns) })
})

// DELETE /projects/:projectId/columns/:colId
columnsRouter.delete('/:colId', requireRole('ADMIN'), async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const colId = c.req.param('colId')!
  const projectId = c.req.param('projectId')!
  const parsed = await parseJson(c, deleteColumnSchema)
  if (!parsed.ok) return parsed.response
  const body = parsed.data

  const existing = await persistence.projects.getColumn(userPersistenceContext(ctx), projectId, colId)
  if (!existing) return c.json({ error: 'Coluna não encontrada' }, 404)
  if (body.moveToColumnId) {
    const target = await persistence.projects.getColumn(userPersistenceContext(ctx), projectId, body.moveToColumnId)
    if (!target) return c.json({ error: 'Coluna destino não encontrada' }, 400)
  }

  await persistence.projects.deleteColumn(userPersistenceContext(ctx), projectId, colId, body.moveToColumnId ?? undefined)

  return c.json({ ok: true })
})
