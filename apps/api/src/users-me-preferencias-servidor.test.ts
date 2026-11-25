import { fileURLToPath } from 'node:url'

import { beforeEach, describe, expect, test } from 'bun:test'

// P2 — base das preferências do usuário no servidor (decisão Q-1): modo de
// abertura do card (`cardOpenMode`) e atalhos de teclado (`keyboardShortcuts`)
// ficam no usuário, como tema e idioma. O servidor guarda só o que difere do
// padrão e devolve os padrões para quem nunca escolheu.

process.env.DATABASE_URL = ':memory:'

const { app } = await import('./index')
const { db, sqlite } = await import('./db/index')
const { tenants, users } = await import('./db/schema')
const { hashPassword, signJwt } = await import('./services/auth')
const { generateId } = await import('./utils/id')
const { migrate } = await import('drizzle-orm/bun-sqlite/migrator')

await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })

const SENHA = 'SenhaForte!123'
const PADRAO_ATALHOS = { enabled: true, keys: {} }

type Linha = { card_open_mode: string; keyboard_shortcuts: string | null }

async function request(path: string, session: string | null, init: RequestInit = {}) {
  return app.fetch(new Request(`http://test.local/api${path}`, {
    ...init,
    headers: { ...(session ? { cookie: `session=${session}` } : {}), 'Content-Type': 'application/json', ...init.headers },
  }))
}

async function patchMe(session: string, body: unknown) {
  return request('/users/me', session, { method: 'PATCH', body: JSON.stringify(body) })
}

function linha(userId: string): Linha {
  return sqlite.query('SELECT card_open_mode, keyboard_shortcuts FROM users WHERE id = ?').get(userId) as Linha
}

// Usuário "antigo": criado sem informar nenhuma das preferências novas.
async function criarUsuarioAntigo() {
  const tenantId = generateId()
  await db.insert(tenants).values({ id: tenantId, name: 'Tenant P2', slug: `t-${tenantId}`, createdAt: new Date().toISOString() })
  const userId = generateId()
  const email = `p2-${userId}@test.local`
  await db.insert(users).values({
    id: userId, tenantId, email, passwordHash: await hashPassword(SENHA), name: 'Usuário P2',
    theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', globalGroup: 'ADMIN', createdAt: new Date().toISOString(),
  })
  return { userId, email, session: await signJwt({ sub: userId, tenantId, email, role: 'user' }) }
}

let userId: string
let email: string
let session: string

beforeEach(async () => {
  ({ userId, email, session } = await criarUsuarioAntigo())
})

describe('padrões para usuário existente (sem backfill visível)', () => {
  test('a linha fica com modal e atalhos nulos (= padrão)', () => {
    expect(linha(userId)).toEqual({ card_open_mode: 'modal', keyboard_shortcuts: null })
  })

  test('GET /auth/me devolve os padrões', async () => {
    const resposta = await request('/auth/me', session)
    expect(resposta.status).toBe(200)
    const { user } = await resposta.json() as { user: Record<string, unknown> }
    expect(user.cardOpenMode).toBe('modal')
    expect(user.keyboardShortcuts).toEqual(PADRAO_ATALHOS)
  })

  test('POST /auth/login devolve os padrões', async () => {
    const resposta = await request('/auth/login', null, { method: 'POST', body: JSON.stringify({ email, password: SENHA }) })
    expect(resposta.status).toBe(200)
    const { user } = await resposta.json() as { user: Record<string, unknown> }
    expect(user.cardOpenMode).toBe('modal')
    expect(user.keyboardShortcuts).toEqual(PADRAO_ATALHOS)
  })

  test('PATCH /users/me de outra preferência devolve as novas com padrão', async () => {
    const resposta = await patchMe(session, { theme: 'dark' })
    expect(resposta.status).toBe(200)
    const { user } = await resposta.json() as { user: Record<string, unknown> }
    expect(user.cardOpenMode).toBe('modal')
    expect(user.keyboardShortcuts).toEqual(PADRAO_ATALHOS)
  })

  test('respostas de foto de perfil também trazem as preferências (não apagam a cópia do navegador)', async () => {
    await patchMe(session, { cardOpenMode: 'drawer' })
    const resposta = await request('/users/me/avatar', session, { method: 'DELETE' })
    expect(resposta.status).toBe(200)
    const { user } = await resposta.json() as { user: Record<string, unknown> }
    expect(user.cardOpenMode).toBe('drawer')
    expect(user.keyboardShortcuts).toEqual(PADRAO_ATALHOS)
  })
})

describe('cardOpenMode', () => {
  test('aceita drawer e modal, persiste e volta no /auth/me', async () => {
    const drawer = await patchMe(session, { cardOpenMode: 'drawer' })
    expect(drawer.status).toBe(200)
    expect(((await drawer.json()) as { user: Record<string, unknown> }).user.cardOpenMode).toBe('drawer')
    expect(linha(userId).card_open_mode).toBe('drawer')
    const me = (await (await request('/auth/me', session)).json()) as { user: Record<string, unknown> }
    expect(me.user.cardOpenMode).toBe('drawer')

    const modal = await patchMe(session, { cardOpenMode: 'modal' })
    expect(modal.status).toBe(200)
    expect(linha(userId).card_open_mode).toBe('modal')
  })

  test('recusa valor fora da lista sem gravar', async () => {
    for (const valor of ['side', 'Drawer', '', null, 1, true]) {
      expect((await patchMe(session, { cardOpenMode: valor })).status).toBe(400)
    }
    expect(linha(userId).card_open_mode).toBe('modal')
  })
})

describe('keyboardShortcuts', () => {
  test('aceita, guarda só o que difere do padrão e devolve o formato salvo', async () => {
    const resposta = await patchMe(session, { keyboardShortcuts: { enabled: false, keys: { create: 'N', filters: 'F', help: '/' } } })
    expect(resposta.status).toBe(200)
    const { user } = await resposta.json() as { user: Record<string, unknown> }
    expect(user.keyboardShortcuts).toEqual({ enabled: false, keys: { create: 'N', help: '/' } })
    expect(JSON.parse(linha(userId).keyboard_shortcuts ?? 'null')).toEqual({ enabled: false, keys: { create: 'N', help: '/' } })

    const me = (await (await request('/auth/me', session)).json()) as { user: Record<string, unknown> }
    expect(me.user.keyboardShortcuts).toEqual({ enabled: false, keys: { create: 'N', help: '/' } })
  })

  test('voltar ao padrão limpa a coluna (nulo)', async () => {
    await patchMe(session, { keyboardShortcuts: { enabled: false, keys: { create: 'N' } } })
    const resposta = await patchMe(session, { keyboardShortcuts: { enabled: true, keys: { create: 'C' } } })
    expect(resposta.status).toBe(200)
    expect(linha(userId).keyboard_shortcuts).toBeNull()
    expect(((await resposta.json()) as { user: Record<string, unknown> }).user.keyboardShortcuts).toEqual(PADRAO_ATALHOS)
  })

  test('aceita cada combinação válida (letra, Shift+letra, dígito, símbolos)', async () => {
    for (const combo of ['Q', 'Shift+Q', '7', '?', '/', '.', ',']) {
      const keys = combo === '?' ? { help: '/', create: '?' } : { create: combo }
      const resposta = await patchMe(session, { keyboardShortcuts: { enabled: true, keys } })
      expect(resposta.status).toBe(200)
    }
  })

  test('aceita trocar a tecla de duas ações entre si', async () => {
    const resposta = await patchMe(session, { keyboardShortcuts: { enabled: true, keys: { create: 'F', filters: 'C' } } })
    expect(resposta.status).toBe(200)
  })

  test('recusa ação desconhecida, combinação inválida e formato errado, sem gravar', async () => {
    await patchMe(session, { keyboardShortcuts: { enabled: false, keys: { create: 'N' } } })
    const antes = linha(userId).keyboard_shortcuts
    const invalidos: unknown[] = [
      { enabled: true, keys: { apagar: 'X' } },
      { enabled: true, keys: { create: 'Ctrl+C' } },
      { enabled: true, keys: { create: 'Cmd+C' } },
      { enabled: true, keys: { create: 'Alt+C' } },
      { enabled: true, keys: { create: 'c' } },
      { enabled: true, keys: { create: 'Shift+1' } },
      { enabled: true, keys: { create: 'Enter' } },
      { enabled: true, keys: { create: 3 } },
      { enabled: true },
      { keys: {} },
      { enabled: 'sim', keys: {} },
      { enabled: true, keys: {}, extra: true },
      { enabled: true, keys: [] },
      null,
      'C',
    ]
    for (const valor of invalidos) {
      const resposta = await patchMe(session, { keyboardShortcuts: valor })
      expect(resposta.status).toBe(400)
    }
    expect(linha(userId).keyboard_shortcuts).toBe(antes)
  })

  test('recusa duas ações com a mesma tecla (entre overrides e contra um padrão)', async () => {
    const entreOverrides = await patchMe(session, { keyboardShortcuts: { enabled: true, keys: { create: 'X', move: 'X' } } })
    expect(entreOverrides.status).toBe(400)
    const contraPadrao = await patchMe(session, { keyboardShortcuts: { enabled: true, keys: { create: 'F' } } })
    expect(contraPadrao.status).toBe(400)
    const corpo = await contraPadrao.json() as { error: { code: string; details: { issues: Array<{ path: string }> } } }
    expect(corpo.error.code).toBe('INVALID_REQUEST')
    expect(corpo.error.details.issues.map(issue => issue.path)).toEqual(['keyboardShortcuts.keys.create'])
    expect(linha(userId).keyboard_shortcuts).toBeNull()
  })
})

describe('campos aceitos continuam fechados', () => {
  test('campo desconhecido continua recusado, mesmo junto das preferências novas', async () => {
    for (const corpo of [
      { cardOpenMode: 'drawer', density: 'compact' },
      { keyboardShortcuts: PADRAO_ATALHOS, shortcuts: {} },
      { cardMode: 'drawer' },
    ]) {
      expect((await patchMe(session, corpo)).status).toBe(400)
    }
    expect(linha(userId)).toEqual({ card_open_mode: 'modal', keyboard_shortcuts: null })
  })

  test('aceita as duas preferências novas junto das antigas numa só chamada', async () => {
    const resposta = await patchMe(session, { theme: 'dark', cardOpenMode: 'drawer', keyboardShortcuts: { enabled: false, keys: {} } })
    expect(resposta.status).toBe(200)
    const { user } = await resposta.json() as { user: Record<string, unknown> }
    expect(user).toMatchObject({ theme: 'dark', cardOpenMode: 'drawer', keyboardShortcuts: { enabled: false, keys: {} } })
  })

  test('sem sessão responde 401', async () => {
    expect((await request('/users/me', null, { method: 'PATCH', body: JSON.stringify({ cardOpenMode: 'drawer' }) })).status).toBe(401)
  })
})
