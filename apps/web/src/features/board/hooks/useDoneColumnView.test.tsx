import '../../../test/setup'
import * as bunTest from 'bun:test'
import { beforeEach, describe, expect, test } from 'bun:test'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'

// Change concluidas-recentes — a preferência vem do perfil no servidor; o
// localStorage é só cache para a primeira pintura.
const calls: Array<[string, string, unknown?]> = []
let serverPrefs: Record<string, unknown> = {}

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module
mockModule('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }))
mockModule('../../../lib/api', () => ({
  api: {
    get: async (path: string) => { calls.push(['GET', path]); return serverPrefs[path] ?? { doneColumnView: null } },
    put: async (path: string, body: unknown) => { calls.push(['PUT', path, body]); return body },
  },
}))

const { useDoneColumnView } = await import('./useDoneColumnView')

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

const path = '/projects/p1/board-preferences'

beforeEach(() => {
  calls.length = 0
  serverPrefs = {}
  localStorage.clear()
})

describe('preferência da coluna de concluídas no perfil do usuário', () => {
  test('a escolha do servidor prevalece sobre o padrão (outro navegador)', async () => {
    serverPrefs[path] = { doneColumnView: { order: 'recent', period: '30d' } }
    const { result } = renderHook(() => useDoneColumnView('p1'), { wrapper })
    await waitFor(() => expect(result.current[0]).toEqual({ order: 'recent', period: '30d' }))
    expect(calls).toContainEqual(['GET', path])
  })

  test('mudar a escolha grava no servidor', async () => {
    const { result } = renderHook(() => useDoneColumnView('p1'), { wrapper })
    await waitFor(() => expect(calls).toContainEqual(['GET', path]))
    act(() => result.current[1]({ order: 'manual', period: '7d' }))
    expect(result.current[0]).toEqual({ order: 'manual', period: '7d' })
    expect(calls).toContainEqual(['PUT', path, { doneColumnView: { order: 'manual', period: '7d' } }])
  })

  test('escolha antiga só no navegador sobe para o servidor quando ele ainda não tem', async () => {
    localStorage.setItem('board-done-view:user-1:p1', JSON.stringify({ order: 'recent', period: '14d' }))
    const { result } = renderHook(() => useDoneColumnView('p1'), { wrapper })
    expect(result.current[0]).toEqual({ order: 'recent', period: '14d' })
    await waitFor(() => expect(calls).toContainEqual(['PUT', path, { doneColumnView: { order: 'recent', period: '14d' } }]))
  })
})
