// Contrato de navegação: Ajuda, Admin e Conta ficam na parte inferior da sidebar,
// na ordem Ajuda, Admin, Conta. Admin continua restrito a ADMIN/ROOT e a central
// de ajuda abre em /help.
import { screen } from './test/setup'
import { beforeEach, describe, expect, test } from 'bun:test'
import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import * as bunTest from 'bun:test'
import i18n from './i18n'

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module
let globalGroup = 'TEAM_MEMBER'
mockModule('./contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', name: 'Pessoa', email: 'pessoa@test.local', globalGroup, language: 'pt-BR', theme: 'light', lightShellTheme: 'petroleum' },
  }),
}))
mockModule('./contexts/AssistantContext', () => ({ useAssistant: () => ({ setPageContext: () => {} }) }))
mockModule('./hooks/useAssistantCacheInvalidation', () => ({ useAssistantCacheInvalidation: () => {} }))

const { AppShell } = await import('./components/AppShell')

const t = (key: string) => i18n.t(key, { ns: 'common' })

function renderShell() {
  return render(
    <MemoryRouter>
      <AppShell sectionLabel="Board" contextLabel="Board">conteúdo</AppShell>
    </MemoryRouter>,
  )
}

function navLabels(): string[] {
  const nodes = Array.from(document.querySelectorAll('nav a, nav button')) as HTMLElement[]
  return nodes.map(node => node.textContent?.trim() ?? '').filter(label => label.length > 0)
}

const gruposInferior = () => document.querySelector('[data-shell-bottom-nav]') as HTMLElement

beforeEach(async () => { await i18n.changeLanguage('pt-BR') })

describe('Itens globais na parte inferior da sidebar', () => {
  test('Ajuda e Conta aparecem para usuário sem privilégio administrativo, sem Admin', () => {
    globalGroup = 'TEAM_MEMBER'
    renderShell()
    const labels = navLabels()
    expect(gruposInferior().textContent).toContain(t('help.navLabel'))
    expect(gruposInferior().textContent).toContain(t('account'))
    expect(gruposInferior().textContent).not.toContain(t('admin'))
    expect(labels).toContain(t('help.navLabel'))
    expect(labels).not.toContain(t('admin'))
  })

  test('abre a central de ajuda', () => {
    globalGroup = 'TEAM_MEMBER'
    renderShell()
    const links = screen.getAllByRole('link', { name: t('help.navLabel') })
    expect(links.length).toBeGreaterThan(0)
    for (const link of links) expect(link).toHaveAttribute('href', '/help')
  })

  test('ADMIN vê Ajuda, Admin e Conta nessa ordem, acima do rodapé', () => {
    globalGroup = 'ADMIN'
    renderShell()
    const labels = navLabels()
    expect(labels.indexOf(t('help.navLabel'))).toBeLessThan(labels.indexOf(t('admin')))
    expect(labels.indexOf(t('admin'))).toBeLessThan(labels.indexOf(t('account')))
    expect(labels[labels.length - 1]).toBe(t('account'))
  })

  test('ROOT vê Ajuda, Admin e Conta, com Admin antes de Conta', () => {
    globalGroup = 'ROOT'
    renderShell()
    const labels = navLabels()
    expect(labels).toContain(t('help.navLabel'))
    expect(labels.indexOf(t('admin'))).toBeLessThan(labels.indexOf(t('account')))
  })
})
