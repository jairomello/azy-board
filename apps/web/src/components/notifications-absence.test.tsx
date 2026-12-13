import { screen } from '../test/setup'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { render, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import * as bunTest from 'bun:test'
import i18n from '../i18n'

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module

const auth = {
  user: { id: 'u1', name: 'Pessoa', email: 'pessoa@test.local', globalGroup: 'TEAM_MEMBER', language: 'pt-BR', theme: 'light', lightShellTheme: 'petroleum', autoThemeByTime: false },
  features: { notifications: false },
  updatePreferences: async () => {},
}
mockModule('../contexts/AuthContext', () => ({
  useAuth: () => auth,
  useOptionalAuth: () => auth,
}))
mockModule('../contexts/AssistantContext', () => ({ useAssistant: () => ({ setPageContext: () => {} }) }))
mockModule('../hooks/useAssistantCacheInvalidation', () => ({ useAssistantCacheInvalidation: () => {} }))
mockModule('../components/Toast', () => ({ useToast: () => ({ toast: () => {} }) }))
mockModule('../components/ApiKeysSection', () => ({ ApiKeysSection: () => null }))
mockModule('../components/McpConnectionsSection', () => ({ McpConnectionsSection: () => null }))
mockModule('../components/ProfilePhotoSection', () => ({ ProfilePhotoSection: () => null }))
mockModule('../components/PasswordSection', () => ({ PasswordSection: () => null }))
mockModule('../components/ShowHiddenProjectsSwitch', () => ({ ShowHiddenProjectsSwitch: () => null }))

const { NotificationBell } = await import('./NotificationBell')
const { WatchCardButton } = await import('./WatchCardButton')
const { NotificationsGate } = await import('./NotificationsGate')
const { default: AccountPage } = await import('../pages/AccountPage')

const fetchOriginal = globalThis.fetch
let calls: string[] = []

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  calls = []
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    calls.push(String(input))
    return new Response(JSON.stringify({}), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch
})

afterEach(() => { globalThis.fetch = fetchOriginal })

describe('ausência limpa com o flag desligado', () => {
  test('shell não renderiza sino nem consulta o contador', () => {
    render(<MemoryRouter><NotificationBell /></MemoryRouter>)
    expect(screen.queryByRole('button')).toBeNull()
    expect(calls).toHaveLength(0)
  })

  test('card não exibe controle de seguir e não consulta o estado', () => {
    render(<MemoryRouter><WatchCardButton projectId="p1" itemId="i1" /></MemoryRouter>)
    expect(screen.queryByRole('button')).toBeNull()
    expect(calls).toHaveLength(0)
  })

  test('rota guardada redireciona para projetos', async () => {
    render(
      <MemoryRouter initialEntries={['/notifications']}>
        <Routes>
          <Route path="/notifications" element={<NotificationsGate><p>Tela de notificações</p></NotificationsGate>} />
          <Route path="/projects" element={<p>Projetos</p>} />
        </Routes>
      </MemoryRouter>,
    )
    await waitFor(() => expect(screen.getByText('Projetos')).toBeInTheDocument())
    expect(screen.queryByText('Tela de notificações')).toBeNull()
  })

  test('conta não mostra a seção de notificações', async () => {
    render(<MemoryRouter><AccountPage /></MemoryRouter>)
    await waitFor(() => expect(screen.getByText('Aparência')).toBeInTheDocument())
    expect(screen.queryByText('Escolha o que quer receber, por qual canal e quando.')).toBeNull()
  })
})
