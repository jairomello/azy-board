import { screen } from '../test/setup'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { render, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import * as bunTest from 'bun:test'
import i18n from '../i18n'

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module
mockModule('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'root-1', name: 'Root Admin', email: 'root@test.local', globalGroup: 'ROOT', language: 'pt-BR', theme: 'light', lightShellTheme: 'petroleum' },
    features: { notifications: true },
  }),
}))
mockModule('../contexts/AssistantContext', () => ({ useAssistant: () => ({ setPageContext: () => {} }) }))
mockModule('../hooks/useAssistantCacheInvalidation', () => ({ useAssistantCacheInvalidation: () => {} }))

const { default: AdminUsersPage } = await import('./AdminUsersPage')

const fetchOriginal = globalThis.fetch

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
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
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://test.local')
    if (url.pathname.replace(/^\/api/, '') === '/users') {
      return jsonResponse({
        data: [{
          id: 'u1', name: 'Pessoa Um', email: 'pessoa.um@test.local', globalGroup: 'TEAM_MEMBER',
          avatarUrl: null, isActive: true, lastLoginAt: null, invitation: null,
        }],
        page: 1, limit: 25, total: 1, hasMore: false,
      })
    }
    return jsonResponse({}, 404)
  }) as typeof fetch
})

afterEach(() => { globalThis.fetch = fetchOriginal })

describe('AdminUsersPage — listagem compacta', () => {
  test('une nome e e-mail na célula de usuário e mantém colunas e controles acessíveis', async () => {
    renderPage()
    await screen.findByText('Pessoa Um')

    expect(screen.getByRole('columnheader', { name: 'Usuários' })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'E-mail' })).toBeNull()
    expect(screen.getByRole('columnheader', { name: 'Grupo' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Status' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Último login' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Convite' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Ações' })).toBeInTheDocument()

    const nome = screen.getByText('Pessoa Um')
    const email = screen.getByText('pessoa.um@test.local')
    expect(nome.closest('td')).toBe(email.closest('td'))

    const row = screen.getByRole('row', { name: /Pessoa Um/ })
    expect(within(row).getByRole('button', { name: 'Foto de Pessoa Um' })).toBeInTheDocument()
    expect(within(row).getByRole('switch', { name: 'Desativar Pessoa Um' })).toBeInTheDocument()
    expect(within(row).getByRole('button', { name: 'Redefinir senha' })).toBeInTheDocument()
  })
})
