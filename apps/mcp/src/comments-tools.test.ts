import { describe, expect, test } from 'bun:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import {
  executeSharedTool,
  toolCreateItemComment,
  toolDeleteItemComment,
  toolLikeItemComment,
  toolListCommentReplies,
  toolListItemComments,
  toolUnlikeItemComment,
  toolUpdateItemComment,
  getSharedToolDefinitions,
  selectSharedTools,
  type ApiCall,
} from '@azy-board/tool-execution'
import { createMcpServer } from './index.js'

const MEMBERS = [
  { userId: 'u1', name: 'Ana Autora', email: 'ana@test.local' },
  { userId: 'u2', name: 'Bruno Outro', email: 'bruno@test.local' },
]
const PROJECT_ID = '11111111-1111-4111-8111-111111111111'
const context = { source: 'mcp' as const, userId: 'u1', tenantId: 't1', globalGroup: 'TEAM_MEMBER' as const }

interface Call { path: string; method: string; body?: unknown }

function makeApi(overrides: { members?: Array<Record<string, unknown>>; onComments?: (call: Call) => unknown } = {}) {
  const calls: Call[] = []
  const api: ApiCall = async (path, method = 'GET', body) => {
    const call = { path, method, ...(body !== undefined ? { body } : {}) }
    calls.push(call)
    if (path === '/projects/p/members' || path === `/projects/${PROJECT_ID}/members`) return overrides.members ?? MEMBERS
    if (path.includes('/comments')) {
      if (overrides.onComments) {
        const result = overrides.onComments(call)
        if (result !== undefined) return result
      }
      if (method === 'GET' && path.includes('/replies')) return { data: [{ id: 'c2', body: 'Resposta' }], total: 1, page: 1, limit: 20 }
      if (method === 'GET') return { data: [{ id: 'c1', body: 'Comentário', replyCount: 2 }], total: 1, page: 1, limit: 20, summary: { commentsCount: 3, repliesCount: 2, likesCount: 1 } }
      if (method === 'POST') return { id: 'c-new', body: (body as { body?: string } | undefined)?.body, parentId: (body as { parentId?: string } | undefined)?.parentId ?? null, likesCount: 0, likedByMe: false }
      if (method === 'PATCH') return { id: 'c1', body: (body as { body?: string } | undefined)?.body, editedAt: '2026-12-14T12:00:00.000Z' }
      if (method === 'DELETE' && path.endsWith('/like')) return { commentId: 'c1', likesCount: 0, likedByMe: false }
      if (method === 'PUT' && path.endsWith('/like')) return { commentId: 'c1', likesCount: 1, likedByMe: true }
      if (method === 'DELETE') return undefined
    }
    throw new Error(`fake route: ${method} ${path}`)
  }
  return { api, calls }
}

describe('adaptador HTTP das tools de comentários', () => {
  test('monta paths, métodos e paginação dos endpoints de comentários', async () => {
    const { api, calls } = makeApi()
    await toolListItemComments(api, 'p', 'i', 2, 10)
    await toolListCommentReplies(api, 'p', 'i', 'c1')
    await toolCreateItemComment(api, 'p', 'i', 'Oi')
    await toolCreateItemComment(api, 'p', 'i', 'Resposta', 'c1')
    await toolUpdateItemComment(api, 'p', 'i', 'c1', 'Editado')
    expect(await toolDeleteItemComment(api, 'p', 'i', 'c1')).toEqual({ ok: true, commentId: 'c1', itemId: 'i', projectId: 'p' })
    await toolLikeItemComment(api, 'p', 'i', 'c1')
    await toolUnlikeItemComment(api, 'p', 'i', 'c1')
    expect(calls).toEqual([
      { path: '/projects/p/items/i/comments?page=2&limit=10', method: 'GET' },
      { path: '/projects/p/items/i/comments/c1/replies', method: 'GET' },
      { path: '/projects/p/items/i/comments', method: 'POST', body: { body: 'Oi' } },
      { path: '/projects/p/items/i/comments', method: 'POST', body: { body: 'Resposta', parentId: 'c1' } },
      { path: '/projects/p/items/i/comments/c1', method: 'PATCH', body: { body: 'Editado' } },
      { path: '/projects/p/items/i/comments/c1', method: 'DELETE' },
      { path: '/projects/p/items/i/comments/c1/like', method: 'PUT' },
      { path: '/projects/p/items/i/comments/c1/like', method: 'DELETE' },
    ])
  })
})

describe('execução compartilhada das tools de comentários', () => {
  test('lista comentários e respostas repassando a paginação', async () => {
    const { api, calls } = makeApi()
    const page = await executeSharedTool('list_item_comments', { projectId: PROJECT_ID, itemId: 'i', page: 1, limit: 20 }, { api, context })
    expect(page).toMatchObject({ total: 1, summary: { commentsCount: 3, repliesCount: 2, likesCount: 1 } })
    const replies = await executeSharedTool('list_comment_replies', { projectId: PROJECT_ID, itemId: 'i', commentId: 'c1' }, { api, context })
    expect(replies).toMatchObject({ total: 1 })
    expect(calls.map(call => `${call.method} ${call.path}`)).toEqual([
      `GET /projects/${PROJECT_ID}/items/i/comments?page=1&limit=20`,
      `GET /projects/${PROJECT_ID}/items/i/comments/c1/replies`,
    ])
  })

  test('resolve menção por id/e-mail/nome e envia token canônico', async () => {
    const { api, calls } = makeApi()
    await executeSharedTool('create_item_comment', {
      projectId: PROJECT_ID, itemId: 'i', body: 'Oi @Bruno Outro', mentions: ['bruno@test.local'],
    }, { api, context })
    expect(calls.map(call => `${call.method} ${call.path}`)).toEqual([
      `GET /projects/${PROJECT_ID}/members`,
      `POST /projects/${PROJECT_ID}/items/i/comments`,
    ])
    expect(calls[1]?.body).toEqual({ body: 'Oi @[Bruno Outro](mention:u2)' })
  })

  test('rejeita menção inexistente, ambígua ou ausente do corpo antes de escrever', async () => {
    const missing = makeApi()
    await expect(executeSharedTool('create_item_comment', {
      projectId: PROJECT_ID, itemId: 'i', body: 'Oi @Ninguém', mentions: ['Ninguém'],
    }, { api: missing.api, context })).rejects.toThrow('MEMBER_NOT_FOUND')
    expect(missing.calls.some(call => call.method === 'POST')).toBe(false)

    const ambiguous = makeApi({ members: [
      { userId: 'u1', name: 'Ana', email: 'ana1@test.local' },
      { userId: 'u2', name: 'Ana', email: 'ana2@test.local' },
    ] })
    await expect(executeSharedTool('create_item_comment', {
      projectId: PROJECT_ID, itemId: 'i', body: 'Oi @Ana', mentions: ['Ana'],
    }, { api: ambiguous.api, context })).rejects.toThrow('MEMBER_AMBIGUOUS')
    expect(ambiguous.calls.some(call => call.method === 'POST')).toBe(false)

    const notInBody = makeApi()
    await expect(executeSharedTool('create_item_comment', {
      projectId: PROJECT_ID, itemId: 'i', body: 'Oi sem marcar', mentions: ['u2'],
    }, { api: notInBody.api, context })).rejects.toThrow('MENTION_NOT_IN_BODY')
    expect(notInBody.calls.some(call => call.method === 'POST')).toBe(false)
  })

  test('cria resposta com parentId e edita comentário com menção canônica', async () => {
    const { api, calls } = makeApi()
    await executeSharedTool('create_item_comment', {
      projectId: PROJECT_ID, itemId: 'i', body: 'Respondendo', parentId: 'c1',
    }, { api, context })
    expect(calls[0]?.body).toEqual({ body: 'Respondendo', parentId: 'c1' })
    calls.length = 0
    await executeSharedTool('update_item_comment', {
      projectId: PROJECT_ID, itemId: 'i', commentId: 'c1', body: 'Oi @Bruno Outro', mentions: ['u2'],
    }, { api, context })
    expect(calls.map(call => `${call.method} ${call.path}`)).toEqual([
      `GET /projects/${PROJECT_ID}/members`,
      `PATCH /projects/${PROJECT_ID}/items/i/comments/c1`,
    ])
    expect(calls[1]?.body).toEqual({ body: 'Oi @[Bruno Outro](mention:u2)' })
  })

  test('exclui, curte e descurte comentários; erro da API é propagado', async () => {
    const { api, calls } = makeApi()
    expect(await executeSharedTool('delete_item_comment', { projectId: PROJECT_ID, itemId: 'i', commentId: 'c1' }, { api, context }))
      .toEqual({ ok: true, commentId: 'c1', itemId: 'i', projectId: PROJECT_ID })
    expect(await executeSharedTool('like_item_comment', { projectId: PROJECT_ID, itemId: 'i', commentId: 'c1' }, { api, context }))
      .toEqual({ commentId: 'c1', likesCount: 1, likedByMe: true })
    expect(await executeSharedTool('unlike_item_comment', { projectId: PROJECT_ID, itemId: 'i', commentId: 'c1' }, { api, context }))
      .toEqual({ commentId: 'c1', likesCount: 0, likedByMe: false })
    expect(calls.map(call => `${call.method} ${call.path}`)).toEqual([
      `DELETE /projects/${PROJECT_ID}/items/i/comments/c1`,
      `PUT /projects/${PROJECT_ID}/items/i/comments/c1/like`,
      `DELETE /projects/${PROJECT_ID}/items/i/comments/c1/like`,
    ])

    const failed = makeApi({ onComments: () => { throw new Error('COMMENT_ITEM_ARCHIVED: card arquivado') } })
    await expect(executeSharedTool('like_item_comment', { projectId: PROJECT_ID, itemId: 'i', commentId: 'c1' }, { api: failed.api, context }))
      .rejects.toThrow('COMMENT_ITEM_ARCHIVED')
  })

  test('roteia leitura e mutações de comentário nos conjuntos de intenção e dependências', () => {
    const read = selectSharedTools('read').map(tool => tool.name)
    expect(read).toContain('list_item_comments')
    expect(read).toContain('list_comment_replies')
    expect(read).not.toContain('create_item_comment')
    const commentTool = getSharedToolDefinitions(['create_item_comment'])[0]!
    expect(commentTool.routing.dependencyTools).toContain('list_members')
    expect(commentTool.routing.dependencyTools).toContain('list_item_comments')
  })
})

describe('MCP expõe as tools de comentários', () => {
  async function connectedClient(apiCall: ApiCall, options?: { defaultProjectId?: string; projectLock?: string }) {
    const server = createMcpServer(apiCall, options)
    const client = new Client({ name: 'comments-test', version: '1.0.0' })
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])
    return client
  }

  test('lista as sete ferramentas com schemas válidos e rejeita argumento de identidade', async () => {
    const { api, calls } = makeApi()
    const client = await connectedClient(api)
    const { tools } = await client.listTools()
    const names = tools.map(tool => tool.name)
    for (const name of ['list_item_comments', 'list_comment_replies', 'create_item_comment', 'update_item_comment', 'delete_item_comment', 'like_item_comment', 'unlike_item_comment']) {
      expect(names).toContain(name)
    }
    const create = tools.find(tool => tool.name === 'create_item_comment')!
    expect(create.inputSchema.properties).toMatchObject({
      body: { type: 'string', maxLength: 2000 },
      mentions: { type: ['array', 'null'], maxItems: 20 },
    })
    expect(create.inputSchema.required).toEqual(['projectId', 'itemId', 'body'])

    const forbidden = await client.callTool({ name: 'list_item_comments', arguments: { projectId: 'p', itemId: 'i', tenantId: 't' } })
    expect(forbidden.isError).toBe(true)
    expect(forbidden.structuredContent).toMatchObject({ error: { code: 'MCP_IDENTITY_ARGUMENT_FORBIDDEN' } })
    expect(calls).toHaveLength(0)
  })

  test('injeta o projeto padrão no MCP e chama a API de comentários', async () => {
    const { api, calls } = makeApi()
    const client = await connectedClient(api, { defaultProjectId: PROJECT_ID })
    const result = await client.callTool({ name: 'list_item_comments', arguments: { itemId: 'i' } })
    expect(result.isError ?? false).toBe(false)
    expect(calls[0]?.path).toBe(`/projects/${PROJECT_ID}/items/i/comments`)
  })

  test('respeita o projectLock do MCP de projeto sem chamar a API', async () => {
    const { api, calls } = makeApi()
    const client = await connectedClient(api, { projectLock: PROJECT_ID })
    const { tools } = await client.listTools()
    expect(tools.some(tool => tool.name === 'create_item_comment')).toBe(true)
    const blocked = await client.callTool({ name: 'list_item_comments', arguments: { projectId: '22222222-2222-4222-8222-222222222222', itemId: 'i' } })
    expect(blocked.isError).toBe(true)
    expect(blocked.structuredContent).toMatchObject({ error: { code: 'MCP_PROJECT_LOCKED' } })
    expect(calls).toHaveLength(0)
  })
})
