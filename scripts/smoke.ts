const webUrl = (Bun.env.SMOKE_URL ?? 'http://localhost:5173').replace(/\/+$/, '')
const apiUrl = (Bun.env.SMOKE_API_URL ?? 'http://localhost:3001').replace(/\/+$/, '')
const adminEmail = Bun.env.SMOKE_ADMIN_EMAIL
const adminPassword = Bun.env.SMOKE_ADMIN_PASSWORD
const secondaryEmail = Bun.env.SMOKE_SECONDARY_ADMIN_EMAIL
const secondaryPassword = Bun.env.SMOKE_SECONDARY_ADMIN_PASSWORD
const viewerEmail = Bun.env.SMOKE_VIEWER_EMAIL ?? `viewer-${crypto.randomUUID()}@smoke.invalid`
const viewerPassword = Bun.env.SMOKE_VIEWER_PASSWORD ?? 'ViewerSmoke123!'
const timeoutMs = 10_000
const agentTimeoutMs = Number(Bun.env.SMOKE_AGENT_TIMEOUT_MS ?? 45_000)

if (!adminEmail || !adminPassword || !secondaryEmail || !secondaryPassword) {
  throw new Error('SMOKE_ADMIN_EMAIL/PASSWORD e SMOKE_SECONDARY_ADMIN_EMAIL/PASSWORD são obrigatórios.')
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Smoke falhou: ${message}`)
}

async function call(base: string, path: string, options: { method?: string; cookie?: string; body?: unknown } = {}) {
  const headers = new Headers()
  if (options.body !== undefined) headers.set('Content-Type', 'application/json')
  if (options.cookie) headers.set('Cookie', options.cookie)
  return fetch(`${base}${path}`, {
    method: options.method ?? 'GET',
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    signal: AbortSignal.timeout(timeoutMs),
  })
}

async function expectStatus(base: string, path: string, expected: number, options: { method?: string; cookie?: string; body?: unknown } = {}) {
  const response = await call(base, path, options)
  if (response.status !== expected) {
    const detail = (await response.text()).slice(0, 1_000)
    throw new Error(`${path}: esperado HTTP ${expected}, recebido HTTP ${response.status}; resposta=${detail}`)
  }
  return response
}

async function login(email: string, password: string): Promise<string> {
  const response = await expectStatus(webUrl, '/api/auth/login', 200, { method: 'POST', body: { email, password } })
  const cookie = response.headers.get('set-cookie')?.match(/(?:^|,\s*)session=([^;]+)/)?.[1]
  assert(cookie, 'login não retornou cookie de sessão')
  return `session=${cookie}`
}

async function json<T>(response: Response): Promise<T> {
  return await response.json() as T
}

function equal(actual: unknown, expected: unknown, message: string) {
  assert(actual === expected, `${message}; esperado=${String(expected)}, recebido=${String(actual)}`)
}

async function createProject(cookie: string, name: string): Promise<string> {
  const response = await expectStatus(webUrl, '/api/projects', 201, {
    method: 'POST', cookie, body: { name, boardMode: 'SIMPLE' },
  })
  return (await json<{ id: string }>(response)).id
}

// change notifications-module: valida ausência limpa e habilitação do módulo.
async function smokeNotifications(cookie: string, projectId: string) {
  const features = async () => json<{ notifications: { enabled: boolean } }>(await expectStatus(webUrl, '/api/tenant/features', 200, { cookie }))
  const help = async () => json<{ modules: Array<{ id: string }> }>(await expectStatus(webUrl, '/api/help/index', 200, { cookie }))

  if ((await features()).notifications.enabled) {
    await expectStatus(webUrl, '/api/tenant/features/notifications', 200, { method: 'PATCH', cookie, body: { enabled: false } })
  }
  await expectStatus(webUrl, '/api/notifications/unread-count', 404, { cookie })
  await expectStatus(webUrl, '/api/tenant/notifications/status', 404, { cookie })
  assert(!(await help()).modules.some(module => module.id === '11'), 'ajuda expôs notificações com o flag desligado')
  const blockedInvite = await call(webUrl, '/api/users', {
    method: 'POST', cookie,
    body: { name: 'Convite bloqueado', email: `blocked-${crypto.randomUUID()}@smoke.invalid`, sendInvite: true },
  })
  equal(blockedInvite.status, 400, 'convite foi aceito com o flag desligado')
  console.log('OK notificações ausentes com o flag desligado')

  await expectStatus(webUrl, '/api/tenant/features/notifications', 200, { method: 'PATCH', cookie, body: { enabled: true } })
  assert((await features()).notifications.enabled, 'flag não ficou ativo após o toggle')
  await expectStatus(webUrl, '/api/notifications/unread-count', 200, { cookie })
  await expectStatus(webUrl, '/api/notifications/preferences', 200, { cookie })
  assert((await help()).modules.some(module => module.id === '11'), 'ajuda não expôs o módulo de notificações')

  const seeded = Bun.spawnSync({
    cmd: ['bun', 'run', '--cwd', 'apps/api', 'src/scripts/seed-notification-incident.ts'],
    env: { ...Bun.env },
    stdout: 'pipe',
    stderr: 'pipe',
  })
  assert(seeded.exitCode === 0, `seed de incidente falhou: ${seeded.stderr.toString().slice(0, 500)}`)
  const incidents = await json<{ data: Array<{ status: string; causeCode: string | null }> }>(
    await expectStatus(webUrl, '/api/tenant/notifications/incidents', 200, { cookie }),
  )
  assert(incidents.data.some(item => item.status === 'OPEN'), 'incidente não foi aberto no smoke')
  const unread = await json<{ data: Array<{ eventKey: string }> }>(
    await expectStatus(webUrl, '/api/notifications?unread=true&limit=20', 200, { cookie }),
  )
  assert(unread.data.some(item => item.eventKey === 'system.incident'), 'alerta de incidente não chegou ao sino')

  const keyResponse = await expectStatus(webUrl, `/api/projects/${projectId}/api-keys`, 201, {
    method: 'POST', cookie, body: { name: `smoke-mcp-${crypto.randomUUID()}` },
  })
  const apiKey = (await json<{ key: string }>(keyResponse)).key
  assert((await mcpToolNames(apiKey)).includes('list_my_notifications'), 'MCP não expôs as tools de notificação')
  console.log('OK incidente no sino e tools de notificação no MCP')

  const projectFilters = await json<{ data: Array<{ projectId: string; enabled: boolean }> }>(
    await expectStatus(webUrl, '/api/notifications/project-filters', 200, { cookie }),
  )
  assert(projectFilters.data.some(project => project.projectId === projectId && project.enabled), 'projeto principal não apareceu habilitado no filtro')
  await expectStatus(webUrl, `/api/notifications/project-filters/${projectId}`, 200, { method: 'PUT', cookie, body: { enabled: false } })
  const disabledFilter = await json<{ data: Array<{ projectId: string; enabled: boolean }> }>(
    await expectStatus(webUrl, '/api/notifications/project-filters', 200, { cookie }),
  )
  assert(disabledFilter.data.some(project => project.projectId === projectId && !project.enabled), 'filtro não desligou o projeto')
  await expectStatus(webUrl, `/api/notifications/project-filters/${projectId}`, 200, { method: 'PUT', cookie, body: { enabled: true } })
  console.log('OK filtro de projetos liga/desliga pelo smoke')

  const archivedProject = await createProject(cookie, `Smoke arquivado ${crypto.randomUUID()}`)
  await expectStatus(webUrl, `/api/projects/${archivedProject}/archive`, 200, { method: 'POST', cookie })
  const archivedCheck = Bun.spawnSync({
    cmd: ['bun', 'run', '--cwd', 'apps/api', 'src/scripts/seed-notification-archived-project.ts'],
    env: { ...Bun.env, SMOKE_PROJECT_ID: archivedProject },
    stdout: 'pipe',
    stderr: 'pipe',
  })
  assert(archivedCheck.exitCode === 0, `projeto arquivado gerou notificação: ${archivedCheck.stderr.toString().slice(0, 500)}`)
  console.log('OK projeto arquivado não gera notificação')

  const inviteEmail = `invite-${crypto.randomUUID()}@smoke.invalid`
  const invited = await expectStatus(webUrl, '/api/users', 201, {
    method: 'POST', cookie, body: { name: 'Convidado Smoke', email: inviteEmail, sendInvite: true },
  })
  const invitation = await json<{ id: string; invitation: { status: string } | null }>(invited)
  assert(['PENDING', 'SENT', 'FAILED'].includes(invitation.invitation?.status ?? ''), `convite não ficou pendente (status=${invitation.invitation?.status})`)
  const listed = await json<{ data: Array<{ id: string; invitation?: { status: string } | null }> }>(
    await expectStatus(webUrl, `/api/users?q=${encodeURIComponent(inviteEmail)}`, 200, { cookie }),
  )
  assert(listed.data.some(user => user.id === invitation.id && ['PENDING', 'SENT', 'FAILED'].includes(user.invitation?.status ?? '')), 'listagem não mostrou o convite pendente')
  await expectStatus(webUrl, `/api/users/${invitation.id}/invitation/resend`, 200, { method: 'POST', cookie, body: {} })
  await expectStatus(webUrl, `/api/users/${invitation.id}/invitation`, 200, { method: 'DELETE', cookie })
  console.log('OK notificações ativas: sino, ajuda e convite')

  await expectStatus(webUrl, '/api/tenant/features/notifications', 200, { method: 'PATCH', cookie, body: { enabled: false } })
  await expectStatus(webUrl, '/api/notifications/unread-count', 404, { cookie })
  assert(!(await mcpToolNames(apiKey)).includes('list_my_notifications'), 'MCP manteve tools de notificação com o flag desligado')
  console.log('OK notificações desabilitadas novamente sem resíduo de rota nem tool MCP')
}

async function mcpToolNames(apiKey: string): Promise<string[]> {
  const response = await fetch(`${webUrl}/mcp`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    signal: AbortSignal.timeout(timeoutMs),
  })
  assert(response.ok, `MCP tools/list falhou com HTTP ${response.status}`)
  const text = await response.text()
  const dataLine = text.split('\n').find(line => line.startsWith('data: '))
  const payload = JSON.parse(dataLine ? dataLine.slice(6) : text) as { result?: { tools?: Array<{ name: string }> } }
  return (payload.result?.tools ?? []).map(tool => tool.name)
}

async function smokeAgent(cookie: string, projectId: string) {
  const created = await expectStatus(webUrl, '/api/assistant/conversations', 201, {
    method: 'POST', cookie, body: { projectId, title: 'Smoke determinístico' },
  })
  const conversationId = (await json<{ id: string }>(created)).id
  const queued = await expectStatus(webUrl, `/api/assistant/conversations/${conversationId}/messages`, 202, {
    method: 'POST', cookie, body: { content: 'Responda com a mensagem de teste.' },
  })
  const runId = (await json<{ runId: string }>(queued)).runId
  const deadline = Date.now() + agentTimeoutMs
  let runStatus = ''
  while (Date.now() < deadline) {
    const runResponse = await expectStatus(webUrl, `/api/assistant/runs/${runId}`, 200, { cookie })
    const run = await json<{ status: string; errorCode?: string | null }>(runResponse)
    runStatus = run.status
    if (runStatus === 'COMPLETED') break
    if (['FAILED', 'CANCELLED', 'REJECTED'].includes(runStatus)) {
      throw new Error(`Smoke do agente terminou em ${runStatus} (${run.errorCode ?? 'sem código'})`)
    }
    await Bun.sleep(250)
  }
  equal(runStatus, 'COMPLETED', `run do agente não concluiu em ${agentTimeoutMs} ms`)

  const conversationResponse = await expectStatus(webUrl, `/api/assistant/conversations/${conversationId}`, 200, { cookie })
  const conversation = await json<{ messages: Array<{ role: string; content: string }> }>(conversationResponse)
  assert(conversation.messages.some(message => message.role === 'ASSISTANT' && message.content === 'Resposta determinística do agente de teste.'), 'resposta determinística do agente não foi persistida')
}

await expectStatus(webUrl, '/', 200)
await expectStatus(apiUrl, '/health/live', 200)
await expectStatus(apiUrl, '/health/ready', 200)
await expectStatus(webUrl, '/api/auth/me', 401)
console.log(`OK raiz, readiness e 401 sem sessão (${webUrl})`)

const adminCookie = await login(adminEmail, adminPassword)
await expectStatus(webUrl, '/api/auth/me', 200, { cookie: adminCookie })
console.log('OK login/cookie e /api/auth/me autenticado')

// change official-skill-download: a skill oficial é baixável como .zip autenticado.
await expectStatus(webUrl, '/api/skills/azyboard/download', 401)
const skillResponse = await expectStatus(webUrl, '/api/skills/azyboard/download', 200, { cookie: adminCookie })
assert(skillResponse.headers.get('content-type')?.includes('application/zip'), 'download da skill não retornou application/zip')
assert(/attachment; filename="azyboard-skill-.+\.zip"/.test(skillResponse.headers.get('content-disposition') ?? ''), 'download da skill sem Content-Disposition esperado')
const skillBytes = new Uint8Array(await skillResponse.arrayBuffer())
assert(skillBytes[0] === 0x50 && skillBytes[1] === 0x4b && skillBytes[2] === 0x03 && skillBytes[3] === 0x04, 'download da skill não é um arquivo ZIP')
console.log('OK download da skill oficial (.zip) autenticado e 401 sem sessão')

// change account-password-change: troca de senha pelo próprio usuário (login local).
const passwordEmail = `pw-${crypto.randomUUID()}@smoke.invalid`
const passwordCurrent = 'SmokeAtual123!'
const passwordNew = 'SmokeNova456!'
await expectStatus(webUrl, '/api/users', 201, {
  method: 'POST', cookie: adminCookie, body: { email: passwordEmail, name: 'Senha Smoke', password: passwordCurrent, globalGroup: 'TEAM_MEMBER' },
})
const passwordCookie = await login(passwordEmail, passwordCurrent)
await expectStatus(webUrl, '/api/users/me/password', 401, {
  method: 'PATCH', cookie: passwordCookie, body: { currentPassword: 'Errada999!', newPassword: passwordNew, confirmPassword: passwordNew },
})
await expectStatus(webUrl, '/api/users/me/password', 200, {
  method: 'PATCH', cookie: passwordCookie, body: { currentPassword: passwordCurrent, newPassword: passwordNew, confirmPassword: passwordNew },
})
await login(passwordEmail, passwordNew)
console.log('OK troca de senha do próprio usuário no login local')

const projectId = await createProject(adminCookie, `Smoke principal ${crypto.randomUUID()}`)
const viewerCreated = await expectStatus(webUrl, '/api/users', 201, {
  method: 'POST', cookie: adminCookie,
  body: { email: viewerEmail, name: 'Viewer Smoke', password: viewerPassword, globalGroup: 'TEAM_MEMBER' },
})
assert((await json<{ email: string }>(viewerCreated)).email === viewerEmail, 'usuário viewer não foi criado')
await expectStatus(webUrl, `/api/projects/${projectId}/members`, 201, {
  method: 'POST', cookie: adminCookie, body: { email: viewerEmail, role: 'VIEWER' },
})
const viewerCookie = await login(viewerEmail, viewerPassword)
await expectStatus(webUrl, `/api/projects/${projectId}`, 200, { cookie: viewerCookie })

const columnsResponse = await expectStatus(webUrl, `/api/projects/${projectId}/columns`, 200, { cookie: adminCookie })
const columns = await json<Array<{ id: string; baseStatus: string }>>(columnsResponse)
const doingColumn = columns.find(column => column.baseStatus === 'IN_PROGRESS')
assert(doingColumn, 'projeto não possui coluna IN_PROGRESS')

const createdItem = await expectStatus(webUrl, `/api/projects/${projectId}/items`, 201, {
  method: 'POST', cookie: adminCookie, body: { title: 'Smoke item original', type: 'TASK' },
})
const item = await json<{ id: string; title: string; updatedAt: string; columnId: string | null }>(createdItem)
const readItem = await expectStatus(webUrl, `/api/projects/${projectId}/items/${item.id}`, 200, { cookie: adminCookie })
const beforeUpdate = await json<{ updatedAt: string }>(readItem)
await expectStatus(webUrl, `/api/projects/${projectId}/items/${item.id}`, 200, {
  method: 'PATCH', cookie: adminCookie, body: { title: 'Smoke item editado', expectedUpdatedAt: beforeUpdate.updatedAt },
})
await expectStatus(webUrl, `/api/projects/${projectId}/items/${item.id}/move`, 200, {
  method: 'PATCH', cookie: adminCookie, body: { columnId: doingColumn.id },
})
const persistedResponse = await expectStatus(webUrl, `/api/projects/${projectId}/items/${item.id}`, 200, { cookie: adminCookie })
const persisted = await json<{ title: string; columnId: string | null }>(persistedResponse)
equal(persisted.title, 'Smoke item editado', 'edição não persistiu')
equal(persisted.columnId, doingColumn.id, 'movimento não persistiu')
const viewerMutation = await call(webUrl, `/api/projects/${projectId}/items/${item.id}`, {
  method: 'PATCH', cookie: viewerCookie, body: { title: 'mutação proibida' },
})
equal(viewerMutation.status, 403, 'VIEWER conseguiu editar item')
console.log('OK criação/edição/movimento/readback e VIEWER sem permissão de mutação')

const secondaryCookie = await login(secondaryEmail, secondaryPassword)
const otherProjectId = await createProject(secondaryCookie, `Smoke tenant isolado ${crypto.randomUUID()}`)
const crossTenant = await call(webUrl, `/api/projects/${otherProjectId}`, { cookie: adminCookie })
equal(crossTenant.status, 404, 'primeiro tenant leu projeto de outro tenant')
const reverseCrossTenant = await call(webUrl, `/api/projects/${projectId}`, { cookie: secondaryCookie })
equal(reverseCrossTenant.status, 404, 'segundo tenant leu projeto de outro tenant')
console.log('OK isolamento entre tenants nos dois sentidos')

// change archive-projects: arquivamento reversível de projetos pela listagem.
const archivedProjectId = await createProject(adminCookie, `Smoke arquivável ${crypto.randomUUID()}`)
await expectStatus(webUrl, `/api/projects/${archivedProjectId}/members`, 201, {
  method: 'POST', cookie: adminCookie, body: { email: viewerEmail, role: 'VIEWER' },
})
const viewerArchive = await call(webUrl, `/api/projects/${archivedProjectId}/archive`, { method: 'POST', cookie: viewerCookie })
equal(viewerArchive.status, 403, 'VIEWER conseguiu arquivar projeto')

await expectStatus(webUrl, `/api/projects/${archivedProjectId}/archive`, 200, { method: 'POST', cookie: adminCookie })
const activeProjects = await json<Array<{ id: string }>>(await expectStatus(webUrl, '/api/projects', 200, { cookie: adminCookie }))
assert(!activeProjects.some(project => project.id === archivedProjectId), 'projeto arquivado continuou na listagem padrão')
const archivedProjects = await json<Array<{ id: string; isArchived: boolean }>>(await expectStatus(webUrl, '/api/projects?includeArchived=true', 200, { cookie: adminCookie }))
assert(archivedProjects.some(project => project.id === archivedProjectId && project.isArchived), 'projeto arquivado não apareceu em includeArchived=true')

await expectStatus(webUrl, `/api/projects/${archivedProjectId}/unarchive`, 200, { method: 'POST', cookie: adminCookie })
const restoredProjects = await json<Array<{ id: string }>>(await expectStatus(webUrl, '/api/projects', 200, { cookie: adminCookie }))
assert(restoredProjects.some(project => project.id === archivedProjectId), 'projeto restaurado não voltou à listagem padrão')
console.log('OK arquivamento/restauração de projeto, filtro includeArchived e VIEWER sem permissão')

await smokeAgent(adminCookie, projectId)
console.log('OK jornada do Azy Agent com provider determinístico e worker do perfil')

if (Bun.env.SMOKE_NOTIFICATIONS === '1') await smokeNotifications(adminCookie, projectId)
console.log(`Smoke de negócio concluído: perfil=${Bun.env.AZYBOARD_INSTALL_PROFILE ?? 'desconhecido'} web=${webUrl} api=${apiUrl}`)
