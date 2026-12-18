import { screen } from '../test/setup'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { act, render, waitFor } from '@testing-library/react'
import * as bunTest from 'bun:test'
import i18n from '../i18n'

// P2 — base das preferências do usuário no servidor (decisão Q-1). O modo de
// abertura do card e os atalhos de teclado seguem o mesmo caminho do tema e do
// idioma: vêm do servidor, ficam com cópia no navegador ('card-open-mode' e
// 'keyboard-shortcuts') para abrir rápido, e o AuthContext expõe os dois com
// padrão enquanto a API não respondeu. A atualização é otimista, reaplica a
// resposta do servidor e, se o servidor recusar, volta ao valor anterior.

type Usuario = Record<string, unknown>
const usuarioBase: Usuario = {
  id: 'u1', name: 'Ana Souza', email: 'ana@empresa.com', avatarUrl: null, theme: 'light',
  lightShellTheme: 'petroleum', language: 'pt-BR', autoThemeByTime: false, globalGroup: 'ADMIN',
  cardOpenMode: 'modal', keyboardShortcuts: { enabled: true, keys: {} },
}

const api: {
  me: () => Promise<{ user: Usuario }>
  patches: Array<{ caminho: string; corpo: unknown }>
  respostaPatch: (corpo: Record<string, unknown>) => Promise<{ user: Usuario }>
} = {
  me: async () => ({ user: usuarioBase }),
  patches: [],
  respostaPatch: async corpo => ({ user: { ...usuarioBase, ...corpo } }),
}

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module
mockModule('../lib/api', () => ({
  ApiError: class extends Error { status = 500 },
  isAbortError: () => false,
  api: {
    get: () => api.me(),
    post: async () => ({}),
    patch: (caminho: string, corpo: Record<string, unknown>) => { api.patches.push({ caminho, corpo }); return api.respostaPatch(corpo) },
  },
}))

const { AuthProvider, useAuth } = await import('./AuthContext')

let contexto: ReturnType<typeof useAuth> | null = null
function Captura() {
  contexto = useAuth()
  return (
    <>
      <span data-testid="sessao">{contexto.user ? 'com sessão' : 'sem sessão'}</span>
      <span data-testid="modo">{contexto.cardOpenMode}</span>
      <span data-testid="atalhos">{JSON.stringify(contexto.keyboardShortcuts)}</span>
    </>
  )
}

async function renderProvider() {
  render(<AuthProvider><Captura /></AuthProvider>)
  await waitFor(() => expect(screen.getByTestId('sessao').textContent).toBe('com sessão'))
}

function copiaLocal() {
  const atalhos = localStorage.getItem('keyboard-shortcuts')
  return { modo: localStorage.getItem('card-open-mode'), atalhos: atalhos === null ? null : JSON.parse(atalhos) }
}

beforeEach(async () => {
  localStorage.clear()
  api.me = async () => ({ user: { ...usuarioBase } })
  api.patches = []
  api.respostaPatch = async corpo => ({ user: { ...usuarioBase, ...corpo } })
  contexto = null
  await i18n.changeLanguage('pt-BR')
})

afterEach(async () => {
  localStorage.clear()
  document.documentElement.classList.remove('dark')
  delete document.documentElement.dataset.lightShellTheme
  await i18n.changeLanguage('pt-BR')
})

describe('AuthContext — modo de abertura do card e atalhos (P2)', () => {
  test('ao carregar a sessão grava a cópia local das duas preferências', async () => {
    api.me = async () => ({ user: { ...usuarioBase, cardOpenMode: 'drawer', keyboardShortcuts: { enabled: false, keys: { create: 'N' } } } })
    await renderProvider()
    expect(copiaLocal()).toEqual({ modo: 'drawer', atalhos: { enabled: false, keys: { create: 'N' } } })
    expect(contexto!.cardOpenMode).toBe('drawer')
    expect(contexto!.keyboardShortcuts).toEqual({ enabled: false, keys: { create: 'N' } })
    expect(contexto!.user?.cardOpenMode).toBe('drawer')
  })

  test('enquanto a API não respondeu, expõe os padrões', () => {
    api.me = () => new Promise(() => {})
    render(<AuthProvider><Captura /></AuthProvider>)
    expect(screen.getByTestId('modo').textContent).toBe('modal')
    expect(JSON.parse(screen.getByTestId('atalhos').textContent ?? 'null')).toEqual({ enabled: true, keys: {} })
  })

  test('enquanto a API não respondeu, usa a cópia local válida para abrir rápido', () => {
    localStorage.setItem('card-open-mode', 'drawer')
    localStorage.setItem('keyboard-shortcuts', JSON.stringify({ enabled: false, keys: { help: '/' } }))
    api.me = () => new Promise(() => {})
    render(<AuthProvider><Captura /></AuthProvider>)
    expect(screen.getByTestId('modo').textContent).toBe('drawer')
    expect(JSON.parse(screen.getByTestId('atalhos').textContent ?? 'null')).toEqual({ enabled: false, keys: { help: '/' } })
  })

  test('cópia local corrompida cai nos padrões sem quebrar', () => {
    localStorage.setItem('card-open-mode', 'lateral')
    localStorage.setItem('keyboard-shortcuts', '{quebrado')
    api.me = () => new Promise(() => {})
    render(<AuthProvider><Captura /></AuthProvider>)
    expect(screen.getByTestId('modo').textContent).toBe('modal')
    expect(JSON.parse(screen.getByTestId('atalhos').textContent ?? 'null')).toEqual({ enabled: true, keys: {} })
  })

  test('servidor sem os campos (ou com valores inválidos) vira padrão e grava a cópia padrão', async () => {
    const { cardOpenMode: _modo, keyboardShortcuts: _atalhos, ...semCampos } = usuarioBase
    localStorage.setItem('card-open-mode', 'drawer')
    api.me = async () => ({ user: { ...semCampos } })
    await renderProvider()
    expect(contexto!.cardOpenMode).toBe('modal')
    expect(contexto!.keyboardShortcuts).toEqual({ enabled: true, keys: {} })
    expect(copiaLocal()).toEqual({ modo: 'modal', atalhos: { enabled: true, keys: {} } })
  })

  test('valores inválidos vindos do servidor são saneados', async () => {
    api.me = async () => ({ user: { ...usuarioBase, cardOpenMode: 'lateral', keyboardShortcuts: { enabled: true, keys: { create: 'Ctrl+C', move: 'K' } } } })
    await renderProvider()
    expect(contexto!.cardOpenMode).toBe('modal')
    expect(contexto!.keyboardShortcuts).toEqual({ enabled: true, keys: { move: 'K' } })
  })

  test('localStorage indisponível não impede aplicar as preferências', async () => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (chave: string, valor: string) {
      if (chave === 'card-open-mode' || chave === 'keyboard-shortcuts') throw new Error('QuotaExceededError')
      return original.call(this, chave, valor)
    }
    try {
      api.me = async () => ({ user: { ...usuarioBase, cardOpenMode: 'drawer' } })
      await renderProvider()
      expect(contexto!.cardOpenMode).toBe('drawer')
    } finally {
      Storage.prototype.setItem = original
    }
  })

  test('updatePreferences é otimista e reaplica a resposta do servidor', async () => {
    let liberar: (valor: { user: Usuario }) => void = () => {}
    api.respostaPatch = () => new Promise(resolve => { liberar = resolve })
    await renderProvider()

    let pendente: Promise<void> = Promise.resolve()
    const atalhos = { enabled: false, keys: { create: 'N' } }
    act(() => { pendente = contexto!.updatePreferences({ cardOpenMode: 'drawer', keyboardShortcuts: atalhos }) })

    expect(api.patches).toEqual([{ caminho: '/users/me', corpo: { cardOpenMode: 'drawer', keyboardShortcuts: atalhos } }])
    expect(copiaLocal()).toEqual({ modo: 'drawer', atalhos })
    await waitFor(() => expect(screen.getByTestId('modo').textContent).toBe('drawer'))
    expect(JSON.parse(screen.getByTestId('atalhos').textContent ?? 'null')).toEqual(atalhos)

    // O servidor normaliza (guarda só o que difere do padrão) e a resposta prevalece.
    await act(async () => {
      liberar({ user: { ...usuarioBase, cardOpenMode: 'drawer', keyboardShortcuts: { enabled: false, keys: {} } } })
      await pendente
    })
    expect(copiaLocal()).toEqual({ modo: 'drawer', atalhos: { enabled: false, keys: {} } })
    expect(contexto!.keyboardShortcuts).toEqual({ enabled: false, keys: {} })
    expect(contexto!.user?.keyboardShortcuts).toEqual({ enabled: false, keys: {} })
  })

  test('falha da API volta o modo de abertura e os atalhos ao valor anterior e repassa o erro', async () => {
    api.me = async () => ({ user: { ...usuarioBase, keyboardShortcuts: { enabled: true, keys: { help: '/' } } } })
    api.respostaPatch = async () => { throw new Error('400') }
    await renderProvider()

    let erro: unknown = null
    await act(async () => {
      try {
        await contexto!.updatePreferences({ cardOpenMode: 'drawer', keyboardShortcuts: { enabled: false, keys: {} } })
      } catch (falha) {
        erro = falha
      }
    })
    expect(erro).toBeInstanceOf(Error)
    expect(api.patches).toHaveLength(1)
    expect(contexto!.cardOpenMode).toBe('modal')
    expect(contexto!.keyboardShortcuts).toEqual({ enabled: true, keys: { help: '/' } })
    expect(contexto!.user?.cardOpenMode).toBe('modal')
    expect(contexto!.user?.keyboardShortcuts).toEqual({ enabled: true, keys: { help: '/' } })
    expect(copiaLocal()).toEqual({ modo: 'modal', atalhos: { enabled: true, keys: { help: '/' } } })
  })

  test('falha da API ao salvar o tema mantém o comportamento de hoje (preferência local mantida)', async () => {
    api.respostaPatch = async () => { throw new Error('offline') }
    await renderProvider()
    await act(async () => {
      await contexto!.updatePreferences({ theme: 'dark' }).catch(() => {})
    })
    expect(localStorage.getItem('theme')).toBe('dark')
    expect(contexto!.user?.theme).toBe('dark')
  })
})
