import { screen } from '../test/setup'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import * as bunTest from 'bun:test'
import { render, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '../i18n'
import { itemDraftKey } from '../lib/itemDraft'
import type { FullItemData } from './ItemModal'

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module
mockModule('./Toast', () => ({ useToast: () => ({ toast: () => {} }) }))

const { ItemModal } = await import('./ItemModal')

const fetchOriginal = globalThis.fetch

const ITEM: FullItemData = {
  id: 'i1', title: 'Card com comentários', status: 'NOT_STARTED', priority: 'MEDIUM', type: 'TASK',
  sequenceCode: 'T1', description: 'Descrição do card', isLeaf: true, ancestryPath: '[]',
}

interface Call { method: string; url: string; body?: Record<string, unknown> }
const calls: Call[] = []
let failCommentPost = false

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function installFetchStub() {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input)
    const method = (init?.method ?? 'GET').toUpperCase()
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : undefined
    calls.push({ method, url, ...(body ? { body } : {}) })
    if (url.includes('/tenant/attachments/enabled')) return json({ enabled: false })
    if (url.includes('/children')) return json({ data: [], total: 0 })
    if (url.includes('/checklists')) return json([])
    if (url.includes('/work-log')) return json({ data: [], total: 0 })
    if (url.includes('/audit')) return json({ data: [], total: 0 })
    if (url.includes('/comments') && method === 'GET') {
      return json({
        data: [{
          id: 'comment-1', parentId: null, authorId: 'u1', body: 'Primeiro comentário', createdAt: '2026-12-14T10:00:00.000Z',
          updatedAt: '2026-12-14T10:00:00.000Z', editedAt: null, author: { id: 'u1', name: 'Ana', avatarUrl: null },
          likesCount: 2, likedByMe: false, replyCount: 0,
        }],
        total: 1,
        page: 1,
        limit: 3,
        summary: { commentsCount: 1, repliesCount: 0, likesCount: 2 },
      })
    }
    if (url.includes('/comments') && method === 'POST') {
      if (failCommentPost) return json({ error: { code: 'ERROR', message: 'falha ao comentar' } }, 500)
      return json({
        id: 'comment-2', parentId: null, authorId: 'u1', body: String(body?.body ?? ''), createdAt: '2026-12-14T11:00:00.000Z',
        updatedAt: '2026-12-14T11:00:00.000Z', editedAt: null, author: { id: 'u1', name: 'Ana', avatarUrl: null },
        likesCount: 0, likedByMe: false,
      }, 201)
    }
    return json({})
  }) as typeof fetch
}

function renderModal(item: FullItemData = ITEM) {
  return render(
    <ItemModal
      item={item}
      projectId="p1"
      epics={[]}
      stories={[]}
      projectTags={[]}
      members={[{ userId: 'u1', name: 'Ana', email: 'ana@test.local', role: 'MEMBER' }]}
      currentUserId="u1"
      onClose={() => {}}
      onSave={async () => {}}
      onAddSubtask={async () => {}}
      onCreateTag={async () => ({ id: 't1', name: 'nova', color: '#ffffff' })}
      onEditTag={async () => {}}
      onCreateStory={async () => ({ id: 's1', title: 'nova história', epicId: 'e1' })}
    />,
  )
}

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  calls.length = 0
  failCommentPost = false
  localStorage.clear()
  installFetchStub()
})

afterEach(() => {
  globalThis.fetch = fetchOriginal
  localStorage.clear()
})

describe('ItemModal — seção de comentários', () => {
  test('exibe resumo e seção de comentários imediatamente abaixo da descrição', async () => {
    renderModal()
    const summary = await screen.findByTestId('comments-summary')
    expect(summary.textContent).toContain('1 comentário')
    expect(summary.textContent).toContain('2 curtidas')
    const descriptionHeading = screen.getByRole('heading', { name: 'Descrição' })
    expect(descriptionHeading.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(await screen.findByText('Primeiro comentário')).toBeInTheDocument()
  })

  test('publicar comentário salva na hora e não altera o rascunho da descrição', async () => {
    const key = itemDraftKey('p1', 'i1')
    const draft = { value: 'Rascunho local da descrição', base: 'Descrição do card', updatedAt: '2026-12-14T09:00:00.000Z' }
    localStorage.setItem(key, JSON.stringify(draft))
    const user = userEvent.setup()
    renderModal()
    await screen.findByTestId('comments-summary')
    const composer = screen.getByLabelText('Escrever comentário')
    await user.type(composer, 'Comentário novo')
    await user.click(screen.getByRole('button', { name: 'Enviar' }))
    await waitFor(() => expect(calls.some(call => call.method === 'POST' && call.url.includes('/comments'))).toBe(true))
    expect(calls.find(call => call.method === 'POST' && call.url.includes('/comments'))?.body).toEqual({ body: 'Comentário novo' })
    await screen.findByText('Comentário novo')
    expect(localStorage.getItem(key)).toBe(JSON.stringify(draft))
    expect(screen.queryByRole('button', { name: 'Salvar alterações' })).toBeInTheDocument()
  })

  test('card novo não exibe seção de comentários', async () => {
    renderModal({ ...ITEM, id: '__new__', description: '' })
    await waitFor(() => expect(document.querySelector('.ProseMirror')).not.toBeNull())
    expect(screen.queryByTestId('comments-summary')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Escrever comentário')).not.toBeInTheDocument()
    expect(calls.some(call => call.url.includes('/comments'))).toBe(false)
  })

  test('erro ao publicar mantém o texto digitado e informa falha', async () => {
    failCommentPost = true
    const user = userEvent.setup()
    renderModal()
    await screen.findByTestId('comments-summary')
    const composer = screen.getByLabelText('Escrever comentário')
    await user.type(composer, 'Texto preservado')
    await user.click(screen.getByRole('button', { name: 'Enviar' }))
    await waitFor(() => expect(calls.some(call => call.method === 'POST')).toBe(true))
    expect(screen.getByLabelText('Escrever comentário')).toHaveValue('Texto preservado')
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Primeiro comentário')).toBeInTheDocument()
  })
})
