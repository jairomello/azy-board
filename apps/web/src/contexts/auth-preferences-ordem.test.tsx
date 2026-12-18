import '../test/setup'
import { beforeEach, describe, expect, test } from 'bun:test'
import { act, render, renderHook, waitFor } from '@testing-library/react'
import { useEffect, type ReactNode } from 'react'
import * as bunTest from 'bun:test'

type Usuario = Record<string, unknown>
const base: Usuario = {
  id: 'u1', name: 'Ana', email: 'a@x.com', avatarUrl: null, theme: 'light',
  lightShellTheme: 'petroleum', language: 'pt-BR', autoThemeByTime: false, globalGroup: 'ADMIN',
  cardOpenMode: 'modal', keyboardShortcuts: { enabled: true, keys: {} },
}
type Pend = { corpo: Record<string, unknown>; ok: (u: Usuario) => void; falha: (e: Error) => void }
const st: { me: Usuario; pend: Pend[]; manual: boolean; server: Usuario } = { me: base, pend: [], manual: true, server: base }
const mockModule = (bunTest as unknown as { mock: { module: (s: string, f: () => unknown) => void } }).mock.module
mockModule('../lib/api', () => ({
  ApiError: class extends Error { status = 500 },
  isAbortError: () => false,
  api: {
    get: async () => ({ user: st.me }),
    post: async () => ({}),
    patch: (_c: string, corpo: Record<string, unknown>) => {
      if (!st.manual) return Promise.resolve({ user: { ...st.server, ...corpo } })
      return new Promise((res, rej) => st.pend.push({ corpo, ok: u => res({ user: u }), falha: rej }))
    },
  },
}))
const { AuthProvider, useAuth } = await import('./AuthContext')
const { useUserPreferences } = await import('../hooks/useUserPreferences')
const wrapper = ({ children }: { children: ReactNode }) => <AuthProvider>{children}</AuthProvider>

beforeEach(() => { localStorage.clear(); st.me = { ...base }; st.server = { ...base }; st.pend = []; st.manual = true })

// P2 — casos levantados na refutação: cada teste afirma o comportamento correto
// e reprovava no código anterior à correção.
describe('P2 — ordem das respostas, perfil, logout e estabilidade', () => {
  test('falha atrasada de uma alteração antiga não desfaz a mais nova, já aceita pelo servidor', async () => {
    const h = renderHook(() => ({ p: useUserPreferences(), a: useAuth() }), { wrapper })
    await waitFor(() => expect(h.result.current.a.user).not.toBeNull())
    let p1: Promise<void> = Promise.resolve(), p2: Promise<void> = Promise.resolve()
    act(() => { p1 = h.result.current.p.setKeyboardShortcutsEnabled(false) })      // req1: {false,{}}
    act(() => { p2 = h.result.current.p.setShortcutKey('create', 'N') })           // req2: {false,{create:N}}
    expect(st.pend.map(x => x.corpo)).toEqual([
      { keyboardShortcuts: { enabled: false, keys: {} } },
      { keyboardShortcuts: { enabled: false, keys: { create: 'N' } } },
    ])
    // servidor grava req2 (objeto completo) e responde; req1 cai por timeout depois
    const servidor = { ...base, keyboardShortcuts: { enabled: false, keys: { create: 'N' } } }
    await act(async () => { st.pend[1]!.ok(servidor); await p2 })
    await act(async () => { st.pend[0]!.falha(new Error('timeout')); await p1.catch(() => {}) })
    // o servidor tem {false,{create:N}}; o navegador deveria mostrar isso
    expect(h.result.current.a.keyboardShortcuts).toEqual({ enabled: false, keys: { create: 'N' } })
  })

  test('resposta do PATCH /users/me de updateName atualiza o modo exposto e a cópia', async () => {
    st.manual = false
    st.server = { ...base, cardOpenMode: 'drawer' } // mudou em outro dispositivo
    const h = renderHook(() => useAuth(), { wrapper })
    await waitFor(() => expect(h.result.current.user).not.toBeNull())
    await act(async () => { await h.result.current.updateName('Ana B') })
    expect(h.result.current.user?.cardOpenMode).toBe('drawer')
    expect({ exposto: h.result.current.cardOpenMode, copia: localStorage.getItem('card-open-mode') })
      .toEqual({ exposto: 'drawer', copia: 'drawer' })
  })

  test('duas trocas de tecla no mesmo evento: a segunda não apaga a primeira', async () => {
    st.manual = false
    const h = renderHook(() => useUserPreferences(), { wrapper })
    await waitFor(() => expect(st.me).toBeTruthy())
    await act(async () => { await new Promise(r => setTimeout(r, 10)) })
    await act(async () => {
      await Promise.all([h.result.current.setShortcutKey('create', 'N'), h.result.current.setShortcutKey('move', 'K')])
    })
    expect(h.result.current.keyboardShortcuts.overrides).toEqual({ create: 'N', move: 'K' })
  })

  test('setters mantêm a identidade e trocar o tema não recria os atalhos', async () => {
    st.manual = false
    let efeitos = 0
    function Consumidor() {
      const { keyboardShortcuts } = useUserPreferences()
      useEffect(() => { efeitos += 1 }, [keyboardShortcuts])
      return null
    }
    let auth: ReturnType<typeof useAuth> | null = null
    function Cap() { auth = useAuth(); return null }
    render(<AuthProvider><Cap /><Consumidor /></AuthProvider>)
    await waitFor(() => expect(auth!.user).not.toBeNull())
    const antes = efeitos
    await act(async () => { await auth!.updatePreferences({ theme: 'dark' }) })
    const h = renderHook(() => useUserPreferences(), { wrapper })
    const s1 = h.result.current.setCardOpenMode
    h.rerender()
    expect({ efeitosExtrasPorTrocarTema: efeitos - antes, setterEstavel: s1 === h.result.current.setCardOpenMode })
      .toEqual({ efeitosExtrasPorTrocarTema: 0, setterEstavel: true })
  })

  test('logout volta modo e atalhos ao padrão e apaga a cópia local', async () => {
    st.me = { ...base, cardOpenMode: 'drawer', keyboardShortcuts: { enabled: false, keys: { create: 'N' } } }
    const h = renderHook(() => useAuth(), { wrapper })
    await waitFor(() => expect(h.result.current.user).not.toBeNull())
    await act(async () => { await h.result.current.logout() })
    expect({ modo: h.result.current.cardOpenMode, copia: localStorage.getItem('card-open-mode'), atalhos: localStorage.getItem('keyboard-shortcuts') })
      .toEqual({ modo: 'modal', copia: null, atalhos: null })
  })

  test('resposta antiga (tema) chegando depois não apaga atalho já confirmado', async () => {
    const h = renderHook(() => ({ p: useUserPreferences(), a: useAuth() }), { wrapper })
    await waitFor(() => expect(h.result.current.a.user).not.toBeNull())
    let p1: Promise<void> = Promise.resolve(), p2: Promise<void> = Promise.resolve()
    act(() => { p1 = h.result.current.a.updatePreferences({ theme: 'dark' }) })
    act(() => { p2 = h.result.current.p.setShortcutKey('create', 'N') })
    await act(async () => { st.pend[1]!.ok({ ...base, theme: 'dark', keyboardShortcuts: { enabled: true, keys: { create: 'N' } } }); await p2 })
    await act(async () => { st.pend[0]!.ok({ ...base, theme: 'dark' }); await p1 })
    expect(h.result.current.a.keyboardShortcuts.keys).toEqual({ create: 'N' })
  })
  test('troca de tema mais nova falha com troca de modo ainda pendente: vale a resposta do modo', async () => {
    const h = renderHook(() => ({ p: useUserPreferences(), a: useAuth() }), { wrapper })
    await waitFor(() => expect(h.result.current.a.user).not.toBeNull())
    let p1: Promise<void> = Promise.resolve(), p2: Promise<void> = Promise.resolve()
    act(() => { p1 = h.result.current.p.setCardOpenMode('drawer') })
    act(() => { p2 = h.result.current.a.updatePreferences({ theme: 'dark' }) })
    await act(async () => { st.pend[1]!.falha(new Error('timeout')); await p2.catch(() => {}) })
    // A troca de modo segue pendente: nada volta ainda.
    expect(h.result.current.a.cardOpenMode).toBe('drawer')
    await act(async () => { st.pend[0]!.ok({ ...base, cardOpenMode: 'drawer' }); await p1 })
    expect({ modo: h.result.current.a.cardOpenMode, copia: localStorage.getItem('card-open-mode') }).toEqual({ modo: 'drawer', copia: 'drawer' })
  })

  test('as duas falham: modo volta ao último valor confirmado', async () => {
    const h = renderHook(() => ({ p: useUserPreferences(), a: useAuth() }), { wrapper })
    await waitFor(() => expect(h.result.current.a.user).not.toBeNull())
    let p1: Promise<void> = Promise.resolve(), p2: Promise<void> = Promise.resolve()
    act(() => { p1 = h.result.current.p.setCardOpenMode('drawer') })
    act(() => { p2 = h.result.current.a.updatePreferences({ theme: 'dark' }) })
    await act(async () => { st.pend[1]!.falha(new Error('timeout')); await p2.catch(() => {}) })
    await act(async () => { st.pend[0]!.falha(new Error('timeout')); await p1.catch(() => {}) })
    expect({ modo: h.result.current.a.cardOpenMode, copia: localStorage.getItem('card-open-mode') }).toEqual({ modo: 'modal', copia: 'modal' })
  })

  test('resposta que chega depois do logout não reaplica as preferências da conta que saiu', async () => {
    const h = renderHook(() => ({ p: useUserPreferences(), a: useAuth() }), { wrapper })
    await waitFor(() => expect(h.result.current.a.user).not.toBeNull())
    let p1: Promise<void> = Promise.resolve()
    act(() => { p1 = h.result.current.p.setCardOpenMode('drawer') })
    await act(async () => { await h.result.current.a.logout() })
    await act(async () => { st.pend[0]!.ok({ ...base, cardOpenMode: 'drawer' }); await p1 })
    expect({ modo: h.result.current.a.cardOpenMode, copia: localStorage.getItem('card-open-mode') }).toEqual({ modo: 'modal', copia: null })
  })
})
