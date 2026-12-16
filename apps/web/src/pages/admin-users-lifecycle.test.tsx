import { screen } from '../test/setup'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { render, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import * as bunTest from 'bun:test'
import i18n from '../i18n'
import { formatDateTime } from '../lib/formatters'

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module

mockModule('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'admin-1', name: 'Admin Um', email: 'admin@test.local', globalGroup: 'ADMIN', language: 'pt-BR', theme: 'light', lightShellTheme: 'petroleum' },
    showHiddenProjects: false,
    features: {},
  }),
}))
mockModule('../contexts/AssistantContext', () => ({ useAssistant: () => ({ setPageContext: () => {} }) }))
mockModule('../hooks/useAssistantCacheInvalidation', () => ({ useAssistantCacheInvalidation: () => {} }))

const { default: AdminUsersPage } = await import('./AdminUsersPage')

const LOGIN_AT = '2026-12-16T10:00:00.000Z'
function baseUsers() {
  return [
    { id: 'admin-1', name: 'Admin Um', email: 'admin@test.local', globalGroup: 'ADMIN', avatarUrl: null, isActive: true, lastLoginAt: LOGIN_AT },
    { id: 'user-2', name: 'Alvo Ativo', email: 'alvo@test.local', globalGroup: 'TEAM_MEMBER', avatarUrl: null, isActive: true, lastLoginAt: LOGIN_AT },
    { id: 'user-3', name: 'Pessoa Inativa', email: 'inativa@test.local', globalGroup: 'TEAM_MEMBER', avatarUrl: null, isActive: false, lastLoginAt: null },
    { id: 'root-4', name: 'Root Quatro', email: 'root@test.local', globalGroup: 'ROOT', avatarUrl: null, isActive: true, lastLoginAt: null },
  ]
}

interface Call { method: string; path: string; body: Record<string, unknown> | null }
let calls: Call[] = []
let users = baseUsers()
let failPatch = false
let getCount = 0
const fetchOriginal = globalThis.fetch

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function installFetchStub() {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://test.local')
    const path = url.pathname.replace(/^\/api/, '')
    const method = (init?.method ?? 'GET').toUpperCase()
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : null
    calls.push({ method, path, body })
    if (method === 'GET' && path === '/users') {
      getCount += 1
      return jsonResponse({ data: users, page: 1, limit: 25, total: users.length, hasMore: false })
    }
    if (method === 'PATCH' && /^\/users\/[^/]+\/status$/.test(path)) {
      if (failPatch) return jsonResponse({ error: 'Falha simulada ao alterar status' }, 403)
      const id = path.split('/')[2]!
      users = users.map(user => user.id === id ? { ...user, isActive: body?.active === true } : user)
      return jsonResponse({ ok: true, userId: id, active: body?.active })
    }
    return jsonResponse({}, 404)
  }) as typeof fetch
}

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

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  calls = []
  users = baseUsers()
  failPatch = false
  getCount = 0
  installFetchStub()
})

afterEach(() => { globalThis.fetch = fetchOriginal })

describe('AdminUsersPage — status e último login', () => {
  test('exibe ativo/inativo, último login formatado e nunca acessou', async () => {
    renderPage()
    await screen.findByText('Alvo Ativo')

    expect(screen.getAllByText('Ativo').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Desativado')).toBeInTheDocument()
    expect(screen.getAllByText(formatDateTime(LOGIN_AT)).length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('Nunca acessou').length).toBeGreaterThanOrEqual(1)
  })

  test('ativa e desativa usuário, invalida o cache só após sucesso e preserva o estado em falha', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Alvo Ativo')

    const switchAtivo = screen.getByRole('switch', { name: 'Desativar Alvo Ativo' })
    expect(switchAtivo).toHaveAttribute('aria-checked', 'true')
    await user.click(switchAtivo)

    await waitFor(() => expect(calls.filter(call => call.method === 'PATCH')).toHaveLength(1))
    expect(calls.find(call => call.method === 'PATCH')).toMatchObject({ path: '/users/user-2/status', body: { active: false } })
    expect(await screen.findByText('Alvo Ativo desativado.')).toBeInTheDocument()
    expect(await screen.findByRole('switch', { name: 'Ativar Alvo Ativo' })).toHaveAttribute('aria-checked', 'false')
    expect(getCount).toBe(2)

    failPatch = true
    await user.click(screen.getByRole('switch', { name: 'Ativar Alvo Ativo' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Falha simulada ao alterar status')
    expect(screen.getByRole('switch', { name: 'Ativar Alvo Ativo' })).toHaveAttribute('aria-checked', 'false')
    expect(getCount).toBe(2)
  })

  test('bloqueia controle da própria conta e de ROOT para Admin, e traduz rótulos', async () => {
    renderPage()
    await screen.findByText('Alvo Ativo')
    expect(screen.getByRole('switch', { name: 'Desativar Admin Um' })).toBeDisabled()
    expect(screen.getByRole('switch', { name: 'Desativar Root Quatro' })).toBeDisabled()
    expect(screen.getByRole('switch', { name: 'Desativar Alvo Ativo' })).not.toBeDisabled()

    await i18n.changeLanguage('en')
    expect(await screen.findByText('Last login')).toBeInTheDocument()
    expect(screen.getAllByText('Never signed in').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('Active').length).toBeGreaterThanOrEqual(1)
  })
})
