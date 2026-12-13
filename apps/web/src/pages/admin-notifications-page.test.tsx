import { screen } from '../test/setup'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { render, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import * as bunTest from 'bun:test'
import i18n from '../i18n'

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module
mockModule('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'admin-1', name: 'Admin', email: 'admin@test.local', globalGroup: 'ADMIN', language: 'pt-BR', theme: 'light', lightShellTheme: 'petroleum' },
    features: { notifications: true },
    showHiddenProjects: false,
  }),
}))
mockModule('../contexts/AssistantContext', () => ({ useAssistant: () => ({ setPageContext: () => {} }) }))
mockModule('../hooks/useAssistantCacheInvalidation', () => ({ useAssistantCacheInvalidation: () => {} }))
mockModule('../components/Toast', () => ({ useToast: () => ({ toast: () => {} }) }))

const { default: AdminNotificationsPage } = await import('./AdminNotificationsPage')

interface Call { method: string; path: string; body: unknown }
const calls: Call[] = []
const fetchOriginal = globalThis.fetch

const settings = {
  queueIntervalMinutes: 5, maxAttempts: 5, batchSize: 50, businessDays: '1,2,3,4,5', businessStartMinutes: 480,
  businessEndMinutes: 1080, digestTimeMinutes: 1080, retentionDays: 90, purgeIntervalHours: 24,
  timezone: 'America/Sao_Paulo', digestItemLimit: 50, lastPurgeAt: null, lastPurgeRemoved: 0,
}
const email = {
  provider: 'SMTP', enabled: false, fromAddress: null, fromName: null, replyTo: null, smtpHost: null, smtpPort: null,
  smtpSecure: true, smtpUser: null, graphTenantId: null, graphClientId: null, graphSender: null, hasSecret: false,
  validationStatus: 'UNVALIDATED', lastTestedAt: null, pausedAt: null, pauseReason: null,
}
const catalog = {
  version: 1,
  groups: [{
    id: 'cards', label: 'Cards', items: [
      { key: 'card.assigned', label: 'Card atribuído a mim', description: 'd', enabled: true, mandatory: false, appRequired: false, supportsEmail: true },
    ],
  }],
}
const status = {
  enabled: true, settings, email,
  queue: { pending: 2, sending: 0, oldestAgeSeconds: 30, deadLetters: 1 },
  deadLetters: [{ id: 'd1', userId: 'u2', attempts: 5, lastErrorCode: 'SMTP_TIMEOUT', updatedAt: '2026-12-13T00:00:00.000Z' }],
  incidents: [{ id: 'i1', kind: 'DELIVERY_FAILURE', status: 'OPEN', consecutiveFailures: 3, causeCode: 'SMTP_TIMEOUT', openedAt: '2026-12-13T00:00:00.000Z', resolvedAt: null, lastAlertAt: '2026-12-13T00:10:00.000Z' }],
  workersRunning: true,
}

function jsonResponse(body: unknown, statusCode = 200) {
  return new Response(JSON.stringify(body), { status: statusCode, headers: { 'Content-Type': 'application/json' } })
}

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  calls.length = 0
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://test.local')
    const path = url.pathname.replace(/^\/api/, '')
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : null
    calls.push({ method, path, body })
    if (method === 'GET' && path === '/tenant/notifications/status') return jsonResponse(status)
    if (method === 'GET' && path === '/tenant/notifications/catalog') return jsonResponse(catalog)
    if (method === 'GET' && path === '/tenant/notifications/settings') return jsonResponse(settings)
    if (method === 'GET' && path === '/tenant/notifications/email') return jsonResponse(email)
    if (method === 'PATCH' && path === '/tenant/notifications/catalog') return jsonResponse(catalog)
    if (method === 'POST' && path.startsWith('/tenant/notifications/deliveries/')) return jsonResponse({ ok: true })
    if (method === 'POST' && path.startsWith('/tenant/notifications/incidents/')) return jsonResponse({ ok: true, requeued: 1 })
    return jsonResponse({}, 404)
  }) as typeof fetch
})

afterEach(() => { globalThis.fetch = fetchOriginal })

function renderPage() {
  return render(<MemoryRouter initialEntries={['/admin/notifications']}><AdminNotificationsPage /></MemoryRouter>)
}

describe('administração de notificações', () => {
  test('mostra status, catálogo, incidente e atalho no menu admin', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByText('Catálogo de eventos')).toBeInTheDocument())
    expect(screen.getAllByText('Notificações').length).toBeGreaterThan(0)
    expect(screen.getByText('Card atribuído a mim')).toBeInTheDocument()
    expect(screen.getAllByText(/SMTP_TIMEOUT/).length).toBeGreaterThan(0)
  })

  test('salvar catálogo envia os itens com enabled/mandatory', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByText('Card atribuído a mim')).toBeInTheDocument())
    const user = userEvent.setup()
    const checkboxes = screen.getAllByRole('checkbox')
    await user.click(checkboxes[1]!)
    await user.click(screen.getByRole('button', { name: 'Salvar catálogo' }))
    await waitFor(() => expect(calls.some(call => call.method === 'PATCH' && call.path === '/tenant/notifications/catalog')).toBe(true))
    const body = calls.find(call => call.method === 'PATCH' && call.path === '/tenant/notifications/catalog')?.body as { items: Array<{ eventKey: string; mandatory: boolean }> }
    expect(body.items[0]).toMatchObject({ eventKey: 'card.assigned', mandatory: true })
  })

  test('reprocessa dead-letter e incidente', async () => {
    renderPage()
    await waitFor(() => expect(screen.getAllByText(/SMTP_TIMEOUT/).length).toBeGreaterThan(0))
    const user = userEvent.setup()
    const buttons = screen.getAllByRole('button', { name: 'Reprocessar' })
    await user.click(buttons[0]!)
    await waitFor(() => expect(calls.some(call => call.path === '/tenant/notifications/incidents/i1/retry')).toBe(true))
    await user.click(buttons[buttons.length - 1]!)
    await waitFor(() => expect(calls.some(call => call.path === '/tenant/notifications/deliveries/d1/retry')).toBe(true))
  })
})
