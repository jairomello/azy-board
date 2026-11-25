import { screen } from '../test/setup'
import { expect, test } from 'bun:test'
import { act, render, waitFor } from '@testing-library/react'
import * as bunTest from 'bun:test'
import i18n, { LAZY_LANGUAGES } from '../i18n'

// PB2 (card T88) — o login não espera o idioma da conta. Se o chunk do idioma
// for de um deploy anterior, a recuperação de build obsoleto recarrega a página;
// esperar o idioma dentro do login fazia a recarga acontecer ainda em /login e a
// pessoa voltava ao formulário vazio com a sessão válida (refutação do PB2).

const usuario = {
  id: 'u1', name: 'Ana', email: 'ana@empresa.com', avatarUrl: null, theme: 'light',
  lightShellTheme: 'petroleum', language: 'es', autoThemeByTime: false, globalGroup: 'ADMIN',
}
const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module
mockModule('../lib/api', () => ({
  ApiError: class extends Error { status = 401 },
  isAbortError: () => false,
  api: {
    get: async () => { throw new Error('sem sessão') },
    post: async () => ({ user: usuario }),
    patch: async () => ({}),
  },
}))

const { AuthProvider, useAuth } = await import('./AuthContext')

let contexto: ReturnType<typeof useAuth> | null = null
function Tela() {
  contexto = useAuth()
  return <span data-testid="tela">{contexto.loading ? 'carregando' : contexto.user ? 'logado' : 'login'}</span>
}

test('login conclui sem esperar o idioma da conta; o idioma é aplicado quando chega', async () => {
  localStorage.clear()
  let liberar!: () => void
  const portao = new Promise<void>(resolve => { liberar = resolve })
  const original = LAZY_LANGUAGES.es!
  LAZY_LANGUAGES.es = async () => { await portao; return original() }

  render(<AuthProvider><Tela /></AuthProvider>)
  await waitFor(() => expect(screen.getByTestId('tela').textContent).toBe('login'))

  let concluiu = false
  await act(async () => {
    void contexto!.login('ana@empresa.com', 'senha').then(() => { concluiu = true })
    await new Promise(resolve => setTimeout(resolve, 50))
  })
  // Com o chunk do es ainda pendente, o login já terminou e a sessão está aberta.
  expect(concluiu).toBe(true)
  expect(screen.getByTestId('tela').textContent).toBe('logado')
  expect(localStorage.getItem('language')).toBe('es')

  liberar()
  await waitFor(() => expect(i18n.language).toBe('es'))
})
