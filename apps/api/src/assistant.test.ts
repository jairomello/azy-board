import { fileURLToPath } from 'node:url'

import { beforeAll, describe, expect, test } from 'bun:test'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'
import { eq } from 'drizzle-orm'

process.env.DATABASE_URL = ':memory:'
process.env.ASSISTANT_ENCRYPTION_KEY = 'a'.repeat(64)

const { app } = await import('./index')
const { db } = await import('./db/index')
const { tenants, users, projects, projectAnalyticsCoverage, assistantCredentials, assistantModelConfigs, assistantSettings, assistantConversations, assistantMessages, assistantRuns, assistantEvents, assistantApprovals, assistantToolCalls } = await import('./db/schema')
const { signJwt } = await import('./services/auth')
const { generateId } = await import('./utils/id')
const { decryptAssistantSecret, encryptAssistantSecret } = await import('./services/assistantEncryption')
const { probeOpenAICredential } = await import('./services/openaiProvider')
const { persistence } = await import('./persistence/runtime')
const { executeAssistantRun } = await import('./services/assistantRunExecutor')
const { estimateRequestedActions, formatAssistantPromptContext, itemTypeScopeForMessage, toolsForMessage, canUseProject, toolApi, screenOverviewFromSnapshot } = await import('./routes/assistant')

await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })

async function request(path: string, userId: string, tenantId: string, method = 'GET') {
  const session = await signJwt({ sub: userId, tenantId, email: `${userId}@test.local`, role: 'user' })
  return app.fetch(new Request(`http://test.local/api${path}`, { method, headers: { cookie: `session=${session}` } }))
}

async function requestJson(path: string, userId: string, tenantId: string, method: string, body: unknown) {
  const session = await signJwt({ sub: userId, tenantId, email: `${userId}@test.local`, role: 'user' })
  return app.fetch(new Request(`http://test.local/api${path}`, { method, headers: { cookie: `session=${session}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))
}

async function user(tenantId: string, group: 'ROOT' | 'ADMIN') {
  const id = generateId()
  await db.insert(users).values({ id, tenantId, email: `${id}@test.local`, passwordHash: 'hash', name: group, globalGroup: group, createdAt: new Date().toISOString(), theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR' })
  return id
}

let tenantId: string
let otherTenantId: string
let rootId: string
let otherRootId: string
let adminId: string

describe('configuração Root do Azy Agent', () => {
  beforeAll(async () => {
    tenantId = generateId()
    otherTenantId = generateId()
    await db.insert(tenants).values([
      { id: tenantId, name: 'Tenant A', slug: `a-${tenantId}`, createdAt: new Date().toISOString() },
      { id: otherTenantId, name: 'Tenant B', slug: `b-${otherTenantId}`, createdAt: new Date().toISOString() },
    ])
    rootId = await user(tenantId, 'ROOT')
    adminId = await user(tenantId, 'ADMIN')
    otherRootId = await user(otherTenantId, 'ROOT')
  })

  test('exige ROOT e isola o tenant', async () => {
    expect((await request('/assistant/root', adminId, tenantId)).status).toBe(403)
    expect((await request('/assistant/root', otherRootId, otherTenantId)).status).toBe(200)
    const response = await request('/assistant/root', rootId, tenantId)
    expect(await response.json()).toMatchObject({ enabled: false, configured: false })
  })

  test('expõe somente disponibilidade para usuário não-Root', async () => {
    const response = await request('/assistant/availability', adminId, tenantId)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ enabled: false, configured: false })
  })

  test('não permite habilitar o agente sem modelo validado', async () => {
    const response = await requestJson('/assistant/root/availability', rootId, tenantId, 'PATCH', { enabled: true })
    expect(response.status).toBe(422)
    expect(await response.json()).toMatchObject({ error: { code: 'PROVIDER_NOT_VALIDATED' } })
  })

  test('Root consulta e configura governança do tenant dentro de limites seguros', async () => {
    const current = await request('/assistant/root', rootId, tenantId)
    expect((await current.json() as { governance: { requestsPerMinute: number } }).governance.requestsPerMinute).toBe(10)
    const updated = await requestJson('/assistant/root/governance', rootId, tenantId, 'PATCH', { requestsPerMinute: 40, maxSteps: 12, dailyBudgetMicros: 4_000_000 })
    expect(updated.status).toBe(200)
    expect(await updated.json()).toMatchObject({ governance: { requestsPerMinute: 40, maxSteps: 12, dailyBudgetMicros: 4_000_000 } })
    expect((await requestJson('/assistant/root/governance', rootId, tenantId, 'PATCH', { maxSteps: 0 })).status).toBe(400)
    expect((await requestJson('/assistant/root/governance', adminId, tenantId, 'PATCH', { maxSteps: 12 })).status).toBe(403)
  })

  test('revogação desabilita e remove referência utilizável', async () => {
    const now = new Date().toISOString()
    const credentialId = generateId()
    await db.insert(assistantCredentials).values({ id: credentialId, tenantId, provider: 'OPENAI', credentialMode: 'API_KEY', ciphertext: (await encryptAssistantSecret('secret-value')).ciphertext, ciphertextVersion: 1, keyPrefix: 'sk-test...', scopesJson: '[]', createdBy: rootId, createdAt: now })
    await db.insert(assistantSettings).values({ tenantId, enabled: true, provider: 'OPENAI', model: 'gpt-4o-mini', credentialMode: 'API_KEY', credentialId, validationStatus: 'VALID', validatedAt: now, updatedAt: now }).onConflictDoUpdate({ target: assistantSettings.tenantId, set: { enabled: true, credentialId, validationStatus: 'VALID' } })
    const response = await request('/assistant/root/provider/revoke', rootId, tenantId, 'POST')
    expect(response.status).toBe(200)
    const setting = (await db.select().from(assistantSettings).where(eq(assistantSettings.tenantId, tenantId)))[0]!
    expect(setting).toMatchObject({ enabled: false, credentialId: null, validationStatus: 'UNVALIDATED' })
    expect((await db.select().from(assistantCredentials).where(eq(assistantCredentials.id, credentialId)))[0]?.revokedAt).toBeString()
  })

  test('cifra segredo sem permitir recuperá-lo do ciphertext', async () => {
    const encrypted = await encryptAssistantSecret('sk-secret-value')
    expect(encrypted.ciphertext).not.toContain('sk-secret-value')
    expect(await decryptAssistantSecret(encrypted.ciphertext, encrypted.version)).toBe('sk-secret-value')
  })

  test('converte timeout do provider em resultado seguro', async () => {
    const result = await probeOpenAICredential('sk-test', 'gpt-4o-mini', {
      timeoutMs: 5,
      fetch: (async () => await new Promise<Response>(() => undefined)) as unknown as typeof fetch,
    })
    expect(result).toMatchObject({ status: 'INVALID', reason: 'Timeout ao testar o provider' })
  })
})

describe('API de chat do Azy Agent', () => {
  let conversationId: string
  let runId: string

  beforeAll(async () => {
    const now = new Date().toISOString()
    const credentialId = generateId()
    await db.insert(assistantCredentials).values({ id: credentialId, tenantId, provider: 'OPENAI', credentialMode: 'API_KEY', ciphertext: (await encryptAssistantSecret('chat-secret')).ciphertext, ciphertextVersion: 1, keyPrefix: 'sk-chat...', scopesJson: '[]', createdBy: rootId, createdAt: now })
    await db.update(assistantSettings).set({ enabled: true, provider: 'OPENAI', model: 'gpt-4o-mini', credentialMode: 'API_KEY', credentialId, validationStatus: 'VALID', validatedAt: now, updatedAt: now }).where(eq(assistantSettings.tenantId, tenantId))
    await db.insert(assistantModelConfigs).values({ id: generateId(), tenantId, provider: 'OPENAI', model: 'gpt-4o-mini', credentialId, position: 0, enabled: true, validationStatus: 'VALID', validatedAt: now, createdAt: now, updatedAt: now })
    await db.insert(assistantModelConfigs).values({ id: generateId(), tenantId, provider: 'OPENAI', model: 'gpt-4o-mini', credentialId, position: 0, enabled: true, validationStatus: 'VALID', validatedAt: now, createdAt: now, updatedAt: now })
  })

  test('worker executa uma run enfileirada com a configuração ativa do tenant', async () => {
    const now = new Date().toISOString()
    const workerConversationId = generateId(), runId = generateId()
    await db.insert(assistantConversations).values({ id: workerConversationId, tenantId, userId: rootId, createdAt: now, updatedAt: now })
    const previousProvider = process.env.AZY_AGENT_PROVIDER
    process.env.AZY_AGENT_PROVIDER = 'stub'
    try {
      await persistence.agent.insertRun({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, {
        id: runId, conversationId: workerConversationId, userId: rootId, model: 'gpt-4o-mini', idempotencyKey: `worker-${runId}`,
        executionContextJson: JSON.stringify({
          transcript: [{ role: 'system', content: 'Contexto autorizado do teste' }, { role: 'user', content: 'Responda ao teste' }],
          toolAllowlist: [], runContext: { screen: 'global-other' },
          counters: { steps: 0, calls: 0, inputTokens: 0, outputTokens: 0, costMicros: 0 },
        }),
        createdAt: now, expiresAt: new Date(Date.now() + 90_000).toISOString(),
      })
      await executeAssistantRun(runId, tenantId)
    } finally {
      if (previousProvider === undefined) delete process.env.AZY_AGENT_PROVIDER
      else process.env.AZY_AGENT_PROVIDER = previousProvider
    }
    const run = await persistence.agent.getRun({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, runId)
    expect(run?.status).toBe('COMPLETED')
    expect(run?.model).toBe('OPENAI/gpt-4o-mini')
    const messages = await persistence.agent.listMessages({ tenantId, actorUserId: null, actorKind: 'SYSTEM' }, workerConversationId)
    expect(messages.some(message => message.role === 'ASSISTANT' && message.content.includes('Resposta determinística'))).toBe(true)
  })

  test('lista e reordena modelos Root sem expor segredos nem cruzar tenants', async () => {
    const existingModels = await db.select().from(assistantModelConfigs).where(eq(assistantModelConfigs.tenantId, tenantId))
    expect(existingModels.length).toBeGreaterThan(0)
    const baseline = existingModels[0]!
    await db.delete(assistantModelConfigs).where(eq(assistantModelConfigs.tenantId, tenantId))
    await db.insert(assistantModelConfigs).values({
      id: baseline.id, tenantId, provider: baseline.provider, model: baseline.model, credentialId: baseline.credentialId,
      position: 0, enabled: true, validationStatus: 'VALID', validatedAt: baseline.validatedAt, createdAt: baseline.createdAt, updatedAt: baseline.updatedAt,
    })
    const listed = await request('/assistant/root/models', rootId, tenantId)
    expect(listed.status).toBe(200)
    const initial = await listed.json() as { models: Array<{ id: string; model: string; keyPrefix: string }> }
    expect(initial.models).toHaveLength(1)
    expect(initial.models[0]).toMatchObject({ model: 'gpt-4o-mini', keyPrefix: 'sk-chat...' })
    expect(JSON.stringify(initial)).not.toContain('chat-secret')
    expect((await request('/assistant/root/models', adminId, tenantId)).status).toBe(403)
    expect(await (await request('/assistant/root/models', otherRootId, otherTenantId)).json()).toEqual({ models: [] })

    const originalFetch = globalThis.fetch
    globalThis.fetch = (async () => new Response(JSON.stringify({ data: [{ id: 'openrouter/fallback-test' }] }), { headers: { 'Content-Type': 'application/json' } })) as unknown as typeof fetch
    let modelId = ''
    let credentialId = ''
    try {
      const created = await requestJson('/assistant/root/models', rootId, tenantId, 'POST', { provider: 'OPENROUTER', model: 'openrouter/fallback-test', secret: 'or-second-secret' })
      expect(created.status).toBe(201)
      const createdModel = await created.json() as { id: string; model: string; keyPrefix: string; secret?: string; ciphertext?: string }
      expect(createdModel).toMatchObject({ model: 'openrouter/fallback-test', keyPrefix: 'or-seco...' })
      expect(createdModel.secret).toBeUndefined()
      expect(createdModel.ciphertext).toBeUndefined()
      modelId = createdModel.id
      const tested = await requestJson(`/assistant/root/models/${modelId}/test`, rootId, tenantId, 'POST', { provider: 'OPENROUTER', model: 'openrouter/fallback-test' })
      expect(await tested.json()).toMatchObject({ status: 'VALID', model: 'openrouter/fallback-test' })
    } finally {
      globalThis.fetch = originalFetch
    }
    credentialId = (await db.select().from(assistantModelConfigs).where(eq(assistantModelConfigs.id, modelId)))[0]!.credentialId

    const reordered = await requestJson('/assistant/root/models/reorder', rootId, tenantId, 'PATCH', { orderedIds: [modelId, initial.models[0]!.id] })
    expect(reordered.status).toBe(200)
    const configs = await reordered.json() as { models: Array<{ id: string; position: number }> }
    expect(configs.models.map(model => [model.id, model.position])).toEqual([[modelId, 0], [initial.models[0]!.id, 1]])
    expect((await db.select().from(assistantSettings).where(eq(assistantSettings.tenantId, tenantId)))[0]?.model).toBe('openrouter/fallback-test')

    expect((await requestJson(`/assistant/root/models/${modelId}`, otherRootId, otherTenantId, 'PATCH', { enabled: false })).status).toBe(404)
    expect((await requestJson(`/assistant/root/models/${modelId}`, rootId, tenantId, 'PATCH', { enabled: false })).status).toBe(200)
    expect((await requestJson(`/assistant/root/models/${modelId}`, rootId, tenantId, 'DELETE', {})).status).toBe(200)
    expect((await db.select().from(assistantCredentials).where(eq(assistantCredentials.id, credentialId)))[0]?.revokedAt).toBeString()
  })

  test('cria, lista e isola conversa por ownership', async () => {
    const created = await requestJson('/assistant/conversations', rootId, tenantId, 'POST', { title: 'Privada' })
    expect(created.status).toBe(201)
    conversationId = (await created.json() as { id: string }).id
    expect((await request('/assistant/conversations', adminId, tenantId)).status).toBe(200)
    expect((await request(`/assistant/conversations/${conversationId}`, adminId, tenantId)).status).toBe(404)
    expect((await request(`/assistant/conversations/${conversationId}`, otherRootId, otherTenantId)).status).toBe(404)
  })

  test('bloqueia Admin sem associação em projeto restrito no Azy Agent', async () => {
    const projectId = generateId()
    await db.insert(projects).values({
      id: projectId,
      // [TENANT] Projeto restrito pertence ao tenant da conversa autenticada.
      tenantId,
      name: 'Projeto restrito do agente',
      isRestricted: true,
      isHidden: false,
      createdAt: new Date().toISOString(),
    })
    await db.insert(projectAnalyticsCoverage).values({
      projectId,
      // [TENANT] Cobertura do fixture permanece no tenant do projeto.
      tenantId,
      coverageStartedAt: new Date().toISOString(),
      baselineEventId: null,
      createdAt: new Date().toISOString(),
    })

    expect(await canUseProject(tenantId, adminId, 'ADMIN', projectId)).toBe(false)
    const response = await requestJson('/assistant/conversations', adminId, tenantId, 'POST', { projectId })
    expect(response.status).toBe(404)
  })

  test('bloqueia tamanho e quantidade de ações antes de persistir mensagem ou run', async () => {
    const messagesBefore = (await db.select().from(assistantMessages)).length
    const runsBefore = (await db.select().from(assistantRuns)).length
    const tooLong = await requestJson(`/assistant/conversations/${conversationId}/messages`, rootId, tenantId, 'POST', { content: 'á'.repeat(15_001) })
    expect(tooLong.status).toBe(413)
    expect(await tooLong.json()).toMatchObject({ error: { code: 'PAYLOAD_LIMIT', retryable: false } })
    const tooMany = Array.from({ length: 41 }, (_, index) => `Task — Ação ${index + 1}`).join('\n')
    const excessive = await requestJson(`/assistant/conversations/${conversationId}/messages`, rootId, tenantId, 'POST', { content: tooMany })
    expect(excessive.status).toBe(413)
    expect(await excessive.json()).toMatchObject({ error: { code: 'ACTION_LIMIT', retryable: false } })
    expect(await db.select().from(assistantMessages)).toHaveLength(messagesBefore)
    expect(await db.select().from(assistantRuns)).toHaveLength(runsBefore)
  })

  test('estima itens estruturados sem contar cabeçalho e Tipo duas vezes', () => {
    const prompt = 'Épico 1 — E\nTipo: EPIC\nHistória 1.1 — S\nTipo: STORY\nTask — T\nTipo: TASK'
    expect(estimateRequestedActions(prompt)).toBe(3)
    expect(toolsForMessage(`Cadastre a estrutura abaixo\n${prompt}`)).toEqual(['batch', 'list_modules', 'list_tasks', 'list_columns'])
    expect(toolsForMessage(`Crie um projeto e cadastre a estrutura abaixo\n${prompt}`)).toEqual(['create_project_structure'])
  })

  test('classifica cadastro de módulo com épicos e histórias como estrutura em batch', () => {
    const command = `cadastre esse módulo para mim com toda extrutura que descrevo abaixo:

Módulo: Cadastros Básicos

Épico: Configurações

História: Parâmetros

História: Mails Modelo

Épico: Administrativos

História: Person. jurídicas`

    expect(toolsForMessage(command)).toEqual(['batch', 'list_modules', 'list_tasks', 'list_columns'])
    expect(itemTypeScopeForMessage(command)).toEqual(['STORY'])
  })

  test('não confunde item chamado Projetos com criação de projeto', () => {
    const command = `cadastre esses épicos e histórias no módulo Cadastros Básicos (omita palavras Épicos e Histórias).

Épico: Operação

História: Projetos`

    expect(toolsForMessage(command)).toEqual(['batch', 'list_modules', 'list_tasks', 'list_columns'])
  })

  test('permite pedido cross-domain de projeto sem exigir rota específica', () => {
    expect(toolsForMessage('Crie um novo projeto chamado Financeiro')).toContain('create_project')
    expect(toolsForMessage('Crie um novo projeto chamado Financeiro')).not.toContain('update_items')
    expect(toolsForMessage("Create a project called Azy Git")).toContain('create_project')
    expect(toolsForMessage("Create a project called Azy Git")).not.toContain('update_items')
  })

  test('preserva mutação pendente quando a resposta do usuário é apenas um título', () => {
    const tools = toolsForMessage('teste', 'Usuário: crie uma task no Projeto E2E Verificado.\nAssistente: Qual título devo usar?')
    expect(tools).toContain('create_task')
  })

  test('cards genéricos delimitam escopo TASK/BUG fora de bulk move', () => {
    expect(itemTypeScopeForMessage('Atualize a versão de todos os cards para 1.00')).toEqual(['TASK', 'BUG'])
    expect(itemTypeScopeForMessage('Atualize somente as tasks do projeto')).toEqual(['TASK'])
  })

  test('mantém atualização em lote quando não há verbo de criação', () => {
    expect(toolsForMessage('Arquive os épicos concluídos e suas histórias')).not.toEqual(['batch', 'list_modules'])
    expect(toolsForMessage('Registre horas nas tasks e bugs do sprint atual')).not.toEqual(['batch', 'list_modules'])
  })

  test('oferece ferramentas de apontamento de trabalho e links em pedidos de mutação', () => {
    expect(toolsForMessage('Registre 30 minutos de trabalho no card T1 com a atividade "revisão"')).toContain('create_item_log')
    expect(toolsForMessage('Adicione um link https://example.com no card T1')).toContain('create_item_link')
  })

  test('roteia leitura e mutações de comentários por intenção com dependências', () => {
    const read = toolsForMessage('Quais são os comentários deste card?')
    expect(read).toContain('list_item_comments')
    expect(read).toContain('list_comment_replies')
    expect(read).not.toContain('create_item_comment')

    const create = toolsForMessage('Comente neste card: revisado com @Ana')
    expect(create).toContain('create_item_comment')
    expect(create).toContain('list_members')
    expect(create).toContain('list_item_comments')

    const reply = toolsForMessage('Responda ao comentário c1 do card T1')
    expect(reply).toContain('create_item_comment')
    expect(reply).toContain('list_comment_replies')

    const like = toolsForMessage('Curta o comentário c1 do card T1')
    expect(like).toContain('like_item_comment')
    expect(like).toContain('unlike_item_comment')
    expect(like).toContain('list_item_comments')

    const remove = toolsForMessage('Exclua o comentário c1 do card T1')
    expect(remove).toContain('delete_item_comment')
    expect(remove).toContain('list_item_comments')
  })

  test('prioriza movimentação atual sobre criação mencionada no histórico', () => {
    const tools = toolsForMessage("mova a tarefa 'Criar formulário' para 'Fazendo'", 'Cadastre a estrutura abaixo com EPIC, STORY e TASK em lote')
    expect(tools).toEqual(['list_tasks', 'list_columns', 'move_task'])
    expect(tools.includes('batch')).toBe(false)
  })

  test('classifica movimentação de vários itens como atualização filtrada atômica', () => {
    expect(toolsForMessage("Mova todas as tasks que estão na história 'Dashboard Demo' na lista 'A Fazer' para a lista 'Em Review'."))
      .toEqual(['update_items'])
    expect(itemTypeScopeForMessage("Mova todas as tasks que estão na história 'Dashboard Demo'"))
      .toEqual(['TASK', 'BUG'])
    expect(itemTypeScopeForMessage("Mova todos os cards que estão na história 'Dashboard Demo'"))
      .toEqual(['TASK', 'BUG'])
    expect(itemTypeScopeForMessage("Mova somente as tasks, sem bugs, que estão na história 'Dashboard Demo'"))
      .toEqual(['TASK'])
    expect(itemTypeScopeForMessage("Mova todos os bugs que estão na história 'Dashboard Demo'"))
      .toEqual(['BUG'])
  })

  test('regressão: comando original move todos os cards da lista na história', () => {
    const command = "Mova todas as tasks que estão na história 'Dashboard Demo' na lista 'A Fazer' para a lista 'Em Review'."

    expect(toolsForMessage(command)).toEqual(['update_items'])
    expect(itemTypeScopeForMessage(command)).toEqual(['TASK', 'BUG'])
  })

  test('classifica definição de datas em todas as tasks como mutação atômica', () => {
    expect(toolsForMessage('Defina a data de início de cada task pela criação e a data fim como hoje')).toEqual(['update_items'])
    expect(toolsForMessage('Altere as datas de fim de todas as tasks deste board para amanhã')).toEqual(['update_items'])
    expect(toolsForMessage('Altere os responsáveis de todos os bugs da versão 2.0')).toEqual(['update_items'])
    expect(itemTypeScopeForMessage('Altere todas as tasks e bugs')).toEqual(['TASK', 'BUG'])
    expect(itemTypeScopeForMessage('Altere todos os itens')).toBeUndefined()
  })

  test('formata contexto autoritativo de usuário, projeto e item', () => {
    const prompt = formatAssistantPromptContext({
      currentDate: '2026-09-03',
      authenticatedUser: { id: 'u1', name: 'Usuário', email: 'user@test.local', globalGroup: 'TEAM_MEMBER', language: 'pt-BR' },
      selectedProject: { id: 'p1', name: 'Projeto' },
      selectedItem: { id: 't1', title: 'Task', type: 'TASK', ancestry: [{ id: 'e1', title: 'Épico', type: 'EPIC' }] },
      screenSnapshot: null,
    })
    expect(prompt).toContain('"globalGroup":"TEAM_MEMBER"')
    expect(prompt).toContain('"selectedProject":{"id":"p1","name":"Projeto"}')
    expect(prompt).toContain('"ancestry":[{"id":"e1","title":"Épico","type":"EPIC"}]')
  })

  test('formata contexto autoritativo com fotografia compacta da tela (Card T16)', () => {
    const prompt = formatAssistantPromptContext({
      currentDate: '2026-10-03',
      authenticatedUser: { id: 'u1', name: 'Usuário', email: 'user@test.local', globalGroup: 'TEAM_MEMBER', language: 'pt-BR' },
      selectedProject: { id: 'p1', name: 'Projeto' },
      selectedItem: null,
      screenSnapshot: {
        contextId: 'ctx-1',
        capturedAt: '2026-10-03T14:30:00.000Z',
        route: '/projects/p1/board',
        screen: 'project-board-kanban',
        scope: { mode: 'FILTERED' },
        filters: { sprintId: { operator: 'IS_EMPTY' } },
        results: { displayedItemIds: ['t1', 't2'], displayedCount: 2, totalMatchingCount: 2, isComplete: true },
      },
    })
    expect(prompt).toContain('"contextId":"ctx-1"')
    expect(prompt).toContain('"scope":{"mode":"FILTERED"}')
    expect(prompt).toContain('"displayedCount":2')
    // Compacto: no máximo 20 IDs de referência; sem revisões no prompt.
    expect(prompt).not.toContain('"revisions"')
  })

  test('digest do recorte (Card B7): contagens por coluna no contexto sem títulos', async () => {
    const snapshot = {
      contextId: 'ctx-b7',
      capturedAt: '2026-10-04T15:00:00.000Z',
      route: '/projects/p1/board',
      screen: 'project-board-kanban' as const,
      projectId: 'p1',
      projectName: 'Projeto',
      view: { mode: 'kanban' as const, activeModuleId: null, collapsedGroupIds: [] },
      filters: { sprintId: 's1' },
      scope: { mode: 'FILTERED' as const },
      results: { displayedItemIds: ['t1', 't2', 't3'], displayedCount: 3, totalMatchingCount: 3, isComplete: true, revisions: {} },
      focus: { modalStack: 0, activeItemId: null, activeTab: null, hasUnsavedChanges: false },
    }
    const items = [
      { id: 't1', type: 'TASK' as const, columnId: 'col-a' },
      { id: 't2', type: 'BUG' as const, columnId: 'col-a' },
      { id: 't3', type: 'TASK' as const, columnId: 'col-inexistente' },
    ]
    const columns = [{ id: 'col-a', name: 'Backlog' }]
    const overview = screenOverviewFromSnapshot(snapshot as never, items, columns)!
    expect(overview).toMatchObject({ contextId: 'ctx-b7', target: 'SCREEN', scopeMode: 'FILTERED', displayedCount: 3, totalMatchingCount: 3, filters: { sprintId: 's1' } })
    expect(overview.columns.find(column => column.id === 'col-a')).toMatchObject({ name: 'Backlog', total: 2, TASK: 1, BUG: 1 })
    expect(overview.columns.find(column => column.name === 'sem coluna')).toMatchObject({ total: 1, TASK: 1, BUG: 0 })
    const prompt = formatAssistantPromptContext({
      currentDate: '2026-10-04',
      authenticatedUser: { id: 'u1', name: 'Usuário', email: 'user@test.local', globalGroup: 'TEAM_MEMBER', language: 'pt-BR' },
      selectedProject: null,
      selectedItem: null,
      screenSnapshot: { contextId: snapshot.contextId, capturedAt: snapshot.capturedAt, route: snapshot.route, screen: snapshot.screen, scope: snapshot.scope, filters: snapshot.filters, results: { displayedItemIds: snapshot.results.displayedItemIds, displayedCount: 3, totalMatchingCount: 3, isComplete: true }, screenOverview: overview },
    })
    expect(prompt).toContain('"screenOverview":{')
    // Digest carrega apenas dados: contagens e resumo de filtro, sem títulos.
    expect(prompt).not.toContain('Card ')
    // Sem snapshot com results, digest não é injetado.
    expect(screenOverviewFromSnapshot({ ...snapshot, scope: { mode: 'ALL' } } as never, items, columns)).toBeUndefined()
  })

  test('rejeita itemId inválido antes de persistir mensagem ou run', async () => {
    const messagesBefore = (await db.select().from(assistantMessages)).length
    const runsBefore = (await db.select().from(assistantRuns)).length
    const malformed = await requestJson(`/assistant/conversations/${conversationId}/messages`, rootId, tenantId, 'POST', { content: 'Revise', itemId: { id: 'inventado' } })
    expect(malformed.status).toBe(400)
    expect(await malformed.json()).toMatchObject({ error: { code: 'INVALID_REQUEST' } })
    const missing = await requestJson(`/assistant/conversations/${conversationId}/messages`, rootId, tenantId, 'POST', { content: 'Revise', itemId: generateId() })
    expect(missing.status).toBe(404)
    expect(await missing.json()).toMatchObject({ error: { code: 'ITEM_NOT_FOUND' } })
    expect(await db.select().from(assistantMessages)).toHaveLength(messagesBefore)
    expect(await db.select().from(assistantRuns)).toHaveLength(runsBefore)
  })

  test('recusa reutilizar conversa fora do projeto selecionado', async () => {
    const response = await requestJson(`/assistant/conversations/${conversationId}/messages`, rootId, tenantId, 'POST', { content: 'Liste as tasks', projectId: generateId() })
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ error: { code: 'CONVERSATION_PROJECT_MISMATCH', retryable: false } })
  })

  test('entrega eventos SSE somente após o cursor informado', async () => {
    const now = new Date().toISOString()
    runId = generateId()
    await db.insert(assistantRuns).values({ id: runId, tenantId, conversationId, userId: rootId, status: 'COMPLETED', model: 'gpt-4o-mini', currentCursor: 2, createdAt: now, finishedAt: now })
    await db.insert(assistantEvents).values([
      { id: generateId(), tenantId, runId, sequence: 1, eventType: 'RUN_CREATED', payloadJson: JSON.stringify({ secret: 'must-not-be-here' }), createdAt: now },
      { id: generateId(), tenantId, runId, sequence: 2, eventType: 'RUN_COMPLETED', payloadJson: JSON.stringify({ ok: true }), createdAt: now },
    ])
    const response = await request(`/assistant/runs/${runId}/events?cursor=1`, rootId, tenantId)
    expect(response.status).toBe(200)
    const text = await response.text()
    expect(text).toContain('id: 2')
    expect(text).toContain(`"runId":"${runId}"`)
    expect(text).not.toContain('id: 1')
    expect(text).not.toContain('must-not-be-here')
  })

  test('não permite cancelar run de outro usuário ou tenant', async () => {
    expect((await request(`/assistant/runs/${runId}/cancel`, adminId, tenantId, 'POST')).status).toBe(404)
    expect((await request(`/assistant/runs/${runId}/cancel`, otherRootId, otherTenantId, 'POST')).status).toBe(404)
  })

  test('responde pergunta e aprovação somente no estado e ownership corretos', async () => {
    const now = new Date().toISOString()
    const questionRun = generateId()
    await db.insert(assistantRuns).values({ id: questionRun, tenantId, conversationId, userId: rootId, status: 'WAITING_USER', model: 'gpt-4o-mini', createdAt: now })
    const answer = await requestJson(`/assistant/runs/${questionRun}/question`, rootId, tenantId, 'POST', { answer: 'Projeto principal' })
    expect(answer.status).toBe(200)
    expect(await answer.json()).toMatchObject({ runId: questionRun, status: 'QUEUED' })

    const approvalRun = generateId(), toolCallId = generateId(), operation = 'f'.repeat(64)
    await db.insert(assistantRuns).values({ id: approvalRun, tenantId, conversationId, userId: rootId, status: 'WAITING_APPROVAL', model: 'gpt-4o-mini', createdAt: now })
    await db.insert(assistantToolCalls).values({ id: toolCallId, tenantId, runId: approvalRun, toolName: 'create_task', riskLevel: 'MEDIUM', status: 'WAITING_APPROVAL', argumentsJson: JSON.stringify({ projectId: 'p1', title: 'X' }), operationHash: operation, createdAt: now })
    await db.insert(assistantApprovals).values({ id: generateId(), tenantId, runId: approvalRun, toolCallId, status: 'PENDING', previewJson: '{}', operationHash: operation, expiresAt: new Date(Date.now() + 60_000).toISOString(), createdAt: now })
    expect((await requestJson(`/assistant/runs/${approvalRun}/approval`, adminId, tenantId, 'POST', { approved: true, operationHash: operation })).status).toBe(404)
    const rejected = await requestJson(`/assistant/runs/${approvalRun}/approval`, rootId, tenantId, 'POST', { approved: false, operationHash: operation })
    expect(rejected.status).toBe(200)
    expect(await rejected.json()).toMatchObject({ runId: approvalRun, status: 'COMPLETED' })
  })
})

describe('toolApi do Azy Agent', () => {
  test('despacha no próprio app sem auto-chamada HTTP externa', async () => {
    const contextFor = (cookie: string | undefined) => ({ req: { header: (name: string) => (name.toLowerCase() === 'cookie' ? cookie : undefined) }, env: undefined }) as unknown as Parameters<typeof toolApi>[0]
    const session = await signJwt({ sub: rootId, tenantId, email: `${rootId}@test.local`, role: 'user' })
    const projects = await toolApi(contextFor(`session=${session}`))('/projects')
    expect(Array.isArray(projects)).toBe(true)
    await expect(toolApi(contextFor(undefined))('/projects')).rejects.toThrow('HTTP 401')
  })
})
