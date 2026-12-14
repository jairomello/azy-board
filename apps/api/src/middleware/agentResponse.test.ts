import { describe, expect, test } from 'bun:test'
import { Hono } from 'hono'
import { agentResponseMiddleware } from './agentResponse'
import { parseApiResponse } from '@azy-board/mcp-protocol'

function appWithCommentPage(phase: string) {
  const app = new Hono()
  app.use('*', agentResponseMiddleware)
  app.get('/api/projects/p/items/i/comments', c => c.json({
    data: [{ id: 'c1', body: 'Oi' }],
    total: 1,
    page: 1,
    limit: 3,
    summary: { commentsCount: 1, repliesCount: 0, likesCount: 2 },
  }))
  app.get('/api/projects/p/items/i/comments/c1/replies', c => c.json({
    data: [{ id: 'c2', body: 'Resposta' }],
    total: 1,
    page: 1,
    limit: 20,
  }))
  app.get(`/api/projects/p/items/i/${phase}`, c => c.json({ data: [{ id: 'x' }], meta: { total: 1 } }))
  return app
}

const AGENT_HEADERS = { Accept: 'application/vnd.azyboard.agent+json' }

describe('agentResponseMiddleware — comentários', () => {
  test('preserva o objeto paginado completo para list_item_comments/list_comment_replies', async () => {
    const app = appWithCommentPage('tasks')
    for (const path of ['/api/projects/p/items/i/comments', '/api/projects/p/items/i/comments/c1/replies']) {
      const response = await app.fetch(new Request(`http://test.local${path}`, { headers: AGENT_HEADERS }))
      expect(response.status).toBe(200)
      const parsed = await parseApiResponse(response) as Record<string, unknown>
      expect(parsed).toMatchObject({ data: [{ id: expect.any(String) }], total: 1, page: 1 })
      if (path.endsWith('/comments')) expect(parsed.summary).toEqual({ commentsCount: 1, repliesCount: 0, likesCount: 2 })
    }
  })

  test('mantém o comportamento de paginação anterior para as demais rotas', async () => {
    const app = appWithCommentPage('tasks')
    const response = await app.fetch(new Request('http://test.local/api/projects/p/items/i/tasks', { headers: AGENT_HEADERS }))
    const parsed = await parseApiResponse(response)
    expect(parsed).toEqual([{ id: 'x' }])
  })
})
