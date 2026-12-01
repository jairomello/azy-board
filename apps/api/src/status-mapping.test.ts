import { beforeAll, describe, expect, test } from 'bun:test'
import { fileURLToPath } from 'node:url'

// Change mapeamento-status-colunas — mapeamento status → coluna no estilo Jira.
process.env.DATABASE_URL = ':memory:'

const { app } = await import('./index')
const { db } = await import('./db/index')
const { tenants, users } = await import('./db/schema')
const { signJwt } = await import('./services/auth')
const { generateId } = await import('./utils/id')
const { migrate } = await import('drizzle-orm/bun-sqlite/migrator')

await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })

async function token(userId: string, tenantId: string) {
  return signJwt({ sub: userId, tenantId, email: `${userId}@test.local`, role: 'user' })
}

async function request(path: string, session: string, init: RequestInit = {}) {
  return app.fetch(new Request(`http://test.local/api${path}`, {
    ...init,
    headers: { cookie: `session=${session}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
  }))
}

type ColumnResponse = { id: string; name: string; baseStatus: string; statuses: string[] | null; position: number }
type ItemResponse = { id: string; status: string; columnId: string | null }
type Issue = { code: string; columnId?: string; status?: string; count?: number }
type ErrorBody = { code?: string; error?: string | { code?: string } }

/** Contrato unificado de erro: o código pode vir na raiz ou em `error.code`. */
function errorCode(body: ErrorBody): string | undefined {
  return body.code ?? (typeof body.error === 'object' ? body.error?.code : undefined)
}

let tenantId: string
let adminSession: string

beforeAll(async () => {
  tenantId = generateId()
  const adminId = generateId()
  const now = new Date().toISOString()
  await db.insert(tenants).values({ id: tenantId, name: 'Tenant Mapeamento', slug: `t-${tenantId}`, createdAt: now })
  await db.insert(users).values({
    id: adminId, tenantId, email: `admin-${adminId}@test.local`, passwordHash: 'hash', name: 'Admin Mapeamento',
    theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', globalGroup: 'ADMIN', createdAt: now,
  })
  adminSession = await token(adminId, tenantId)
})

async function createProject(name: string, extra: Record<string, unknown> = {}) {
  const created = await request('/projects', adminSession, {
    method: 'POST', body: JSON.stringify({ name, boardMode: 'SIMPLE', ...extra }),
  })
  expect(created.status).toBe(201)
  return await created.json() as { id: string; statusMappingMode: string }
}

async function listColumns(projectId: string): Promise<ColumnResponse[]> {
  const response = await request(`/projects/${projectId}/columns`, adminSession)
  expect(response.status).toBe(200)
  return await response.json() as ColumnResponse[]
}

function byName(columns: ColumnResponse[], name: string): ColumnResponse {
  const column = columns.find(candidate => candidate.name === name)
  if (!column) throw new Error(`Coluna ${name} não encontrada`)
  return column
}

async function createTask(projectId: string, title: string, columnId?: string) {
  const response = await request(`/projects/${projectId}/items`, adminSession, {
    method: 'POST', body: JSON.stringify({ title, type: 'TASK', ...(columnId ? { columnId } : {}) }),
  })
  expect(response.status).toBe(201)
  return await response.json() as ItemResponse
}

async function patchItem(projectId: string, itemId: string, body: Record<string, unknown>) {
  const response = await request(`/projects/${projectId}/items/${itemId}`, adminSession, { method: 'PATCH', body: JSON.stringify(body) })
  return { status: response.status, body: await response.json() as ItemResponse & { code?: string; item?: ItemResponse } }
}

async function getItem(projectId: string, itemId: string): Promise<ItemResponse> {
  const response = await request(`/projects/${projectId}/items/${itemId}`, adminSession)
  expect(response.status).toBe(200)
  const body = await response.json() as ItemResponse & { item?: ItemResponse }
  return body.item ?? body
}

async function move(projectId: string, itemId: string, columnId: string, status?: string) {
  const response = await request(`/projects/${projectId}/items/${itemId}/move`, adminSession, {
    method: 'PATCH', body: JSON.stringify({ columnId, ...(status ? { status } : {}) }),
  })
  return { status: response.status, body: await response.json() as { item?: ItemResponse; status?: string } & ErrorBody }
}

function mappingOf(columns: ColumnResponse[], overrides: Record<string, string[]> = {}) {
  return columns.map(column => ({ columnId: column.id, statuses: overrides[column.name] ?? column.statuses ?? [column.baseStatus] }))
}

async function preview(projectId: string, mapping: Array<{ columnId: string; statuses: string[] }>) {
  const response = await request(`/projects/${projectId}/columns/status-mapping/preview`, adminSession, {
    method: 'POST', body: JSON.stringify({ mapping }),
  })
  expect(response.status).toBe(200)
  return await response.json() as { errors: Issue[]; warnings: Issue[]; relocations: Array<{ status: string; fromColumnId: string | null; toColumnId: string; count: number }>; relocatedCount: number }
}

async function saveMapping(projectId: string, mapping: Array<{ columnId: string; statuses: string[] }>) {
  const response = await request(`/projects/${projectId}/columns/status-mapping`, adminSession, {
    method: 'PUT', body: JSON.stringify({ mapping }),
  })
  return { status: response.status, body: await response.json() as { relocatedCount?: number; warnings?: Issue[]; errors?: Issue[] } & ErrorBody }
}

describe('projeto existente (LEGACY) não muda', () => {
  let projectId: string

  test('mantém as 6 colunas clássicas, sem status mapeados', async () => {
    const project = await createProject('Projeto Clássico', { statusMappingMode: 'LEGACY' })
    projectId = project.id
    expect(project.statusMappingMode).toBe('LEGACY')
    const columns = await listColumns(projectId)
    expect(columns.map(column => column.name)).toEqual(['Backlog', 'A Fazer', 'Fazendo', 'A Testar', 'Testando', 'Concluídas'])
    expect(columns.every(column => column.statuses === null)).toBe(true)
  })

  test('status sem coluna continua sem mover o card (regra B22)', async () => {
    const task = await createTask(projectId, 'Card clássico')
    const updated = await patchItem(projectId, task.id, { status: 'IN_HOMOLOGATION' })
    expect(updated.status).toBe(200)
    const current = await getItem(projectId, task.id)
    expect(current.status).toBe('IN_HOMOLOGATION')
    expect(current.columnId).toBe(task.columnId)
  })

  test('gravar mapeamento é recusado no modo clássico', async () => {
    const columns = await listColumns(projectId)
    const saved = await saveMapping(projectId, mappingOf(columns))
    expect(saved.status).toBe(422)
    expect(errorCode(saved.body)).toBe('STATUS_MAPPING_LEGACY')
  })

  test('move com status diferente do status base é recusado', async () => {
    const columns = await listColumns(projectId)
    const task = await createTask(projectId, 'Move clássico')
    const moved = await move(projectId, task.id, byName(columns, 'Fazendo').id, 'BLOCKED')
    expect(moved.status).toBe(422)
    expect(errorCode(moved.body)).toBe('STATUS_NOT_IN_COLUMN')
  })

  test('coluna criada sem status usa Não iniciada, como antes', async () => {
    const created = await request(`/projects/${projectId}/columns`, adminSession, {
      method: 'POST', body: JSON.stringify({ name: 'Sem status informado' }),
    })
    expect(created.status).toBe(201)
    const column = await created.json() as ColumnResponse & { baseStatus: string }
    expect(column.baseStatus).toBe('NOT_STARTED')
    expect(column.statuses ?? null).toBeNull()
  })
})

describe('projeto novo (MAPPED)', () => {
  let projectId: string
  let columns: ColumnResponse[]

  test('nasce com 5 colunas e cada status em uma única coluna', async () => {
    const project = await createProject('Projeto Mapeado')
    projectId = project.id
    expect(project.statusMappingMode).toBe('MAPPED')
    columns = await listColumns(projectId)
    expect(columns.map(column => [column.name, column.statuses])).toEqual([
      ['Backlog', ['NOT_STARTED']],
      ['A Fazer', ['PLANNED']],
      ['Fazendo', ['IN_PROGRESS', 'BLOCKED']],
      ['Em homologação', ['IN_HOMOLOGATION']],
      ['Concluídas', ['DONE', 'CANCELLED']],
    ])
    expect(byName(columns, 'Fazendo').baseStatus).toBe('IN_PROGRESS')
    const detail = await request(`/projects/${projectId}`, adminSession)
    expect((await detail.json() as { statusMappingMode: string }).statusMappingMode).toBe('MAPPED')
  })

  test('criação usa o status padrão da coluna de destino', async () => {
    const backlog = await createTask(projectId, 'No backlog')
    expect(backlog.columnId).toBe(byName(columns, 'Backlog').id)
    expect(backlog.status).toBe('NOT_STARTED')
    const doing = await createTask(projectId, 'Direto em Fazendo', byName(columns, 'Fazendo').id)
    expect(doing.status).toBe('IN_PROGRESS')
  })

  test('mudar o status leva o card para a coluna mapeada', async () => {
    const task = await createTask(projectId, 'Vai para homologação')
    const updated = await patchItem(projectId, task.id, { status: 'IN_HOMOLOGATION' })
    expect(updated.status).toBe(200)
    const current = await getItem(projectId, task.id)
    expect(current.status).toBe('IN_HOMOLOGATION')
    expect(current.columnId).toBe(byName(columns, 'Em homologação').id)
  })

  test('status aceito pela coluna atual não move o card', async () => {
    const task = await createTask(projectId, 'Bloqueado em Fazendo', byName(columns, 'Fazendo').id)
    await patchItem(projectId, task.id, { status: 'BLOCKED' })
    const current = await getItem(projectId, task.id)
    expect(current.status).toBe('BLOCKED')
    expect(current.columnId).toBe(byName(columns, 'Fazendo').id)
  })

  test('arrasto com zona de status grava o status escolhido; fora da coluna é recusado', async () => {
    const task = await createTask(projectId, 'Arrasto por zona')
    const blocked = await move(projectId, task.id, byName(columns, 'Fazendo').id, 'BLOCKED')
    expect(blocked.status).toBe(200)
    expect(blocked.body.status).toBe('BLOCKED')
    const refused = await move(projectId, task.id, byName(columns, 'Fazendo').id, 'DONE')
    expect(refused.status).toBe(422)
    expect(errorCode(refused.body)).toBe('STATUS_NOT_IN_COLUMN')
  })

  test('arrasto sem zona mantém o status aceito ou aplica o padrão', async () => {
    const task = await createTask(projectId, 'Arrasto simples')
    const first = await move(projectId, task.id, byName(columns, 'Fazendo').id)
    expect(first.body.status).toBe('IN_PROGRESS')
    await patchItem(projectId, task.id, { status: 'BLOCKED' })
    const done = await move(projectId, task.id, byName(columns, 'Concluídas').id)
    expect(done.body.status).toBe('DONE')
  })

  test('claim leva à coluna do IN_PROGRESS', async () => {
    const task = await createTask(projectId, 'Claim mapeado')
    const response = await request(`/projects/${projectId}/items/${task.id}/claim`, adminSession, { method: 'PATCH' })
    expect(response.status).toBe(200)
    const current = await getItem(projectId, task.id)
    expect(current.status).toBe('IN_PROGRESS')
    expect(current.columnId).toBe(byName(columns, 'Fazendo').id)
  })

  test('liberar a atribuição mantém o status aceito pela coluna', async () => {
    const task = await createTask(projectId, 'Bloqueado e liberado', byName(columns, 'Fazendo').id)
    await request(`/projects/${projectId}/items/${task.id}/claim`, adminSession, { method: 'PATCH' })
    await patchItem(projectId, task.id, { status: 'BLOCKED' })
    const response = await request(`/projects/${projectId}/items/${task.id}/release`, adminSession, { method: 'PATCH' })
    expect(response.status).toBe(200)
    expect((await getItem(projectId, task.id)).status).toBe('BLOCKED')
  })

  test('edição em lote reconcilia status e coluna pelo mapeamento', async () => {
    const task = await createTask(projectId, 'Lote mapeado')
    const response = await request(`/projects/${projectId}/batch/items/update`, adminSession, {
      method: 'POST',
      body: JSON.stringify({ filters: { itemIds: [task.id] }, changes: [{ field: 'status', operation: 'SET', value: 'CANCELLED' }] }),
    })
    expect(response.status).toBe(200)
    const current = await getItem(projectId, task.id)
    expect(current.status).toBe('CANCELLED')
    expect(current.columnId).toBe(byName(columns, 'Concluídas').id)
  })

  test('prévia aponta Em homologação no Backlog como categoria misturada', async () => {
    const result = await preview(projectId, mappingOf(columns, {
      Backlog: ['NOT_STARTED', 'IN_HOMOLOGATION'],
      'Em homologação': [],
    }))
    expect(result.errors).toEqual([])
    expect(result.warnings.map(issue => issue.code)).toContain('MIXED_CATEGORY')
    expect(result.warnings).toContainEqual({ code: 'EMPTY_COLUMN', columnId: byName(columns, 'Em homologação').id })
    expect(result.relocations).toEqual([{ status: 'IN_HOMOLOGATION', fromColumnId: byName(columns, 'Em homologação').id, toColumnId: byName(columns, 'Backlog').id, count: 1 }])
  })

  test('status em duas colunas é erro e não grava', async () => {
    const result = await preview(projectId, mappingOf(columns, { Backlog: ['NOT_STARTED', 'DONE'] }))
    expect(result.errors.map(issue => issue.code)).toEqual(['DUPLICATED_STATUS'])
    const saved = await saveMapping(projectId, mappingOf(columns, { Backlog: ['NOT_STARTED', 'DONE'] }))
    expect(saved.status).toBe(400)
    expect(errorCode(saved.body)).toBe('INVALID_STATUS_MAPPING')
  })

  test('gravar realoca os cards e a coluna vazia deixa de receber cards', async () => {
    const homologation = byName(columns, 'Em homologação')
    const saved = await saveMapping(projectId, mappingOf(columns, {
      Fazendo: ['IN_PROGRESS', 'BLOCKED', 'IN_HOMOLOGATION'],
      'Em homologação': [],
    }))
    expect(saved.status).toBe(200)
    expect(saved.body.relocatedCount).toBe(1)
    columns = await listColumns(projectId)
    expect(byName(columns, 'Fazendo').statuses).toEqual(['IN_PROGRESS', 'BLOCKED', 'IN_HOMOLOGATION'])
    const task = await createTask(projectId, 'Para coluna vazia')
    const refused = await move(projectId, task.id, homologation.id)
    expect(refused.status).toBe(422)
    expect(errorCode(refused.body)).toBe('COLUMN_WITHOUT_STATUS')
  })

  test('status sem coluna mantém o card onde está', async () => {
    const saved = await saveMapping(projectId, mappingOf(columns, { 'Concluídas': ['DONE'] }))
    expect(saved.status).toBe(200)
    expect(saved.body.warnings?.find(issue => issue.code === 'UNMAPPED_STATUS')).toMatchObject({ status: 'CANCELLED', count: 1 })
    const task = await createTask(projectId, 'Cancelar sem coluna', byName(columns, 'Fazendo').id)
    await patchItem(projectId, task.id, { status: 'CANCELLED' })
    const current = await getItem(projectId, task.id)
    expect(current.status).toBe('CANCELLED')
    expect(current.columnId).toBe(byName(columns, 'Fazendo').id)
  })

  test('trocar o status padrão só reordena a lista e não altera os cards', async () => {
    const doing = byName(columns, 'Fazendo')
    const task = await createTask(projectId, 'Padrão da coluna', doing.id)
    const response = await request(`/projects/${projectId}/columns/${doing.id}`, adminSession, {
      method: 'PATCH', body: JSON.stringify({ baseStatus: 'BLOCKED' }),
    })
    expect(response.status).toBe(200)
    columns = await listColumns(projectId)
    expect(byName(columns, 'Fazendo').statuses).toEqual(['BLOCKED', 'IN_PROGRESS', 'IN_HOMOLOGATION'])
    expect(byName(columns, 'Fazendo').baseStatus).toBe('BLOCKED')
    expect((await getItem(projectId, task.id)).status).toBe('IN_PROGRESS')
    const refused = await request(`/projects/${projectId}/columns/${doing.id}`, adminSession, {
      method: 'PATCH', body: JSON.stringify({ baseStatus: 'DONE' }),
    })
    expect(refused.status).toBe(422)
  })

  test('coluna nova recebe o status só se ele estiver livre', async () => {
    const taken = await request(`/projects/${projectId}/columns`, adminSession, {
      method: 'POST', body: JSON.stringify({ name: 'Outra execução', baseStatus: 'IN_PROGRESS' }),
    })
    expect(taken.status).toBe(201)
    expect((await taken.json() as ColumnResponse).statuses).toEqual([])
    const free = await request(`/projects/${projectId}/columns`, adminSession, {
      method: 'POST', body: JSON.stringify({ name: 'Canceladas', baseStatus: 'CANCELLED' }),
    })
    expect((await free.json() as ColumnResponse).statuses).toEqual(['CANCELLED'])
  })

  test('coluna nova sem status pedido nasce vazia (o admin arrasta os status no editor)', async () => {
    const created = await request(`/projects/${projectId}/columns`, adminSession, {
      method: 'POST', body: JSON.stringify({ name: 'Revisão' }),
    })
    expect(created.status).toBe(201)
    expect((await created.json() as ColumnResponse).statuses).toEqual([])
  })
})

type ConversionPreview = {
  mapping: Array<{ columnId: string; statuses: string[] }>
  duplicates: Array<{ status: string; keptColumnId: string; emptiedColumnIds: string[] }>
  warnings: Issue[]
  alertedCount: number
}

async function conversionPreview(projectId: string) {
  const response = await request(`/projects/${projectId}/columns/status-mapping/conversion`, adminSession)
  return { status: response.status, body: await response.json() as ConversionPreview & ErrorBody }
}

async function convert(projectId: string, mapping: ConversionPreview['mapping']) {
  const response = await request(`/projects/${projectId}/columns/status-mapping/convert`, adminSession, {
    method: 'POST', body: JSON.stringify({ mapping }),
  })
  return { status: response.status, body: await response.json() as { statusMappingMode?: string; columns?: ColumnResponse[]; alertedCount?: number } & ErrorBody }
}

async function revert(projectId: string) {
  const response = await request(`/projects/${projectId}/columns/status-mapping/revert`, adminSession, { method: 'POST' })
  return { status: response.status, body: await response.json() as { statusMappingMode?: string; columns?: ColumnResponse[] } & ErrorBody }
}

async function projectMode(projectId: string) {
  const response = await request(`/projects/${projectId}`, adminSession)
  expect(response.status).toBe(200)
  return (await response.json() as { statusMappingMode: string }).statusMappingMode
}

const convertedItemIds: string[] = []
async function listItemsOf(projectId: string): Promise<ItemResponse[]> {
  return Promise.all(convertedItemIds.map(id => getItem(projectId, id)))
}

describe('conversão de projeto clássico (LEGACY → MAPPED)', () => {
  let projectId: string
  let positions: Map<string, string | null>
  let homologationInBacklog: ItemResponse

  test('prévia: cada coluna recebe o status base; repetidos ficam na primeira; nada é gravado', async () => {
    projectId = (await createProject('Projeto a converter', { statusMappingMode: 'LEGACY' })).id
    const columns = await listColumns(projectId)
    for (const [title, column] of [['No backlog', 'Backlog'], ['Em A Fazer', 'A Fazer'], ['Em Testando', 'Testando']] as const) {
      convertedItemIds.push((await createTask(projectId, title, byName(columns, column).id)).id)
    }
    homologationInBacklog = await createTask(projectId, 'Homologação no Backlog', byName(columns, 'Backlog').id)
    convertedItemIds.push(homologationInBacklog.id)
    expect((await patchItem(projectId, homologationInBacklog.id, { status: 'IN_HOMOLOGATION' })).status).toBe(200)
    positions = new Map((await listItemsOf(projectId)).map(item => [item.id, item.columnId]))

    const preview = await conversionPreview(projectId)
    expect(preview.status).toBe(200)
    const statusesOf = (name: string) => preview.body.mapping.find(entry => entry.columnId === byName(columns, name).id)?.statuses
    expect(statusesOf('Backlog')).toEqual(['NOT_STARTED'])
    expect(statusesOf('A Fazer')).toEqual([])
    expect(statusesOf('Fazendo')).toEqual(['IN_PROGRESS'])
    expect(statusesOf('A Testar')).toEqual([])
    expect(statusesOf('Testando')).toEqual([])
    expect(statusesOf('Concluídas')).toEqual(['DONE'])
    expect(preview.body.duplicates).toEqual([
      { status: 'NOT_STARTED', keptColumnId: byName(columns, 'Backlog').id, emptiedColumnIds: [byName(columns, 'A Fazer').id] },
      { status: 'IN_PROGRESS', keptColumnId: byName(columns, 'Fazendo').id, emptiedColumnIds: [byName(columns, 'A Testar').id, byName(columns, 'Testando').id] },
    ])
    expect(preview.body.warnings.filter(issue => issue.code === 'EMPTY_COLUMN').length).toBe(3)
    expect(preview.body.warnings.find(issue => issue.code === 'UNMAPPED_STATUS' && issue.status === 'IN_HOMOLOGATION')?.count).toBe(1)
    // A Fazer (Não iniciada fica no Backlog), Testando (Em andamento fica em Fazendo) e o card em homologação.
    expect(preview.body.alertedCount).toBe(3)
    expect(await projectMode(projectId)).toBe('LEGACY')
  })

  test('converter grava o modo e os status sem mover nenhum card', async () => {
    const preview = await conversionPreview(projectId)
    const converted = await convert(projectId, preview.body.mapping)
    expect(converted.status).toBe(200)
    expect(converted.body.statusMappingMode).toBe('MAPPED')
    expect(await projectMode(projectId)).toBe('MAPPED')
    const columns = await listColumns(projectId)
    expect(columns.every(column => Array.isArray(column.statuses))).toBe(true)
    expect(byName(columns, 'Testando').statuses).toEqual([])
    expect(byName(columns, 'Testando').baseStatus).toBe('IN_PROGRESS')
    for (const item of await listItemsOf(projectId)) expect(item.columnId).toBe(positions.get(item.id) ?? null)
    expect((await getItem(projectId, homologationInBacklog.id)).status).toBe('IN_HOMOLOGATION')
  })

  test('depois da conversão o projeto segue as regras do modo mapeado', async () => {
    const columns = await listColumns(projectId)
    const task = await createTask(projectId, 'Depois da conversão', byName(columns, 'Backlog').id)
    const refused = await move(projectId, task.id, byName(columns, 'Testando').id)
    expect(refused.status).toBe(422)
    const saved = await saveMapping(projectId, mappingOf(columns, { Testando: ['IN_HOMOLOGATION'] }))
    expect(saved.status).toBe(200)
    expect((await getItem(projectId, homologationInBacklog.id)).columnId).toBe(byName(columns, 'Testando').id)
  })

  test('a primeira gravação depois da conversão leva os cards com alerta à coluna do status e registra no histórico', async () => {
    const columns = await listColumns(projectId)
    const titled = async (title: string) => {
      const response = await request(`/projects/${projectId}/items?limit=100`, adminSession)
      const body = await response.json() as { data?: Array<ItemResponse & { title: string }> } | Array<ItemResponse & { title: string }>
      const list = Array.isArray(body) ? body : body.data ?? []
      return list.find(item => item.title === title)!
    }
    // Os cards criados em "A Fazer" e "Testando" no modo clássico nascem "Não iniciada"; as duas colunas
    // ficaram sem status, e a gravação os levou ao Backlog, dono de "Não iniciada".
    expect((await titled('Em Testando')).status).toBe('NOT_STARTED')
    expect((await titled('Em A Fazer')).columnId).toBe(byName(columns, 'Backlog').id)
    expect((await titled('Em Testando')).columnId).toBe(byName(columns, 'Backlog').id)
    const logs = await request(`/projects/${projectId}/items/${homologationInBacklog.id}/logs?type=auto`, adminSession)
    expect(logs.status).toBe(200)
    const activities = (await logs.json() as { data: Array<{ activity: string }> }).data.map(log => log.activity)
    expect(activities).toContain("Movido de 'Backlog' para 'Testando' pelo mapeamento de status")
    const fromTesting = await request(`/projects/${projectId}/items/${(await titled('Em Testando')).id}/logs?type=auto`, adminSession)
    expect((await fromTesting.json() as { data: Array<{ activity: string }> }).data.map(log => log.activity))
      .toContain("Movido de 'Testando' para 'Backlog' pelo mapeamento de status")
  })

  test('converter de novo é recusado', async () => {
    const preview = await conversionPreview(projectId)
    expect(preview.status).toBe(409)
    expect(errorCode(preview.body)).toBe('STATUS_MAPPING_ALREADY_MAPPED')
    const again = await convert(projectId, [])
    expect(again.status).toBe(409)
    expect(errorCode(again.body)).toBe('STATUS_MAPPING_ALREADY_MAPPED')
  })

  test('voltar ao modo clássico limpa os status e não move cards', async () => {
    const before = new Map((await listItemsOf(projectId)).map(item => [item.id, item.columnId]))
    const reverted = await revert(projectId)
    expect(reverted.status).toBe(200)
    expect(reverted.body.statusMappingMode).toBe('LEGACY')
    expect(await projectMode(projectId)).toBe('LEGACY')
    const columns = await listColumns(projectId)
    expect(columns.every(column => column.statuses === null)).toBe(true)
    expect(byName(columns, 'Testando').baseStatus).toBe('IN_HOMOLOGATION')
    for (const item of await listItemsOf(projectId)) expect(item.columnId).toBe(before.get(item.id) ?? null)
    const twice = await revert(projectId)
    expect(twice.status).toBe(409)
    expect(errorCode(twice.body)).toBe('STATUS_MAPPING_ALREADY_LEGACY')
  })

  test('prévia antiga é recusada se as colunas mudaram', async () => {
    const preview = await conversionPreview(projectId)
    expect(preview.status).toBe(200)
    const created = await request(`/projects/${projectId}/columns`, adminSession, { method: 'POST', body: JSON.stringify({ name: 'Nova coluna', baseStatus: 'BLOCKED' }) })
    expect(created.status).toBe(201)
    const stale = await convert(projectId, preview.body.mapping)
    expect(stale.status).toBe(409)
    expect(errorCode(stale.body)).toBe('STATUS_MAPPING_CONVERSION_STALE')
    expect(await projectMode(projectId)).toBe('LEGACY')
  })

  test('membro sem papel de admin não converte', async () => {
    const memberId = generateId()
    await db.insert(users).values({
      id: memberId, tenantId, email: `member-${memberId}@test.local`, passwordHash: 'hash', name: 'Membro',
      theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', globalGroup: 'TEAM_MEMBER', createdAt: new Date().toISOString(),
    })
    const memberSession = await token(memberId, tenantId)
    const response = await request(`/projects/${projectId}/columns/status-mapping/conversion`, memberSession)
    expect([403, 404]).toContain(response.status)
  })
})
