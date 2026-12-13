import { screen } from '../test/setup'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { fireEvent, render, waitFor } from '@testing-library/react'
import * as bunTest from 'bun:test'
import i18n from '../i18n'

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module

mockModule('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', name: 'User', globalGroup: 'TEAM_MEMBER' }, features: { notifications: true } }),
  useOptionalAuth: () => ({ user: { id: 'u1', name: 'User', globalGroup: 'TEAM_MEMBER' }, features: { notifications: true } }),
}))

const { WatchCardButton } = await import('./WatchCardButton')

const fetchOriginal = globalThis.fetch
let calls: string[] = []

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  calls = []
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input).replace(/^\/api/, '')
    const method = (init?.method ?? 'GET').toUpperCase()
    calls.push(`${method} ${path}`)
    if (method === 'GET') return json({ watching: false })
    if (method === 'POST') return json({ watching: true })
    if (method === 'DELETE') return json({ watching: false })
    return json({})
  }) as typeof fetch
})

afterEach(() => { globalThis.fetch = fetchOriginal })

describe('seguir card no item', () => {
  test('segue o card e reflete o estado', async () => {
    render(<WatchCardButton projectId="p1" itemId="i1" />)
    const button = await screen.findByRole('button', { name: /Seguir card/i })
    fireEvent.click(button)
    expect(await screen.findByRole('button', { name: /Seguindo/i })).toBeTruthy()
    expect(calls).toContain('POST /projects/p1/items/i1/watch')
  })
})
