import { screen } from '../test/setup'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { render, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../i18n'

const { default: AcceptInvitePage } = await import('./AcceptInvitePage')

interface Call { method: string; path: string; body: unknown }

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const fetchOriginal = globalThis.fetch
beforeEach(async () => { await i18n.changeLanguage('pt-BR') })
afterEach(() => { globalThis.fetch = fetchOriginal })

function renderPage(token: string) {
  return render(
    <MemoryRouter initialEntries={[`/accept-invite?token=${encodeURIComponent(token)}`]}>
      <AcceptInvitePage />
    </MemoryRouter>,
  )
}

describe('página de aceite de convite', () => {
  test('token inválido mostra mensagem única sem detalhes', async () => {
    globalThis.fetch = (async () => jsonResponse({ error: { code: 'INVITATION_INVALID', message: 'Convite inválido ou expirado' } }, 404)) as typeof fetch
    renderPage('expirado')
    await waitFor(() => expect(screen.getByText('Convite inválido')).toBeInTheDocument())
    expect(screen.getByText(/expirou, já foi usado ou foi revogado/)).toBeInTheDocument()
  })

  test('login local mostra formulário e envia senha confirmada', async () => {
    const calls: Call[] = []
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://test.local')
      const path = url.pathname.replace(/^\/api/, '')
      const method = init?.method ?? 'GET'
      calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : null })
      if (method === 'GET' && path === '/invitations/token-ok') {
        return jsonResponse({ name: 'Ana', email: 'ana@test.local', expiresAt: '2026-12-20T00:00:00.000Z', provider: 'LOCAL' })
      }
      if (method === 'POST' && path === '/invitations/token-ok/accept') return jsonResponse({ user: { id: 'u1' } })
      return jsonResponse({}, 404)
    }) as typeof fetch

    renderPage('token-ok')
    await waitFor(() => expect(screen.getByText('Bem-vindo(a), Ana')).toBeInTheDocument())
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Nova senha'), 'SenhaForte!123')
    await user.type(screen.getByLabelText('Confirmar nova senha'), 'SenhaForte!123')
    await user.click(screen.getByRole('button', { name: 'Criar senha e entrar' }))

    await waitFor(() => expect(calls.some(call => call.method === 'POST')).toBe(true))
    expect(calls.find(call => call.method === 'POST')?.body).toEqual({ password: 'SenhaForte!123', confirmPassword: 'SenhaForte!123' })
    await waitFor(() => expect(screen.getByText('Convite aceito')).toBeInTheDocument())
  })

  test('senha inválida lista os requisitos devolvidos pela API', async () => {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://test.local')
      const path = url.pathname.replace(/^\/api/, '')
      const method = init?.method ?? 'GET'
      if (method === 'GET' && path === '/invitations/token-x') {
        return jsonResponse({ name: 'Ana', email: 'ana@test.local', expiresAt: '2026-12-20T00:00:00.000Z', provider: 'LOCAL' })
      }
      if (method === 'POST') {
        return jsonResponse({ error: { code: 'INVITATION_PASSWORD_INVALID', message: 'Senha inválida', details: { issues: ['A senha precisa de ao menos um número'] } } }, 400)
      }
      return jsonResponse({}, 404)
    }) as typeof fetch

    renderPage('token-x')
    await waitFor(() => expect(screen.getByLabelText('Nova senha')).toBeInTheDocument())
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Nova senha'), 'SenhaForte!')
    await user.type(screen.getByLabelText('Confirmar nova senha'), 'SenhaForte!')
    await user.click(screen.getByRole('button', { name: 'Criar senha e entrar' }))
    await waitFor(() => expect(screen.getByText('A senha precisa de ao menos um número')).toBeInTheDocument())
  })

  test('convite OAuth orienta login corporativo sem formulário local', async () => {
    globalThis.fetch = (async () => jsonResponse({
      name: 'Ana', email: 'ana@test.local', expiresAt: '2026-12-20T00:00:00.000Z', provider: 'MICROSOFT',
    })) as typeof fetch
    renderPage('token-oauth')
    await waitFor(() => expect(screen.getByText(/login corporativo com Microsoft/)).toBeInTheDocument())
    expect(screen.queryByLabelText('Nova senha')).toBeNull()
    expect(screen.getByRole('link', { name: /Entrar com a conta corporativa/ })).toBeInTheDocument()
  })
})
