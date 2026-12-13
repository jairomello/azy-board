import { screen } from '../test/setup'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { render, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import * as bunTest from 'bun:test'
import i18n from '../i18n'

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module

mockModule('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', name: 'User', email: 'u@test.local', globalGroup: 'TEAM_MEMBER', language: 'pt-BR', theme: 'light', lightShellTheme: 'petroleum' },
    features: { notifications: true },
  }),
}))
mockModule('../contexts/AssistantContext', () => ({ useAssistant: () => ({ setPageContext: () => {} }) }))
mockModule('../hooks/useAssistantCacheInvalidation', () => ({ useAssistantCacheInvalidation: () => {} }))

const { default: NotificationsPage } = await import('./NotificationsPage')

const item = {
  id: 'n1', eventKey: 'mention.created', projectId: null, itemId: null,
  title: 'Menção recebida', body: 'Você foi mencionado em um card.', reasonCode: 'mention.created',
  linkUrl: null, readAt: null, expiresAt: new Date(Date.now() + 90 * 86_400_000).toISOString(),
  createdAt: new Date().toISOString(),
}

const fetchOriginal = globalThis.fetch

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input).replace(/^\/api/, '')
    const method = (init?.method ?? 'GET').toUpperCase()
    if (method === 'GET' && path.startsWith('/notifications?')) {
      return json({ data: [item], nextCursor: null, unreadCount: 1, retentionDays: 90 })
    }
    if (method === 'GET' && path === '/notifications/n1') return json({ notification: item })
    if (method === 'POST' && path === '/notifications/n1/read') return json({ ok: true })
    if (method === 'GET' && path === '/projects') return json([])
    return json({ error: 'not found' })
  }) as typeof fetch
})

afterEach(() => { globalThis.fetch = fetchOriginal })

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/notifications?id=n1']}>
        <NotificationsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('página de notificações', () => {
  test('lista a notificação e abre o detalhe', async () => {
    renderPage()
    await waitFor(() => expect(screen.getAllByText('Notificações').length).toBeGreaterThan(0))
    expect((await screen.findAllByText('Menção recebida')).length).toBeGreaterThan(0)
    expect((await screen.findAllByText('Você foi mencionado em um card.')).length).toBeGreaterThan(0)
  })
})
