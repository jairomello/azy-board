import { screen } from '../test/setup'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { fireEvent, render, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import * as bunTest from 'bun:test'
import i18n from '../i18n'

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module

mockModule('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', name: 'User', email: 'u@test.local', globalGroup: 'TEAM_MEMBER', language: 'pt-BR', theme: 'light', lightShellTheme: 'petroleum' }, features: { notifications: true } }),
  useOptionalAuth: () => null,
}))

const { NotificationBell } = await import('./NotificationBell')

const fetchOriginal = globalThis.fetch
let calls: string[] = []

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  calls = []
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const path = String(input).replace(/^\/api/, '')
    calls.push(path)
    if (path === '/notifications/unread-count') return json({ count: 2, retentionDays: 90 })
    if (path.startsWith('/notifications?unread=true')) {
      return json({
        data: [{ id: 'n1', title: 'Menção recebida', body: 'Você foi mencionado.', createdAt: new Date().toISOString(), readAt: null, linkUrl: null }],
        nextCursor: null, unreadCount: 2, retentionDays: 90,
      })
    }
    return json({ error: 'not found' })
  }) as typeof fetch
})

afterEach(() => { globalThis.fetch = fetchOriginal })

describe('sino de notificações', () => {
  test('mostra contador e lista as não lidas ao abrir', async () => {
    render(<MemoryRouter><NotificationBell /></MemoryRouter>)
    const button = await screen.findByRole('button', { name: 'Notificações' })
    await waitFor(() => expect(screen.getByText('2')).toBeTruthy())
    fireEvent.click(button)
    expect(await screen.findByText('Menção recebida')).toBeTruthy()
    expect(calls.some(path => path.startsWith('/notifications?unread=true'))).toBe(true)
  })

  test('abre o assistente com o contexto do sino', async () => {
    const events: string[] = []
    const listener = (event: Event) => { events.push((event as CustomEvent<{ prompt?: string }>).detail?.prompt ?? '') }
    window.addEventListener('azyboard:assistant-open', listener)
    try {
      render(<MemoryRouter><NotificationBell /></MemoryRouter>)
      fireEvent.click(await screen.findByRole('button', { name: 'Notificações' }))
      fireEvent.click(await screen.findByText('Perguntar ao Azy'))
      expect(events[0]).toContain('Explique por que recebi')
    } finally {
      window.removeEventListener('azyboard:assistant-open', listener)
    }
  })
})
