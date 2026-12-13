import { screen } from '../test/setup'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { fireEvent, render, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import * as bunTest from 'bun:test'
import i18n from '../i18n'

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module

mockModule('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'admin-1', name: 'Admin', email: 'admin@test.local', globalGroup: 'ADMIN', language: 'pt-BR', theme: 'light', lightShellTheme: 'petroleum' } }),
  useOptionalAuth: () => null,
}))
mockModule('../contexts/AssistantContext', () => ({ useAssistant: () => ({ setPageContext: () => {} }) }))
mockModule('../hooks/useAssistantCacheInvalidation', () => ({ useAssistantCacheInvalidation: () => {} }))

const { default: AdminFeaturesPage } = await import('./AdminFeaturesPage')

let enabled = false
const calls: Array<{ method: string; path: string; body?: { enabled?: boolean } }> = []
const fetchOriginal = globalThis.fetch

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  enabled = false
  calls.length = 0
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input).replace(/^\/api/, '').split('?')[0]!
    const method = (init?.method ?? 'GET').toUpperCase()
    const body = init?.body ? JSON.parse(String(init.body)) as { enabled?: boolean } : undefined
    calls.push({ method, path, body })
    if (method === 'GET' && path === '/tenant/features') return jsonResponse({ notifications: { enabled } })
    if (method === 'PATCH' && path === '/tenant/features/notifications') {
      enabled = Boolean(body?.enabled)
      return jsonResponse({ notifications: { enabled } })
    }
    return jsonResponse({ error: 'not found' }, 404)
  }) as typeof fetch
})

afterEach(() => {
  globalThis.fetch = fetchOriginal
})

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/admin/features']}>
        <AdminFeaturesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('página de recursos do tenant', () => {
  test('consulta o estado e ativa o módulo', async () => {
    renderPage()
    const button = await screen.findByRole('button', { name: /Ativar módulo|Enable module/i })
    expect(calls.some(call => call.method === 'GET' && call.path === '/tenant/features')).toBe(true)
    fireEvent.click(button)
    await waitFor(() => expect(calls.some(call => call.method === 'PATCH' && call.path === '/tenant/features/notifications' && call.body?.enabled === true)).toBe(true))
  })
})
