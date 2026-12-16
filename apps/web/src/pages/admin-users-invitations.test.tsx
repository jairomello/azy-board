import { screen } from '../test/setup'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { render, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import * as bunTest from 'bun:test'
import i18n from '../i18n'

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module

mockModule('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'admin-1', name: 'Admin', email: 'admin@test.local', globalGroup: 'ADMIN', language: 'pt-BR', theme: 'light', lightShellTheme: 'petroleum' },
    showHiddenProjects: false,
    features: { notifications: true },
  }),
}))
mockModule('../contexts/AssistantContext', () => ({ useAssistant: () => ({ setPageContext: () => {} }) }))
mockModule('../hooks/useAssistantCacheInvalidation', () => ({ useAssistantCacheInvalidation: () => {} }))

const { default: AdminUsersPage } = await import('./AdminUsersPage')

interface Call { method: string; path: string; body: Record<string, unknown> | null }
const calls: Call[] = []
const fetchOriginal = globalThis.fetch

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  calls.length = 0
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://test.local')
    const path = url.pathname.replace(/^\/api/, '')
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : null
    calls.push({ method, path, body })
    if (method === 'GET' && path === '/users') {
      return jsonResponse({
        data: [{
          id: 'u1', name: 'Pessoa Um', email: 'um@test.local', globalGroup: 'TEAM_MEMBER', avatarUrl: null,
          isActive: true, lastLoginAt: null,
          invitation: { status: 'PENDING', expiresAt: '2026-12-20T00:00:00.000Z', createdAt: '2026-12-13T00:00:00.000Z' },
        }],
        page: 1, limit: 25, total: 1, hasMore: false,
      })
    }
    if (method === 'POST' && path === '/users') return jsonResponse({ id: 'u2', invitation: { status: 'PENDING' } }, 201)
    if (method === 'POST' && path === '/users/u1/invitation/resend') return jsonResponse({ ok: true })
    if (method === 'DELETE' && path === '/users/u1/invitation') return jsonResponse({ ok: true })
    return jsonResponse({}, 404)
  }) as typeof fetch
})

afterEach(() => { globalThis.fetch = fetchOriginal })

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AdminUsersPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Administração de usuários — convites', () => {
  test('modo convite esconde a senha e envia sendInvite no cadastro', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByText('Pessoa Um')).toBeInTheDocument())
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Nome'), 'Nova Pessoa')
    await user.type(screen.getByLabelText('E-mail'), 'nova@test.local')
    await user.click(screen.getByRole('checkbox'))
    expect(screen.queryByLabelText('Senha')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Cadastrar' }))

    await waitFor(() => expect(calls.some(call => call.method === 'POST' && call.path === '/users')).toBe(true))
    const body = calls.find(call => call.method === 'POST' && call.path === '/users')?.body
    expect(body).toMatchObject({ name: 'Nova Pessoa', email: 'nova@test.local', globalGroup: 'TEAM_MEMBER', sendInvite: true })
    expect(body?.password).toBeUndefined()
    await waitFor(() => expect(screen.getByText('Convite enviado para nova@test.local.')).toBeInTheDocument())
  })

  test('status do convite aparece e permite reenviar e revogar', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByText('Pendente')).toBeInTheDocument())
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Reenviar convite' }))
    await waitFor(() => expect(calls.some(call => call.method === 'POST' && call.path === '/users/u1/invitation/resend')).toBe(true))
    await user.click(screen.getByRole('button', { name: 'Revogar convite' }))
    await waitFor(() => expect(calls.some(call => call.method === 'DELETE' && call.path === '/users/u1/invitation')).toBe(true))
  })
})
