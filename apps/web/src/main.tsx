import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import App from './App'
import { i18nReady, withLanguageWait } from './i18n/index'
import './styles/globals.css'
import { getEffectiveTheme, readAutoThemeByTime } from './lib/theme'
import { queryClient } from './lib/queryClient'
import { installStaleBuildRecovery } from './lib/staleBuild'
import { DEFAULT_LIGHT_SHELL_THEME, isLightShellTheme, type Theme } from '@azy-board/ui-contracts'

// Build substituído no servidor: falha de pré-carregamento de chunk/CSS tenta um
// reload único antes de o import dinâmico rejeitar na tela.
installStaleBuildRecovery()

// Suporte a deploy path-based (ex.: /app/ atrás de um proxy reverso).
// Quando publicado atrás de um proxy reverso que injeta window.__BASE_PATH__
// no HTML, todas as chamadas a /api/ e a basename do React Router são
// prefixadas com esse base path. Em dev local (sem __BASE_PATH__) o código
// roda normalmente como se estivesse em "/".
const BASE_PATH = ((window as { __BASE_PATH__?: string }).__BASE_PATH__ || '').replace(/\/+$/, '')
if (BASE_PATH) {
  const originalFetch = window.fetch
  // Object.assign preserva as propriedades estáticas de `fetch`
  // (preconnect, priority, etc.) exigidas pelo typecheck do TS.
  window.fetch = Object.assign(
    (input: Parameters<typeof window.fetch>[0], init?: RequestInit) => {
      if (typeof input === 'string' && input.startsWith('/api/')) {
        input = BASE_PATH + input
      } else if (input instanceof Request) {
        const path = new URL(input.url, window.location.origin).pathname
        if (path.startsWith('/api/')) {
          input = new Request(BASE_PATH + path, input)
        }
      }
      return originalFetch(input, init)
    },
    originalFetch
  ) as typeof window.fetch
}

// Aplicar tema antes do primeiro render para evitar flash de tema errado
// Se não houver preferência salva, detecta o SO e já persiste — o tema só muda via toggle
// Card T4: com o tema automático por horário ligado, o tema efetivo vem da hora local;
// o valor manual em `theme` é preservado para quando o modo automático for desligado.
const storedTheme = localStorage.getItem('theme')
let savedTheme: Theme =
  storedTheme === 'light' || storedTheme === 'dark'
    ? storedTheme
    : window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light'
let savedShellTheme: string = localStorage.getItem('light-shell-theme') ?? DEFAULT_LIGHT_SHELL_THEME
if (!isLightShellTheme(savedShellTheme)) savedShellTheme = DEFAULT_LIGHT_SHELL_THEME
localStorage.setItem('theme', savedTheme)
localStorage.setItem('light-shell-theme', savedShellTheme)
const effectiveTheme = getEffectiveTheme({ auto: readAutoThemeByTime(), manual: savedTheme })
document.documentElement.classList.toggle('dark', effectiveTheme === 'dark')
document.documentElement.dataset.lightShellTheme = savedShellTheme

// PB2 — en/es chegam sob demanda: o primeiro render espera o idioma inicial
// para a tela não abrir em português e trocar logo depois. Em pt-BR (embutido)
// a espera é imediata; se o chunk do idioma falhar ou demorar mais que
// LANGUAGE_WAIT_MS, a tela abre em pt-BR.
void withLanguageWait(i18nReady).finally(() => ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter basename={((window as { __BASE_PATH__?: string }).__BASE_PATH__ || '')}>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>
))
