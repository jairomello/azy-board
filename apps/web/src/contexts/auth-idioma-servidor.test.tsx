import { screen } from '../test/setup'
import { expect, test } from 'bun:test'
import { render, waitFor } from '@testing-library/react'
import * as bunTest from 'bun:test'
import i18n, { LAZY_LANGUAGES } from '../i18n'

// PB2 (card T88) — o idioma salvo na conta pode não estar baixado quando a
// sessão é restaurada (outro dispositivo, localStorage vazio). A sessão só é
// liberada depois que ele chega, para a tela não abrir em português e trocar
// logo depois (refutação do PB2: ~3 s em pt-BR com o chunk lento).

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module
mockModule('../lib/api', () => ({
  ApiError: class extends Error { status = 500 },
  isAbortError: () => false,
  api: {
    get: async () => ({ user: {
      id: 'u1', name: 'Ana', email: 'ana@empresa.com', avatarUrl: null, theme: 'light',
      lightShellTheme: 'petroleum', language: 'es', autoThemeByTime: false, globalGroup: 'ADMIN',
    } }),
    post: async () => ({}),
    patch: async () => ({}),
  },
}))

const { AuthProvider, useAuth } = await import('./AuthContext')

const vistos: string[] = []
function Tela() {
  const { user, loading } = useAuth()
  const estado = loading ? 'carregando' : user ? `${user.language}:${i18n.t('board:viewTree')}` : 'sem sessão'
  if (vistos[vistos.length - 1] !== estado) vistos.push(estado)
  return <span data-testid="tela">{estado}</span>
}

test('sessão restaurada com idioma da conta ainda não baixado: segue carregando até ele chegar', async () => {
  localStorage.clear()
  let liberar!: () => void
  const portao = new Promise<void>(resolve => { liberar = resolve })
  const original = LAZY_LANGUAGES.es!
  LAZY_LANGUAGES.es = async () => { await portao; return original() }

  render(<AuthProvider><Tela /></AuthProvider>)
  await new Promise(resolve => setTimeout(resolve, 50))
  expect(screen.getByTestId('tela').textContent).toBe('carregando')

  liberar()
  await waitFor(() => expect(screen.getByTestId('tela').textContent).toBe('es:Árbol'))
  // Nenhum quadro com a sessão aberta em português.
  expect(vistos).toEqual(['carregando', 'es:Árbol'])
})
