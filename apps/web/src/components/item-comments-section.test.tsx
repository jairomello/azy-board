import { screen } from '../test/setup'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { render, waitFor, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '../i18n'
import { ItemCommentsSection } from './ItemCommentsSection'

interface CommentAuthor { id: string; name: string; avatarUrl: string | null }
interface CommentItem {
  id: string; parentId: string | null; authorId: string; body: string; createdAt: string; updatedAt: string;
  editedAt: string | null; author: CommentAuthor | null; likesCount: number; likedByMe: boolean
}
interface CommentThread extends CommentItem { replyCount: number }
interface Call { method: string; path: string; search: string; body?: Record<string, unknown> }

const AUTHOR: CommentAuthor = { id: 'u1', name: 'Ana Autora', avatarUrl: null }
const BRUNO: CommentAuthor = { id: 'u2', name: 'Bruno Outro', avatarUrl: null }
const MEMBERS = [
  { userId: 'u1', name: 'Ana Autora', email: 'ana@test.local', role: 'MEMBER' },
  { userId: 'u2', name: 'Bruno Outro', email: 'bruno@test.local', role: 'MEMBER' },
  { userId: 'u3', name: 'Carla Silva', email: 'carla@test.local', role: 'MEMBER' },
]

const fetchOriginal = globalThis.fetch
const calls: Call[] = []
let roots: CommentThread[] = []
let replies: Record<string, CommentItem[]> = {}
let nextId = 1
let failNextLike = false
let failReplies = false
let failLoad = false

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function makeComment(id: string, body: string, author: CommentAuthor, patch: Partial<CommentItem> = {}): CommentItem {
  const now = new Date().toISOString()
  return {
    id, parentId: null, authorId: author.id, body, createdAt: now, updatedAt: now, editedAt: null,
    author, likesCount: 0, likedByMe: false, ...patch,
  }
}

function summary() {
  const all = [...roots, ...Object.values(replies).flat()]
  return {
    commentsCount: all.length,
    repliesCount: Object.values(replies).flat().length,
    likesCount: all.reduce((total, comment) => total + comment.likesCount, 0),
  }
}

function findComment(id: string): { comment: CommentItem; rootId: string | null } | null {
  const root = roots.find(item => item.id === id)
  if (root) return { comment: root, rootId: root.id }
  for (const [rootId, list] of Object.entries(replies)) {
    const reply = list.find(item => item.id === id)
    if (reply) return { comment: reply, rootId }
  }
  return null
}

function seedFixture() {
  roots = []
  replies = {}
  nextId = 1
  failNextLike = false
  failReplies = false
  failLoad = false
  const longText = 'Comentário longo '.repeat(20)
  const r1 = { ...makeComment('r1', 'Comentário 1', AUTHOR, { likesCount: 2 }), replyCount: 2 }
  const r2 = { ...makeComment('r2', longText, BRUNO, { likesCount: 1 }), replyCount: 0 }
  const r3 = { ...makeComment('r3', 'Curto', AUTHOR, { likesCount: 2 }), replyCount: 0 }
  const r4 = { ...makeComment('r4', 'Quarto comentário', BRUNO), replyCount: 0 }
  const r5 = { ...makeComment('r5', 'Quinto comentário', AUTHOR), replyCount: 0 }
  roots = [r1, r2, r3, r4, r5]
  replies = {
    r1: [
      makeComment('r1-reply-1', 'Resposta 1', BRUNO, { parentId: 'r1' }),
      makeComment('r1-reply-2', 'Resposta 2', AUTHOR, { parentId: 'r1' }),
    ],
  }
}

function installFetchStub() {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://test.local')
    const path = url.pathname.replace(/^\/api/, '')
    const method = (init?.method ?? 'GET').toUpperCase()
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : undefined
    calls.push({ method, path, search: url.search, ...(body ? { body } : {}) })
    const base = '/projects/p1/items/i1/comments'
    if (path === base && method === 'GET') {
      if (failLoad) return json({ error: { code: 'ERROR', message: 'falha' } }, 500)
      const page = Number(url.searchParams.get('page') ?? 1)
      const limit = Number(url.searchParams.get('limit') ?? 20)
      const start = (page - 1) * limit
      return json({ data: roots.slice(start, start + limit), total: roots.length, page, limit, summary: summary() })
    }
    if (path === base && method === 'POST') {
      const text = String(body?.body ?? '')
      if (body?.parentId) {
        const rootId = String(body.parentId)
        const root = roots.find(item => item.id === rootId) ?? roots.find(item => replies[item.id]?.some(reply => reply.id === rootId))
        if (!root) return json({ error: { code: 'NOT_FOUND', message: 'pai não encontrado' } }, 404)
        const created = makeComment(`reply-${nextId++}`, text, AUTHOR, { parentId: root.id })
        replies[root.id] = [...(replies[root.id] ?? []), created]
        root.replyCount = replies[root.id]!.length
        return json(created, 201)
      }
      const created = makeComment(`c-${nextId++}`, text, AUTHOR)
      roots = [{ ...created, replyCount: 0 }, ...roots]
      return json(created, 201)
    }
    const repliesMatch = /^\/projects\/p1\/items\/i1\/comments\/([^/]+)\/replies$/.exec(path)
    if (repliesMatch && method === 'GET') {
      if (failReplies) return json({ error: { code: 'ERROR', message: 'falha' } }, 500)
      const rootId = repliesMatch[1]!
      const list = replies[rootId] ?? []
      return json({ data: list, total: list.length, page: 1, limit: 20 })
    }
    const likeMatch = /^\/projects\/p1\/items\/i1\/comments\/([^/]+)\/like$/.exec(path)
    if (likeMatch && (method === 'PUT' || method === 'DELETE')) {
      const found = findComment(likeMatch[1]!)
      if (!found) return json({ error: { code: 'NOT_FOUND', message: 'não encontrado' } }, 404)
      if (method === 'PUT' && failNextLike) {
        failNextLike = false
        return json({ error: { code: 'ERROR', message: 'falha' } }, 500)
      }
      const liked = method === 'PUT'
      if (liked !== found.comment.likedByMe) {
        found.comment.likesCount += liked ? 1 : -1
        found.comment.likedByMe = liked
      }
      return json({ commentId: found.comment.id, likesCount: found.comment.likesCount, likedByMe: found.comment.likedByMe })
    }
    const idMatch = /^\/projects\/p1\/items\/i1\/comments\/([^/]+)$/.exec(path)
    if (idMatch && method === 'PATCH') {
      const found = findComment(idMatch[1]!)
      if (!found) return json({ error: { code: 'NOT_FOUND', message: 'não encontrado' } }, 404)
      found.comment.body = String(body?.body ?? '')
      found.comment.editedAt = new Date().toISOString()
      found.comment.updatedAt = found.comment.editedAt
      return json(found.comment)
    }
    if (idMatch && method === 'DELETE') {
      const found = findComment(idMatch[1]!)
      if (!found) return json({ error: { code: 'NOT_FOUND', message: 'não encontrado' } }, 404)
      if (found.rootId && found.comment.parentId !== null) {
        replies[found.rootId] = (replies[found.rootId] ?? []).filter(reply => reply.id !== found.comment.id)
        const root = roots.find(item => item.id === found.rootId)
        if (root) root.replyCount = replies[found.rootId]!.length
      } else {
        roots = roots.filter(item => item.id !== found.comment.id)
        delete replies[found.comment.id]
      }
      return new Response(null, { status: 204 })
    }
    return json({ error: { code: 'NOT_FOUND', message: `rota não mockada: ${method} ${path}` } }, 404)
  }) as typeof fetch
}

function renderSection(overrides: Partial<React.ComponentProps<typeof ItemCommentsSection>> = {}) {
  return render(
    <ItemCommentsSection
      projectId="p1"
      itemId="i1"
      members={MEMBERS}
      currentUserId="u1"
      currentUserRole="MEMBER"
      {...overrides}
    />,
  )
}

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  calls.length = 0
  seedFixture()
  installFetchStub()
})

afterEach(() => {
  globalThis.fetch = fetchOriginal
})

describe('ItemCommentsSection — carga, resumo e compactação', () => {
  test('carrega no máximo 3 raízes com limit=3, exibe o resumo total e pagina sob demanda', async () => {
    renderSection()
    await waitFor(() => expect(screen.getByText('Comentário 1')).toBeInTheDocument())
    expect(calls.find(call => call.method === 'GET' && call.path.endsWith('/comments'))?.search).toBe('?page=1&limit=3')
    const summaryElement = screen.getByTestId('comments-summary')
    expect(summaryElement.textContent).toContain('7 comentários')
    expect(summaryElement.textContent).toContain('2 respostas')
    expect(summaryElement.textContent).toContain('5 curtidas')
    expect(screen.queryByText('Quarto comentário')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ampliar área de comentários' })).not.toBeInTheDocument()

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Ver mais comentários' }))
    await waitFor(() => expect(screen.getByText('Quarto comentário')).toBeInTheDocument())
    expect(calls.some(call => call.method === 'GET' && call.search === '?page=2&limit=3')).toBe(true)
    await screen.findByRole('button', { name: 'Ampliar área de comentários' })
    await user.click(screen.getByRole('button', { name: 'Ampliar área de comentários' }))
    expect(screen.getByRole('button', { name: 'Recolher área de comentários' })).toBeInTheDocument()
    expect(screen.getByTestId('comments-compact-area').className).not.toContain('max-h-[320px]')
    await user.click(screen.getByRole('button', { name: 'Recolher área de comentários' }))
    expect(screen.getByTestId('comments-compact-area').className).toContain('max-h-[320px]')
  })

  test('respostas ficam fechadas e só são buscadas ao expandir; erro permite tentar novamente', async () => {
    const { unmount } = renderSection()
    await screen.findByText('Comentário 1')
    const article = screen.getByTestId('comment-r1')
    expect(within(article).queryByText('Resposta 1')).not.toBeInTheDocument()
    expect(calls.some(call => call.path.endsWith('/replies') && call.method === 'GET')).toBe(false)
    const user = userEvent.setup()
    await user.click(within(article).getByRole('button', { name: 'Ver 2 respostas' }))
    await within(article).findByText('Resposta 1')
    expect(within(article).getByText('Resposta 2')).toBeInTheDocument()
    expect(calls.some(call => call.path.endsWith('/r1/replies') && call.method === 'GET')).toBe(true)
    await user.click(within(article).getByRole('button', { name: 'Ocultar respostas' }))
    expect(within(article).queryByText('Resposta 1')).not.toBeInTheDocument()
    unmount()

    // Recarrega com falha na primeira abertura de respostas
    failReplies = true
    renderSection()
    const article2 = await screen.findByTestId('comment-r1')
    await within(article2).findByText('Comentário 1')
    await user.click(within(article2).getByRole('button', { name: 'Ver 2 respostas' }))
    await within(article2).findByText('Não foi possível carregar as respostas.')
    failReplies = false
    await user.click(within(article2).getByRole('button', { name: 'Tentar novamente' }))
    await within(article2).findByText('Resposta 1')
  })

  test('comentário longo é truncado com Ver mais/Ver menos e comentário curto não mostra a ação', async () => {
    renderSection()
    await screen.findByText('Comentário 1')
    const user = userEvent.setup()
    const longArticle = screen.getByTestId('comment-r2')
    await within(longArticle).findByRole('button', { name: 'Ver mais deste comentário' })
    await user.click(within(longArticle).getByRole('button', { name: 'Ver mais deste comentário' }))
    expect(within(longArticle).getByRole('button', { name: 'Ver menos deste comentário' })).toBeInTheDocument()
    const shortArticle = screen.getByTestId('comment-r3')
    expect(within(shortArticle).queryByRole('button', { name: /Ver mais deste comentário/ })).not.toBeInTheDocument()
  })
})

describe('ItemCommentsSection — interações e permissões', () => {
  test('compositor filtra menções, exclui o autor, insere chip e envia token canônico', async () => {
    renderSection()
    await screen.findByText('Comentário 1')
    const user = userEvent.setup()
    const textarea = screen.getByLabelText('Escrever comentário')
    await user.type(textarea, 'Oi @')
    const listbox = await screen.findByRole('listbox', { name: 'Membros do projeto' })
    expect(within(listbox).getByRole('option', { name: /Bruno Outro/ })).toBeInTheDocument()
    expect(within(listbox).getByRole('option', { name: /Carla Silva/ })).toBeInTheDocument()
    expect(within(listbox).queryByRole('option', { name: /Ana Autora/ })).not.toBeInTheDocument()
    await user.type(textarea, 'Bru')
    expect(within(listbox).getAllByRole('option')).toHaveLength(1)
    await user.click(within(listbox).getByRole('option', { name: /Bruno Outro/ }))
    expect(within(screen.getByLabelText('Menções selecionadas')).getByText('@Bruno Outro')).toBeInTheDocument()
    await user.type(textarea, 'tudo bem?')
    await user.click(screen.getByRole('button', { name: 'Enviar' }))
    await waitFor(() => expect(calls.some(call => call.method === 'POST')).toBe(true))
    const post = calls.find(call => call.method === 'POST')!
    expect(post.body).toEqual({ body: 'Oi @[Bruno Outro](mention:u2) tudo bem?' })
    await waitFor(() => expect(screen.getByTestId('comments-summary').textContent).toContain('8 comentários'))
    expect(document.body.textContent).toContain('Oi @Bruno Outro tudo bem?')
  })

  test('responde a um card abrindo o thread e atualizando o resumo; Ctrl+Enter envia', async () => {
    renderSection()
    await screen.findByText('Comentário 1')
    const user = userEvent.setup()
    const article = screen.getByTestId('comment-r3')
    await user.click(within(article).getByRole('button', { name: 'Responder' }))
    const textarea = within(article).getByLabelText('Escrever comentário')
    expect(textarea).toHaveAttribute('placeholder', 'Responder a Ana Autora...')
    await user.type(textarea, 'Minha resposta')
    fireEvent.keyDown(textarea, { key: 'Enter', ctrlKey: true })
    await waitFor(() => expect(calls.some(call => call.method === 'POST')).toBe(true))
    expect(calls.find(call => call.method === 'POST')?.body).toEqual({ body: 'Minha resposta', parentId: 'r3' })
    await within(article).findByText('Minha resposta')
    expect(within(article).getByRole('button', { name: 'Ocultar respostas' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('comments-summary').textContent).toContain('8 comentários'))
    expect(screen.getByTestId('comments-summary').textContent).toContain('3 respostas')
  })

  test('curtida é otimista e reverte em erro; edita e exclui com permissão do autor', async () => {
    renderSection()
    await screen.findByText('Comentário 1')
    const user = userEvent.setup()
    const article = screen.getByTestId('comment-r3')
    const likeButton = within(article).getByRole('button', { name: 'Curtir comentário' })
    failNextLike = true
    await user.click(likeButton)
    await waitFor(() => expect(calls.some(call => call.method === 'PUT' && call.path.endsWith('/r3/like'))).toBe(true))
    await waitFor(() => expect(within(article).getByRole('button', { name: 'Curtir comentário' }).textContent).toBe('2'))
    await user.click(within(article).getByRole('button', { name: 'Curtir comentário' }))
    await waitFor(() => expect(within(article).getByRole('button', { name: 'Curtir comentário' }).textContent).toBe('3'))
    expect(screen.getByTestId('comments-summary').textContent).toContain('6 curtidas')

    await user.click(within(article).getByRole('button', { name: 'Editar' }))
    const editArea = within(article).getByLabelText('Escrever comentário')
    await user.clear(editArea)
    await user.type(editArea, 'Editado')
    await user.click(within(article).getByRole('button', { name: 'Salvar' }))
    await within(article).findByText('Editado')
    expect(within(article).getByText(/editado/)).toBeInTheDocument()
    expect(calls.find(call => call.method === 'PATCH')?.body).toEqual({ body: 'Editado' })

    const confirmOriginal = globalThis.confirm
    globalThis.confirm = () => true
    try {
      await user.click(within(article).getByRole('button', { name: 'Excluir' }))
      await waitFor(() => expect(screen.queryByTestId('comment-r3')).not.toBeInTheDocument())
      await waitFor(() => expect(calls.some(call => call.method === 'GET' && call.search === '?page=1&limit=1')).toBe(true))
    } finally {
      globalThis.confirm = confirmOriginal
    }
  })

  test('VIEWER e card arquivado não recebem compositor nem ações de escrita, mas leem contagens', async () => {
    const { unmount } = renderSection({ currentUserRole: 'VIEWER' })
    await screen.findByText('Comentário 1')
    expect(screen.queryByLabelText('Escrever comentário')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Curtir comentário' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Responder' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Excluir' })).not.toBeInTheDocument()
    expect(screen.getAllByLabelText('2 curtidas').length).toBeGreaterThan(0)
    unmount()

    renderSection({ archived: true })
    await screen.findByText('Comentário 1')
    expect(screen.getByText('Card arquivado — somente leitura')).toBeInTheDocument()
    expect(screen.queryByLabelText('Escrever comentário')).not.toBeInTheDocument()
  })

  test('estado vazio e erro de carga com tentar novamente', async () => {
    roots = []
    replies = {}
    const { unmount } = renderSection()
    await screen.findByText('Nenhum comentário ainda. Inicie a conversa.')
    expect(screen.getByTestId('comments-summary').textContent).toContain('0 comentários')
    unmount()

    failLoad = true
    renderSection()
    await screen.findByText('Não foi possível carregar os comentários.')
    failLoad = false
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    await screen.findByText('Nenhum comentário ainda. Inicie a conversa.')
  })

  test('troca de idioma traduz a interface sem alterar o conteúdo do usuário', async () => {
    renderSection()
    await screen.findByText('Comentário 1')
    await i18n.changeLanguage('en')
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Comments' })).toBeInTheDocument())
    expect(screen.getByText('Comentário 1')).toBeInTheDocument()
    expect(screen.getByTestId('comments-summary').textContent).toContain('7 comments')
  })
})
