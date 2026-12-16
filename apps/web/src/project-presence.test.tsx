import { screen } from './test/setup'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { act, render, renderHook, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import * as bunTest from 'bun:test'
import i18n from './i18n'
import { ProjectPresenceBadge } from './components/ProjectPresenceBadge'
import { useProjectPresence } from './hooks/useProjectPresence'
import type { PresenceUser } from './features/presence/model/presence'

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module
const fakeTimers = (bunTest as unknown as {
  jest: {
    useFakeTimers: () => void
    useRealTimers: () => void
    advanceTimersByTime: (ms: number) => void
  }
}).jest
mockModule('./contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', name: 'Pessoa', email: 'pessoa@test.local', globalGroup: 'ADMIN', language: 'pt-BR', theme: 'light', lightShellTheme: 'petroleum' },
    features: {},
  }),
}))
mockModule('./contexts/AssistantContext', () => ({ useAssistant: () => ({ setPageContext: () => {} }) }))
mockModule('./hooks/useAssistantCacheInvalidation', () => ({ useAssistantCacheInvalidation: () => {} }))

const { AppShell } = await import('./components/AppShell')

const fetchOriginal = globalThis.fetch
let requests: Array<{ method: string; path: string }> = []
let responseUsers: PresenceUser[] = []

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function installFetchStub() {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://test.local')
    const method = (init?.method ?? 'GET').toUpperCase()
    const path = url.pathname.replace(/^\/api/, '')
    requests.push({ method, path })
    if (path === '/projects/p-1/presence' && method === 'POST') return new Response(null, { status: 204 })
    if (path === '/projects/p-1/presence' && method === 'GET') return jsonResponse({ users: responseUsers })
    return jsonResponse({}, 404)
  }) as typeof fetch
}

async function flushAsync() {
  for (let i = 0; i < 12; i += 1) await Promise.resolve()
}

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  requests = []
  responseUsers = [
    { id: 'u1', name: 'Ana', avatarUrl: null },
    { id: 'u2', name: 'Bruno', avatarUrl: null },
  ]
  installFetchStub()
})

afterEach(() => {
  fakeTimers.useRealTimers()
  globalThis.fetch = fetchOriginal
})

describe('ProjectPresenceBadge', () => {
  test('exibe avatares com nome acessível, relação de nomes e limite de cinco', async () => {
    const two = responseUsers
    const { rerender } = render(<ProjectPresenceBadge users={two} />)
    expect(screen.getByRole('group', { name: 'Usuários online: 2' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Ana' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Bruno' })).toBeInTheDocument()
    expect(screen.getByText('Online: Ana, Bruno')).toBeInTheDocument()

    const seven = Array.from({ length: 7 }, (_, index) => ({ id: `u${index + 1}`, name: `Pessoa ${index + 1}`, avatarUrl: null }))
    rerender(<ProjectPresenceBadge users={seven} />)
    expect(screen.getAllByRole('img')).toHaveLength(5)
    expect(screen.getByText('+2')).toBeInTheDocument()
    expect(screen.getByText(/Pessoa 7/)).toBeInTheDocument()
    expect(screen.getByText('e mais 2 usuário(s)')).toBeInTheDocument()
  })

  test('não renderiza nada sem usuários online e traduz os rótulos', async () => {
    const { container } = render(<ProjectPresenceBadge users={[]} />)
    expect(container.firstChild).toBeNull()
    await act(async () => { await i18n.changeLanguage('en') })
    render(<ProjectPresenceBadge users={responseUsers} />)
    expect(screen.getByRole('group', { name: 'Online users: 2' })).toBeInTheDocument()
    expect(screen.getByText('Online: Ana, Bruno')).toBeInTheDocument()
  })
})

describe('useProjectPresence', () => {
  test('faz batida e consulta ao montar, repete a cada 15 s, atualiza no foco e para ao desmontar', async () => {
    fakeTimers.useFakeTimers()
    const { result, unmount } = renderHook(() => useProjectPresence('p-1'))
    await act(async () => { await flushAsync() })
    expect(result.current).toEqual(responseUsers)
    expect(requests.filter(request => request.path === '/projects/p-1/presence' && request.method === 'POST')).toHaveLength(1)
    expect(requests.filter(request => request.path === '/projects/p-1/presence' && request.method === 'GET')).toHaveLength(1)

    await act(async () => {
      fakeTimers.advanceTimersByTime(15_000)
      await flushAsync()
    })
    expect(requests.filter(request => request.method === 'POST')).toHaveLength(2)
    expect(requests.filter(request => request.method === 'GET')).toHaveLength(2)

    const focusRequests = requests.length
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      await flushAsync()
    })
    expect(requests.length).toBeGreaterThan(focusRequests)

    const beforeUnmount = requests.length
    unmount()
    await act(async () => {
      fakeTimers.advanceTimersByTime(30_000)
      await flushAsync()
    })
    expect(requests.length).toBe(beforeUnmount)
  })
})

describe('AppShell e presença', () => {
  test('registra presença e mostra o badge apenas quando há projectId', async () => {
    const { unmount } = render(
      <MemoryRouter>
        <AppShell projectId="p-1" projectName="Projeto Um" sectionLabel="Board">conteúdo</AppShell>
      </MemoryRouter>,
    )
    expect(await screen.findByRole('group', { name: 'Usuários online: 2' })).toBeInTheDocument()
    await waitFor(() => expect(requests.some(request => request.path === '/projects/p-1/presence')).toBe(true))
    unmount()

    requests = []
    render(
      <MemoryRouter>
        <AppShell sectionLabel="Administração" contextLabel="Admin">conteúdo</AppShell>
      </MemoryRouter>,
    )
    await act(async () => { await flushAsync() })
    expect(requests.some(request => request.path.includes('/presence'))).toBe(false)
    expect(screen.queryByRole('group', { name: /online/i })).toBeNull()
  })
})
