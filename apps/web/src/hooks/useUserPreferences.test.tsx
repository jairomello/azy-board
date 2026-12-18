import '../test/setup'
import { beforeEach, describe, expect, test } from 'bun:test'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import * as bunTest from 'bun:test'
import { DEFAULT_KEYBOARD_SHORTCUT_KEYS } from '@azy-board/ui-contracts'

// P2 — hook que os passos P3 (abertura do card) e P7 (atalhos) vão usar:
// devolve as preferências resolvidas (padrões + overrides) e setters que
// salvam pelo `updatePreferences` do AuthContext (PATCH /users/me).

type Usuario = Record<string, unknown>
const usuarioBase: Usuario = {
  id: 'u1', name: 'Ana Souza', email: 'ana@empresa.com', avatarUrl: null, theme: 'light',
  lightShellTheme: 'petroleum', language: 'pt-BR', autoThemeByTime: false, globalGroup: 'ADMIN',
  cardOpenMode: 'modal', keyboardShortcuts: { enabled: true, keys: { help: '/' } },
}

const api: {
  me: Usuario
  patches: Array<{ caminho: string; corpo: Record<string, unknown> }>
  respostaPatch: (corpo: Record<string, unknown>) => Promise<{ user: Usuario }>
} = { me: usuarioBase, patches: [], respostaPatch: async corpo => ({ user: { ...api.me, ...corpo } }) }

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module
mockModule('../lib/api', () => ({
  ApiError: class extends Error { status = 500 },
  isAbortError: () => false,
  api: {
    get: async () => ({ user: api.me }),
    post: async () => ({}),
    patch: (caminho: string, corpo: Record<string, unknown>) => { api.patches.push({ caminho, corpo }); return api.respostaPatch(corpo) },
  },
}))

const { AuthProvider } = await import('../contexts/AuthContext')
const { useUserPreferences } = await import('./useUserPreferences')

function wrapper({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>
}

async function renderPreferencias() {
  const hook = renderHook(() => useUserPreferences(), { wrapper })
  await waitFor(() => expect(hook.result.current.keyboardShortcuts.overrides).toEqual({ help: '/' }))
  return hook
}

beforeEach(() => {
  localStorage.clear()
  api.me = { ...usuarioBase }
  api.patches = []
  api.respostaPatch = async corpo => ({ user: { ...api.me, ...corpo } })
})

describe('useUserPreferences (P2)', () => {
  test('resolve os atalhos com padrões + overrides e expõe o modo de abertura', async () => {
    const { result } = await renderPreferencias()
    expect(result.current.cardOpenMode).toBe('modal')
    expect(result.current.keyboardShortcuts.enabled).toBe(true)
    expect(result.current.keyboardShortcuts.keys).toEqual({ ...DEFAULT_KEYBOARD_SHORTCUT_KEYS, help: '/' })
  })

  test('sem sessão ainda, devolve os padrões', () => {
    const { result } = renderHook(() => useUserPreferences(), { wrapper })
    expect(result.current.cardOpenMode).toBe('modal')
    expect(result.current.keyboardShortcuts).toEqual({ enabled: true, keys: { ...DEFAULT_KEYBOARD_SHORTCUT_KEYS }, overrides: {} })
  })

  test('setCardOpenMode salva pela API', async () => {
    const { result } = await renderPreferencias()
    await act(async () => { await result.current.setCardOpenMode('drawer') })
    expect(api.patches).toEqual([{ caminho: '/users/me', corpo: { cardOpenMode: 'drawer' } }])
    expect(result.current.cardOpenMode).toBe('drawer')
  })

  test('setKeyboardShortcutsEnabled envia o objeto completo, preservando os overrides', async () => {
    const { result } = await renderPreferencias()
    await act(async () => { await result.current.setKeyboardShortcutsEnabled(false) })
    expect(api.patches).toEqual([{ caminho: '/users/me', corpo: { keyboardShortcuts: { enabled: false, keys: { help: '/' } } } }])
    expect(result.current.keyboardShortcuts.enabled).toBe(false)
  })

  test('setShortcutKey troca a tecla de uma ação e envia só o que difere do padrão', async () => {
    const { result } = await renderPreferencias()
    await act(async () => { await result.current.setShortcutKey('create', 'N') })
    expect(api.patches).toEqual([{ caminho: '/users/me', corpo: { keyboardShortcuts: { enabled: true, keys: { help: '/', create: 'N' } } } }])
    expect(result.current.keyboardShortcuts.keys.create).toBe('N')
  })

  test('setShortcutKey com o padrão ou null volta a ação ao padrão', async () => {
    const { result } = await renderPreferencias()
    await act(async () => { await result.current.setShortcutKey('help', null) })
    expect(api.patches[api.patches.length - 1]?.corpo).toEqual({ keyboardShortcuts: { enabled: true, keys: {} } })
    expect(result.current.keyboardShortcuts.keys.help).toBe('?')
  })

  test('resetKeyboardShortcuts volta tudo ao padrão', async () => {
    api.me = { ...usuarioBase, keyboardShortcuts: { enabled: false, keys: { help: '/' } } }
    const { result } = await renderPreferencias()
    await act(async () => { await result.current.resetKeyboardShortcuts() })
    expect(api.patches).toEqual([{ caminho: '/users/me', corpo: { keyboardShortcuts: { enabled: true, keys: {} } } }])
    expect(result.current.keyboardShortcuts).toEqual({ enabled: true, keys: { ...DEFAULT_KEYBOARD_SHORTCUT_KEYS }, overrides: {} })
  })

  test('tecla em conflito ou inválida é recusada sem chamar a API', async () => {
    const { result } = await renderPreferencias()
    for (const [acao, combo] of [['create', 'F'], ['create', 'Ctrl+C'], ['move', 'x']] as const) {
      let erro: unknown = null
      await act(async () => {
        try { await result.current.setShortcutKey(acao, combo) } catch (falha) { erro = falha }
      })
      expect(erro).toBeInstanceOf(Error)
    }
    expect(api.patches).toEqual([])
    expect(result.current.keyboardShortcuts.keys.create).toBe('C')
  })

  test('falha da API volta ao valor anterior e repassa o erro ao chamador', async () => {
    api.respostaPatch = async () => { throw new Error('offline') }
    const { result } = await renderPreferencias()
    let erro: unknown = null
    await act(async () => {
      try { await result.current.setCardOpenMode('drawer') } catch (falha) { erro = falha }
    })
    expect(erro).toBeInstanceOf(Error)
    expect(result.current.cardOpenMode).toBe('modal')
  })
})
