import { screen } from './test/setup'
import { beforeEach, describe, expect, test } from 'bun:test'
import { render, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import * as bunTest from 'bun:test'
import i18n from './i18n'

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module
let globalGroup = 'ADMIN'
const features = { notifications: true }
mockModule('./contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', name: 'Pessoa', email: 'pessoa@test.local', globalGroup, language: 'pt-BR', theme: 'light', lightShellTheme: 'petroleum' },
    features,
  }),
}))
mockModule('./contexts/AssistantContext', () => ({ useAssistant: () => ({ setPageContext: () => {} }) }))
mockModule('./hooks/useAssistantCacheInvalidation', () => ({ useAssistantCacheInvalidation: () => {} }))

const { AppShell } = await import('./components/AppShell')

const t = (key: string) => i18n.t(key, { ns: 'common' })
const tSettings = (key: string) => i18n.t(key, { ns: 'settings' })
const GRUPOS = ['settingsGroupGeneral', 'settingsGroupPeople', 'settingsGroupWorkflow', 'settingsGroupDelivery', 'integrations']

function Local() {
  const location = useLocation()
  return <output data-testid="hash">{location.hash}</output>
}

function renderShell(path = '/projects/p-1/settings#fluxo') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppShell projectId="p-1" projectName="Projeto Um" sectionLabel="Configurações" contextLabel="Configurações"><Local />conteúdo</AppShell>
    </MemoryRouter>,
  )
}

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  globalGroup = 'ADMIN'
  localStorage.removeItem('shell-sidebar-expanded')
})

describe('Sidebar — hierarquia do projeto e submenu de Configurações', () => {
  test('Board é pai visual de Configurações e Dashboard', () => {
    renderShell()
    const filhosDoBoard = document.getElementById('nav-children-board')!
    expect(filhosDoBoard).not.toBeNull()
    expect(within(filhosDoBoard).getByRole('link', { name: t('settings') })).toBeInTheDocument()
    expect(within(filhosDoBoard).getByRole('link', { name: 'Dashboard' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: t('board') })).toHaveAttribute('href', '/projects/p-1/board')
  })

  test('submenu de Configurações lista os cinco grupos, sem contadores nem busca', () => {
    renderShell()
    const grupos = document.getElementById('nav-children-settings')!
    expect(within(grupos).getAllByRole('link').map(link => link.textContent)).toEqual(GRUPOS.map(tSettings))
    expect(within(grupos).queryByRole('searchbox')).toBeNull()
    expect(grupos.querySelector('[data-settings-group-count]')).toBeNull()
  })

  test('grupo do hash fica ativo e o controle recolhe sem sair da página', async () => {
    const user = userEvent.setup()
    renderShell()
    expect(screen.getByRole('link', { name: tSettings('settingsGroupWorkflow') })).toHaveAttribute('aria-current', 'page')
    const controle = document.querySelector('button[aria-controls="nav-children-settings"]') as HTMLElement
    expect(controle).toHaveAttribute('aria-expanded', 'true')
    await user.click(controle)
    expect(document.getElementById('nav-children-settings')).toBeNull()
    expect(screen.getByTestId('hash')).toHaveTextContent('#fluxo')
    await user.click(controle)
    expect(document.getElementById('nav-children-settings')).not.toBeNull()
  })

  test('rail compacta mantém Configurações e Dashboard acessíveis', () => {
    localStorage.setItem('shell-sidebar-expanded', 'false')
    renderShell()
    expect(document.querySelector('[data-nav-item="settings"]')).not.toBeNull()
    expect(document.querySelector('[data-nav-item="dashboard"]')).not.toBeNull()
  })

  test('drawer mobile mostra os grupos e fecha ao trocar o hash', async () => {
    const user = userEvent.setup()
    renderShell('/projects/p-1/settings#geral')
    await user.click(screen.getByRole('button', { name: t('openMenu') }))
    const drawer = document.querySelector('[data-shell-mobile-drawer]') as HTMLElement
    expect(drawer).not.toBeNull()
    await user.click(within(drawer).getByRole('link', { name: tSettings('settingsGroupWorkflow') }))
    expect(document.querySelector('[data-shell-mobile-drawer]')).toBeNull()
    expect(screen.getByTestId('hash')).toHaveTextContent('#fluxo')
  })

  test('Ajuda, Admin e Conta ficam na base, nessa ordem', () => {
    renderShell()
    const bottom = document.querySelector('[data-shell-bottom-nav]') as HTMLElement
    const texto = bottom.textContent ?? ''
    expect(texto.indexOf(t('help.navLabel'))).toBeGreaterThan(-1)
    expect(texto.indexOf(t('help.navLabel'))).toBeLessThan(texto.indexOf(t('admin')))
    expect(texto.indexOf(t('admin'))).toBeLessThan(texto.indexOf(t('account')))
    const main = document.querySelector('[data-shell-main-nav]')!
    expect(main.compareDocumentPosition(bottom) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  test('usuário sem permissão de Configurações continua vendo Dashboard sob Board', () => {
    globalGroup = 'TEAM_MEMBER'
    renderShell('/projects/p-1/board')
    const filhosDoBoard = document.getElementById('nav-children-board')!
    expect(within(filhosDoBoard).queryByRole('link', { name: t('settings') })).toBeNull()
    expect(within(filhosDoBoard).getByRole('link', { name: 'Dashboard' })).toBeInTheDocument()
  })
})
