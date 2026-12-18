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
type Pend = { corpo: Record<string, unknown>; ok: (u: Usuario) => void; bruto: (v: unknown) => void; falha: (e: Error) => void }
const st: { me: Usuario; pend: Pend[]; manual: boolean; server: Usuario } = { me: base, pend: [], manual: true, server: base }
const mockModule = (bunTest as unknown as { mock: { module: (s: string, f: () => unknown) => void } }).mock.module
mockModule('../lib/api', () => ({
  ApiError: class extends Error { status = 500 },
  isAbortError: () => false,
  api: {
    get: async () => ({ user: st.me }),
    post: async (caminho: string) => caminho === '/auth/login' ? { user: st.me } : {},
    patch: (_c: string, corpo: Record<string, unknown>) => {
      if (!st.manual) return Promise.resolve({ user: { ...st.server, ...corpo } })
      return new Promise((res, rej) => st.pend.push({ corpo, ok: u => res({ user: u }), bruto: v => res(v), falha: rej }))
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
    await waitFor(() => expect(h.result.current.cardOpenMode).toBe('modal'))
    const s1 = h.result.current.setCardOpenMode
    const k1 = h.result.current.setShortcutKey
    h.rerender()
    // Os setters não mudam nem depois de trocar o próprio modo e os atalhos.
    await act(async () => { await h.result.current.setCardOpenMode('drawer') })
    await act(async () => { await h.result.current.setShortcutKey('create', 'N') })
    expect({
      efeitosExtrasPorTrocarTema: efeitos - antes,
      setterEstavel: s1 === h.result.current.setCardOpenMode && k1 === h.result.current.setShortcutKey,
    }).toEqual({ efeitosExtrasPorTrocarTema: 0, setterEstavel: true })
  })

  test('logout volta modo e atalhos ao padrão e apaga a cópia local', async () => {
    st.me = { ...base, cardOpenMode: 'drawer', keyboardShortcuts: { enabled: false, keys: { create: 'N' } } }
    const h = renderHook(() => useAuth(), { wrapper })
    await waitFor(() => expect(h.result.current.user).not.toBeNull())
    await act(async () => { await h.result.current.logout() })
    expect({ modo: h.result.current.cardOpenMode, copia: localStorage.getItem('card-open-mode'), atalhos: localStorage.getItem('keyboard-shortcuts') })
      .toEqual({ modo: 'modal', copia: null, atalhos: null })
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
  test('fila: a segunda alteração só sai depois da primeira e é calculada sobre o confirmado', async () => {
    const h = renderHook(() => ({ p: useUserPreferences(), a: useAuth() }), { wrapper })
    await waitFor(() => expect(h.result.current.a.user).not.toBeNull())
    let p1: Promise<void> = Promise.resolve(), p2: Promise<void> = Promise.resolve()
    act(() => { p1 = h.result.current.p.setKeyboardShortcutsEnabled(false) })
    act(() => { p2 = h.result.current.p.setShortcutKey('create', 'N') })
    // Só a primeira foi enviada; a tela já mostra as duas.
    expect(st.pend.map(x => x.corpo)).toEqual([{ keyboardShortcuts: { enabled: false, keys: {} } }])
    expect(h.result.current.a.keyboardShortcuts).toEqual({ enabled: false, keys: { create: 'N' } })
    await act(async () => { st.pend[0]!.falha(new Error('timeout')); await p1.catch(() => {}) })
    // A que falhou sai na hora; a segunda é enviada sobre o confirmado (ligado).
    expect(h.result.current.a.keyboardShortcuts).toEqual({ enabled: true, keys: { create: 'N' } })
    await waitFor(() => expect(st.pend).toHaveLength(2))
    expect(st.pend[1]!.corpo).toEqual({ keyboardShortcuts: { enabled: true, keys: { create: 'N' } } })
    await act(async () => { st.pend[1]!.ok({ ...base, keyboardShortcuts: { enabled: true, keys: { create: 'N' } } }); await p2 })
    expect(h.result.current.a.keyboardShortcuts).toEqual({ enabled: true, keys: { create: 'N' } })
  })

  test('troca de tecla que falha volta na hora, mesmo com nome na fila, e não vai escondida na troca seguinte', async () => {
    const h = renderHook(() => ({ p: useUserPreferences(), a: useAuth() }), { wrapper })
    await waitFor(() => expect(h.result.current.a.user).not.toBeNull())
    let p1: Promise<void> = Promise.resolve(), pNome: Promise<void> = Promise.resolve(), p3: Promise<void> = Promise.resolve()
    act(() => { p1 = h.result.current.p.setShortcutKey('create', 'N') })
    act(() => { pNome = h.result.current.a.updateName('Ana B') })
    await act(async () => { st.pend[0]!.falha(new Error('500')); await p1.catch(() => {}) })
    expect({ atalhos: h.result.current.a.keyboardShortcuts.keys, copia: localStorage.getItem('keyboard-shortcuts') })
      .toEqual({ atalhos: {}, copia: JSON.stringify({ enabled: true, keys: {} }) })
    act(() => { p3 = h.result.current.p.setShortcutKey('move', 'K') })
    await waitFor(() => expect(st.pend).toHaveLength(2))
    await act(async () => { st.pend[1]!.ok({ ...base, name: 'Ana B' }); await pNome })
    await waitFor(() => expect(st.pend).toHaveLength(3))
    expect(st.pend[2]!.corpo).toEqual({ keyboardShortcuts: { enabled: true, keys: { move: 'K' } } })
    await act(async () => { st.pend[2]!.ok({ ...base, name: 'Ana B', keyboardShortcuts: { enabled: true, keys: { move: 'K' } } }); await p3 })
    expect(h.result.current.a.keyboardShortcuts.keys).toEqual({ move: 'K' })
  })

  test('modo e nome em seguida: o nome só sai depois do modo, e a tela termina igual ao servidor', async () => {
    const h = renderHook(() => ({ p: useUserPreferences(), a: useAuth() }), { wrapper })
    await waitFor(() => expect(h.result.current.a.user).not.toBeNull())
    let p1: Promise<void> = Promise.resolve(), p2: Promise<void> = Promise.resolve()
    act(() => { p1 = h.result.current.p.setCardOpenMode('drawer') })
    act(() => { p2 = h.result.current.a.updateName('Ana B') })
    // O servidor não tem como gravar o nome antes do modo: ele ainda não foi enviado.
    expect(st.pend).toHaveLength(1)
    await act(async () => { st.pend[0]!.ok({ ...base, cardOpenMode: 'drawer' }); await p1 })
    await waitFor(() => expect(st.pend).toHaveLength(2))
    await act(async () => { st.pend[1]!.ok({ ...base, name: 'Ana B', cardOpenMode: 'drawer' }); await p2 })
    expect({ modo: h.result.current.a.cardOpenMode, copia: localStorage.getItem('card-open-mode'), nome: h.result.current.a.user?.name })
      .toEqual({ modo: 'drawer', copia: 'drawer', nome: 'Ana B' })
  })

  test('tema e nome em seguida: user.theme termina com o tema gravado', async () => {
    const h = renderHook(() => useAuth(), { wrapper })
    await waitFor(() => expect(h.result.current.user).not.toBeNull())
    let p1: Promise<void> = Promise.resolve(), p2: Promise<void> = Promise.resolve()
    act(() => { p1 = h.result.current.updatePreferences({ theme: 'dark' }) })
    act(() => { p2 = h.result.current.updateName('Ana B') })
    await act(async () => { st.pend[0]!.ok({ ...base, theme: 'dark' }); await p1 })
    // Nome ainda na fila: o tema otimista continua valendo.
    expect(h.result.current.user?.theme).toBe('dark')
    await waitFor(() => expect(st.pend).toHaveLength(2))
    await act(async () => { st.pend[1]!.ok({ ...base, theme: 'dark', name: 'Ana B' }); await p2 })
    expect({ userTheme: h.result.current.user?.theme, localTheme: localStorage.getItem('theme') }).toEqual({ userTheme: 'dark', localTheme: 'dark' })
  })

  test('resposta do tema com atalho ainda na fila não esconde o atalho otimista', async () => {
    const h = renderHook(() => ({ p: useUserPreferences(), a: useAuth() }), { wrapper })
    await waitFor(() => expect(h.result.current.a.user).not.toBeNull())
    let p1: Promise<void> = Promise.resolve(), p2: Promise<void> = Promise.resolve()
    act(() => { p1 = h.result.current.a.updatePreferences({ theme: 'dark' }) })
    act(() => { p2 = h.result.current.p.setShortcutKey('create', 'N') })
    await act(async () => { st.pend[0]!.ok({ ...base, theme: 'dark' }); await p1 })
    expect(h.result.current.a.keyboardShortcuts.keys).toEqual({ create: 'N' })
    await waitFor(() => expect(st.pend).toHaveLength(2))
    await act(async () => { st.pend[1]!.ok({ ...base, theme: 'dark', keyboardShortcuts: { enabled: true, keys: { create: 'N' } } }); await p2 })
    expect(h.result.current.a.keyboardShortcuts.keys).toEqual({ create: 'N' })
  })

  test('modo e tema falham em sequência: modo volta ao confirmado e o tema local é mantido', async () => {
    const h = renderHook(() => ({ p: useUserPreferences(), a: useAuth() }), { wrapper })
    await waitFor(() => expect(h.result.current.a.user).not.toBeNull())
    let p1: Promise<void> = Promise.resolve(), p2: Promise<void> = Promise.resolve()
    act(() => { p1 = h.result.current.p.setCardOpenMode('drawer') })
    act(() => { p2 = h.result.current.a.updatePreferences({ theme: 'dark' }) })
    await act(async () => { st.pend[0]!.falha(new Error('timeout')); await p1.catch(() => {}) })
    expect(h.result.current.a.cardOpenMode).toBe('modal')
    await waitFor(() => expect(st.pend).toHaveLength(2))
    await act(async () => { st.pend[1]!.falha(new Error('timeout')); await p2.catch(() => {}) })
    expect({ modo: h.result.current.a.cardOpenMode, copia: localStorage.getItem('card-open-mode'), tema: localStorage.getItem('theme') })
      .toEqual({ modo: 'modal', copia: 'modal', tema: 'dark' })
  })
  test('troca enviada não leva teclas de trocas posteriores ainda na fila', async () => {
    const h = renderHook(() => ({ p: useUserPreferences(), a: useAuth() }), { wrapper })
    await waitFor(() => expect(h.result.current.a.user).not.toBeNull())
    let p1: Promise<void> = Promise.resolve(), p2: Promise<void> = Promise.resolve(), p3: Promise<void> = Promise.resolve()
    act(() => { p1 = h.result.current.p.setShortcutKey('create', 'N') })
    act(() => { p2 = h.result.current.p.setShortcutKey('move', 'K') })
    act(() => { p3 = h.result.current.p.setShortcutKey('help', '/') })
    await act(async () => { st.pend[0]!.ok({ ...base, keyboardShortcuts: { enabled: true, keys: { create: 'N' } } }); await p1 })
    await waitFor(() => expect(st.pend).toHaveLength(2))
    expect(st.pend[1]!.corpo).toEqual({ keyboardShortcuts: { enabled: true, keys: { create: 'N', move: 'K' } } })
    await act(async () => { st.pend[1]!.ok({ ...base, keyboardShortcuts: { enabled: true, keys: { create: 'N', move: 'K' } } }); await p2 })
    await waitFor(() => expect(st.pend).toHaveLength(3))
    expect(st.pend[2]!.corpo).toEqual({ keyboardShortcuts: { enabled: true, keys: { create: 'N', move: 'K', help: '/' } } })
    await act(async () => { st.pend[2]!.ok({ ...base, keyboardShortcuts: { enabled: true, keys: { create: 'N', move: 'K', help: '/' } } }); await p3 })
  })

  test('tecla inválida é recusada na hora, sem esperar a fila', async () => {
    const h = renderHook(() => ({ p: useUserPreferences(), a: useAuth() }), { wrapper })
    await waitFor(() => expect(h.result.current.a.user).not.toBeNull())
    let pNome: Promise<void> = Promise.resolve()
    act(() => { pNome = h.result.current.a.updateName('Ana B') })
    let erro: unknown = null
    // 'F' já é o padrão de filters: recusada antes de a troca de nome terminar.
    await act(async () => { await h.result.current.p.setShortcutKey('create', 'F').catch(e => { erro = e }) })
    expect((erro as Error | null)?.name).toBe('KeyboardShortcutValidationError')
    expect(st.pend).toHaveLength(1)
    await act(async () => { st.pend[0]!.ok({ ...base, name: 'Ana B' }); await pNome })
    expect(st.pend).toHaveLength(1)
  })

  test('alteração pendente da conta que saiu não reaparece depois de novo login', async () => {
    const h = renderHook(() => ({ p: useUserPreferences(), a: useAuth() }), { wrapper })
    await waitFor(() => expect(h.result.current.a.user).not.toBeNull())
    act(() => { void h.result.current.p.setCardOpenMode('drawer').catch(() => {}) })
    await act(async () => { await h.result.current.a.logout() })
    await act(async () => { await h.result.current.a.login('a@x.com', 'senha') })
    act(() => { void h.result.current.p.setShortcutKey('move', 'K').catch(() => {}) })
    // Só a troca da conta nova está pendente: o modo da conta antiga não volta.
    expect(h.result.current.a.cardOpenMode).toBe('modal')
    expect(h.result.current.a.keyboardShortcuts.keys).toEqual({ move: 'K' })
  })

  test('resposta do nome não esconde troca de modo ainda na fila', async () => {
    const h = renderHook(() => ({ p: useUserPreferences(), a: useAuth() }), { wrapper })
    await waitFor(() => expect(h.result.current.a.user).not.toBeNull())
    let pNome: Promise<void> = Promise.resolve(), p2: Promise<void> = Promise.resolve()
    act(() => { pNome = h.result.current.a.updateName('Ana B') })
    act(() => { p2 = h.result.current.p.setCardOpenMode('drawer') })
    await act(async () => { st.pend[0]!.ok({ ...base, name: 'Ana B' }); await pNome })
    expect({ modo: h.result.current.a.cardOpenMode, nome: h.result.current.a.user?.name }).toEqual({ modo: 'drawer', nome: 'Ana B' })
    await waitFor(() => expect(st.pend).toHaveLength(2))
    await act(async () => { st.pend[1]!.ok({ ...base, name: 'Ana B', cardOpenMode: 'drawer' }); await p2 })
    expect(h.result.current.a.cardOpenMode).toBe('drawer')
  })
  test('resposta sem usuário conta como falha: a fila segue e o modo volta', async () => {
    const h = renderHook(() => ({ p: useUserPreferences(), a: useAuth() }), { wrapper })
    await waitFor(() => expect(h.result.current.a.user).not.toBeNull())
    let p1: Promise<void> = Promise.resolve(), p2: Promise<void> = Promise.resolve()
    act(() => { p1 = h.result.current.p.setCardOpenMode('drawer') })
    let erro: unknown = null
    await act(async () => { st.pend[0]!.bruto(undefined); await p1.catch(e => { erro = e }) })
    expect(erro).toBeInstanceOf(Error)
    expect({ modo: h.result.current.a.cardOpenMode, copia: localStorage.getItem('card-open-mode') }).toEqual({ modo: 'modal', copia: 'modal' })
    act(() => { p2 = h.result.current.a.updateName('Ana B') })
    await waitFor(() => expect(st.pend).toHaveLength(2))
    await act(async () => { st.pend[1]!.ok({ ...base, name: 'Ana B', theme: 'dark' }); await p2 })
    // A fila esvaziou: o usuário do servidor volta a ser aplicado por inteiro.
    expect({ modo: h.result.current.a.cardOpenMode, nome: h.result.current.a.user?.name, tema: h.result.current.a.user?.theme })
      .toEqual({ modo: 'modal', nome: 'Ana B', tema: 'dark' })
  })

  test('logout com uma em voo e outra na fila; login: a nova sai na hora e as antigas não interferem', async () => {
    const h = renderHook(() => ({ p: useUserPreferences(), a: useAuth() }), { wrapper })
    await waitFor(() => expect(h.result.current.a.user).not.toBeNull())
    let p1: Promise<void> = Promise.resolve(), p2: Promise<void> = Promise.resolve()
    act(() => { p1 = h.result.current.p.setCardOpenMode('drawer') })
    act(() => { p2 = h.result.current.p.setShortcutKey('create', 'N') })
    await act(async () => { await h.result.current.a.logout() })
    st.me = { ...base, id: 'u2' }
    await act(async () => { await h.result.current.a.login('b@x.com', 'x') })
    let p3: Promise<void> = Promise.resolve(), p4: Promise<void> = Promise.resolve()
    act(() => { p3 = h.result.current.p.setShortcutKey('move', 'K') })
    act(() => { p4 = h.result.current.p.setCardOpenMode('drawer') })
    expect(st.pend.map(p => p.corpo)).toEqual([{ cardOpenMode: 'drawer' }, { keyboardShortcuts: { enabled: true, keys: { move: 'K' } } }])
    await act(async () => { st.pend[0]!.falha(new Error('x')); await p1.catch(() => {}); await p2.catch(() => {}) })
    expect({ k: h.result.current.a.keyboardShortcuts.keys, m: h.result.current.a.cardOpenMode }).toEqual({ k: { move: 'K' }, m: 'drawer' })
    await act(async () => { st.pend[1]!.ok({ ...base, id: 'u2', keyboardShortcuts: { enabled: true, keys: { move: 'K' } } }); await p3 })
    await waitFor(() => expect(st.pend).toHaveLength(3))
    await act(async () => { st.pend[2]!.ok({ ...base, id: 'u2', cardOpenMode: 'drawer', keyboardShortcuts: { enabled: true, keys: { move: 'K' } } }); await p4 })
    expect({ m: h.result.current.a.cardOpenMode, k: h.result.current.a.keyboardShortcuts.keys }).toEqual({ m: 'drawer', k: { move: 'K' } })
  })

  test('resposta do PATCH /users/me sem globalGroup não apaga o grupo do usuário', async () => {
    const h = renderHook(() => ({ p: useUserPreferences(), a: useAuth() }), { wrapper })
    await waitFor(() => expect(h.result.current.a.user).not.toBeNull())
    let p1: Promise<void> = Promise.resolve()
    act(() => { p1 = h.result.current.p.setCardOpenMode('drawer') })
    const { globalGroup: _grupo, ...semGrupo } = base
    await act(async () => { st.pend[0]!.ok({ ...semGrupo, cardOpenMode: 'drawer' }); await p1 })
    expect(h.result.current.a.user?.globalGroup).toBe('ADMIN')
  })
})
