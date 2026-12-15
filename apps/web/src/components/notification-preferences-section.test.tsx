import { screen } from '../test/setup'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { act, fireEvent, render, waitFor } from '@testing-library/react'
import * as bunTest from 'bun:test'
import i18n from '../i18n'

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module

mockModule('./Toast', () => ({ useToast: () => ({ toast: () => {} }) }))

const { NotificationPreferencesSection } = await import('./NotificationPreferencesSection')

const response = {
  groups: [
    { id: 'cards', label: 'Cards', items: [
      { key: 'card.assigned', label: 'Card atribuído a mim', description: 'Descrição', mandatory: false, enabled: true, emailEnabled: true, emailTiming: 'IMMEDIATE' },
      { key: 'card.unassigned', label: 'Removido de um card', description: 'Descrição', mandatory: false, enabled: true, emailEnabled: true, emailTiming: 'IMMEDIATE' },
      { key: 'card.due_soon', label: 'Prazo se aproximando', description: 'Descrição', mandatory: false, enabled: true, emailEnabled: false, emailTiming: 'IMMEDIATE' },
      { key: 'card.overdue', label: 'Prazo vencido', description: 'Descrição', mandatory: false, enabled: true, emailEnabled: false, emailTiming: 'IMMEDIATE' },
      { key: 'card.followed.activity', label: 'Atividade em card seguido', description: 'Descrição', mandatory: false, enabled: true, emailEnabled: true, emailTiming: 'DIGEST' },
      { key: 'card.followed.comment', label: 'Comentário em card seguido', description: 'Descrição', mandatory: false, enabled: true, emailEnabled: true, emailTiming: 'IMMEDIATE' },
      { key: 'card.archived', label: 'Card arquivado', description: 'Descrição', mandatory: false, enabled: true, emailEnabled: false, emailTiming: 'IMMEDIATE' },
    ] },
    { id: 'mentions', label: 'Menções', items: [
      { key: 'mention.created', label: 'Menção em comentário ou descrição', description: 'Descrição', mandatory: false, enabled: true, emailEnabled: true, emailTiming: 'IMMEDIATE' },
    ] },
    { id: 'sprints', label: 'Sprints', items: [
      { key: 'sprint.started', label: 'Sprint iniciada', description: 'Descrição', mandatory: false, enabled: false, emailEnabled: false, emailTiming: 'DIGEST' },
      { key: 'sprint.finished', label: 'Sprint concluída', description: 'Descrição', mandatory: false, enabled: false, emailEnabled: false, emailTiming: 'IMMEDIATE' },
      { key: 'sprint.scope_changed', label: 'Escopo da sprint alterado', description: 'Descrição', mandatory: false, enabled: false, emailEnabled: false, emailTiming: 'DIGEST' },
    ] },
    { id: 'project', label: 'Projeto e membros', items: [
      { key: 'project.member_added', label: 'Novo membro no projeto', description: 'Descrição', mandatory: false, enabled: true, emailEnabled: false, emailTiming: 'DIGEST' },
      { key: 'project.member_removed', label: 'Membro removido do projeto', description: 'Descrição', mandatory: false, enabled: true, emailEnabled: false, emailTiming: 'IMMEDIATE' },
      { key: 'project.member_role_changed', label: 'Meu papel mudou', description: 'Descrição', mandatory: false, enabled: true, emailEnabled: true, emailTiming: 'IMMEDIATE' },
      { key: 'project.archived', label: 'Projeto arquivado', description: 'Descrição', mandatory: false, enabled: true, emailEnabled: true, emailTiming: 'IMMEDIATE' },
    ] },
  ],
  timezone: 'America/Sao_Paulo',
  retentionDays: 90,
}

const projectPage = { data: [{ projectId: 'p1', name: 'Projeto Demo', enabled: true }], page: 1, limit: 20, total: 2, hasMore: true }
const projectPage2 = { data: [{ projectId: 'p2', name: 'Projeto Dois', enabled: false }], page: 2, limit: 20, total: 2, hasMore: false }

const fetchOriginal = globalThis.fetch
let calls: Array<{ path: string; method: string }> = []

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  calls = []
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input).replace(/^\/api/, '')
    const method = (init?.method ?? 'GET').toUpperCase()
    calls.push({ path, method })
    if (path === '/notifications/preferences') return json(response)
    if (path.startsWith('/notifications/project-filters')) {
      const page = Number(new URL(String(input), 'http://test.local').searchParams.get('page') ?? '1')
      return json(page > 1 ? projectPage2 : projectPage)
    }
    return json({ error: 'not found' })
  }) as typeof fetch
})

afterEach(() => { globalThis.fetch = fetchOriginal })

describe('seção de preferências de notificação', () => {
  test('carrega a régua e salva alterações', async () => {
    render(<NotificationPreferencesSection />)
    expect(await screen.findByText('Card atribuído a mim')).toBeTruthy()
    expect(await screen.findByText('Retenção: 90 dias')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Salvar/i }))
    await waitFor(() => expect(calls.some(call => call.method === 'PUT' && call.path === '/notifications/preferences')).toBe(true))
  })

  test('sem preferências mostra os novos defaults e o resumo coerente', async () => {
    render(<NotificationPreferencesSection />)
    expect(await screen.findByText('12 de 15 no sino · 7 por e-mail')).toBeTruthy()
    expect(screen.getByText('Sprint iniciada')).toBeTruthy()
    expect(screen.getByText('Prazo se aproximando')).toBeTruthy()
  })

  test('accordion começa recolhido e só carrega projetos ao abrir', async () => {
    render(<NotificationPreferencesSection />)
    await waitFor(() => expect(calls.some(call => call.path === '/notifications/preferences')).toBe(true))
    expect(calls.some(call => call.path.startsWith('/notifications/project-filters'))).toBe(false)
    expect(screen.queryByText('Projeto Demo')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir lista de projetos' }))
    expect(await screen.findByText('Projeto Demo')).toBeTruthy()
    expect(await screen.findByText('1 de 2 habilitados')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Carregar mais' }))
    expect(await screen.findByText('Projeto Dois')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('Receber notificações de Projeto Demo'))
    await waitFor(() => expect(calls.some(call => call.method === 'PUT' && call.path === '/notifications/project-filters/p1')).toBe(true))
  })

  test('projeto removido no toggle sai da lista com aviso', async () => {
    render(<NotificationPreferencesSection />)
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir lista de projetos' }))
    await screen.findByText('Projeto Demo')
    const original = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input).replace(/^\/api/, '')
      if ((init?.method ?? 'GET').toUpperCase() === 'PUT' && path === '/notifications/project-filters/p1') {
        return new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Projeto não encontrado' } }), { status: 404, headers: { 'Content-Type': 'application/json' } })
      }
      return original(input, init)
    }) as typeof fetch
    try {
      await act(async () => { fireEvent.click(screen.getByLabelText('Receber notificações de Projeto Demo')) })
      await waitFor(() => expect(screen.queryByText('Projeto Demo')).toBeNull())
      expect(screen.getByText('Projeto não está mais disponível.')).toBeTruthy()
    } finally {
      globalThis.fetch = original
    }
  })

  test('restaurar padrões recarrega os defaults de fábrica', async () => {
    render(<NotificationPreferencesSection />)
    await screen.findByText('12 de 15 no sino · 7 por e-mail')
    fireEvent.click(screen.getByRole('button', { name: /Restaurar padrões/i }))
    await waitFor(() => expect(calls.some(call => call.method === 'DELETE' && call.path === '/notifications/preferences')).toBe(true))
    expect(await screen.findByText('12 de 15 no sino · 7 por e-mail')).toBeTruthy()
  })
})
