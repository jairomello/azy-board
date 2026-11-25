import { createContext, useContext, useState, useEffect, type ReactNode } from 'react'
import { api } from '../lib/api'
import { queryClient } from '../lib/queryClient'
import { changeLanguageTo, withLanguageWait } from '../i18n'
import { gravarMostrarProjetosOcultos, lerMostrarProjetosOcultos } from '../lib/sessionPreferences'
import { gravarEmailLembrado, limparEmailLembrado } from '../lib/rememberedEmail'
import { clearAllItemDrafts } from '../lib/itemDraft'
import { applyTheme, getEffectiveTheme, persistAutoThemeByTime, readAutoThemeByTime, readManualTheme } from '../lib/theme'
import type { GlobalGroup } from '@azy-board/domain'
import {
  DEFAULT_CARD_OPEN_MODE, DEFAULT_LIGHT_SHELL_THEME, isCardOpenMode, isLightShellTheme, parseStoredKeyboardShortcuts,
  type CardOpenMode, type KeyboardShortcutsPreference, type Language, type LightShellTheme, type Theme,
} from '@azy-board/ui-contracts'
import { readCardOpenModeCopy, readKeyboardShortcutsCopy, writeCardOpenModeCopy, writeKeyboardShortcutsCopy } from '../lib/userPreferencesCopy'

export interface AuthFeatures {
  notifications: boolean
}

export interface User {
  id: string
  email: string
  name: string
  avatarUrl: string | null
  theme: Theme
  lightShellTheme: LightShellTheme
  language: Language
  autoThemeByTime: boolean
  // P2 — guardadas no servidor (decisão Q-1); `keyboardShortcuts.keys` traz só overrides.
  cardOpenMode: CardOpenMode
  keyboardShortcuts: KeyboardShortcutsPreference
  globalGroup: GlobalGroup
}

export type PreferenceUpdate = Partial<Pick<User, 'theme' | 'lightShellTheme' | 'language' | 'autoThemeByTime' | 'cardOpenMode' | 'keyboardShortcuts'>>

function normalizeUser(user: User): User {
  return {
    ...user,
    lightShellTheme: isLightShellTheme(user.lightShellTheme) ? user.lightShellTheme : DEFAULT_LIGHT_SHELL_THEME,
    autoThemeByTime: user.autoThemeByTime === true,
    // P2 — servidor antigo (sem os campos) ou valor inválido: vale o padrão.
    cardOpenMode: isCardOpenMode(user.cardOpenMode) ? user.cardOpenMode : DEFAULT_CARD_OPEN_MODE,
    keyboardShortcuts: parseStoredKeyboardShortcuts(user.keyboardShortcuts),
  }
}

interface AuthContextValue {
  user: User | null
  features: AuthFeatures
  loading: boolean
  login: (email: string, password: string, remember?: boolean) => Promise<void>
  logout: () => Promise<void>
  updatePreferences: (preferences: PreferenceUpdate) => Promise<void>
  /** P2 — modo de abertura do card; padrão (ou cópia local) até a API responder. */
  cardOpenMode: CardOpenMode
  /** P2 — atalhos no formato salvo (só overrides); padrão (ou cópia local) até a API responder. */
  keyboardShortcuts: KeyboardShortcutsPreference
  updateName: (name: string) => Promise<void>
  updateAvatar: (file: Blob) => Promise<void>
  removeAvatar: () => Promise<void>
  showHiddenProjects: boolean
  setShowHiddenProjects: (valor: boolean) => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [features, setFeatures] = useState<AuthFeatures>({ notifications: false })
  const [loading, setLoading] = useState(true)
  const [showHiddenProjects, setShowHiddenProjectsState] = useState(lerMostrarProjetosOcultos)
  // P2 — começam pela cópia local (abrir rápido) e passam a refletir o servidor.
  const [cardOpenMode, setCardOpenMode] = useState<CardOpenMode>(readCardOpenModeCopy)
  const [keyboardShortcuts, setKeyboardShortcuts] = useState<KeyboardShortcutsPreference>(readKeyboardShortcutsCopy)

  // A preferência vale só para a sessão: o sessionStorage é zerado a cada login e logout.
  function setShowHiddenProjects(valor: boolean) {
    gravarMostrarProjetosOcultos(valor)
    setShowHiddenProjectsState(valor)
  }

  function resetarProjetosOcultos() {
    gravarMostrarProjetosOcultos(false)
    setShowHiddenProjectsState(false)
  }

  // Devolve a troca de idioma em andamento (en/es podem precisar ser baixados).
  function applyPreferences(preferences: PreferenceUpdate): Promise<void> {
    let language: Promise<void> = Promise.resolve()
    if (preferences.theme) {
      localStorage.setItem('theme', preferences.theme)
    }
    if (preferences.autoThemeByTime !== undefined) {
      persistAutoThemeByTime(preferences.autoThemeByTime)
    }
    if (preferences.lightShellTheme) {
      document.documentElement.dataset.lightShellTheme = preferences.lightShellTheme
      localStorage.setItem('light-shell-theme', preferences.lightShellTheme)
    }
    if (preferences.language) {
      localStorage.setItem('language', preferences.language)
      language = changeLanguageTo(preferences.language)
    }
    if (preferences.cardOpenMode !== undefined) {
      const mode = isCardOpenMode(preferences.cardOpenMode) ? preferences.cardOpenMode : DEFAULT_CARD_OPEN_MODE
      writeCardOpenModeCopy(mode)
      setCardOpenMode(mode)
    }
    if (preferences.keyboardShortcuts !== undefined) {
      const shortcuts = parseStoredKeyboardShortcuts(preferences.keyboardShortcuts)
      writeKeyboardShortcutsCopy(shortcuts)
      setKeyboardShortcuts(shortcuts)
    }
    // Card T4: aplica o tema efetivo considerando o modo automático por horário.
    applyTheme(getEffectiveTheme({ auto: readAutoThemeByTime(), manual: readManualTheme() }))
    return language
  }

  // Card T4: com o modo automático ligado, reavalia o tema ao carregar, quando a
  // aba volta a ficar visível/recebe foco e periodicamente para cobrir a virada de faixa.
  useEffect(() => {
    if (!user?.autoThemeByTime) return
    function refreshTheme() {
      applyTheme(getEffectiveTheme({ auto: true, manual: readManualTheme() }))
    }
    refreshTheme()
    const interval = window.setInterval(refreshTheme, 60_000)
    window.addEventListener('focus', refreshTheme)
    document.addEventListener('visibilitychange', refreshTheme)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', refreshTheme)
      document.removeEventListener('visibilitychange', refreshTheme)
    }
  }, [user?.autoThemeByTime])

  useEffect(() => {
    // Verificar sessão existente ao carregar
    api.get<{ user: User; features?: AuthFeatures }>('/auth/me')
      .then(async data => {
        const normalized = normalizeUser(data.user)
        setFeatures({ notifications: data.features?.notifications === true })
        // PB2 — o idioma salvo no servidor pode ainda não estar baixado: a tela
        // de carregamento segue até ele chegar (no máximo LANGUAGE_WAIT_MS), para
        // não abrir em português e trocar logo depois.
        await withLanguageWait(applyPreferences(normalized))
        setUser(normalized)
      })
      .catch(() => setUser(null))
      .finally(() => setLoading(false))
  }, [])

  async function login(email: string, password: string, remember = false) {
    const data = await api.post<{ user: User; features?: AuthFeatures }>('/auth/login', { email, password, remember })
    // Card T31: lembrar o e-mail só quando o usuário pede o dispositivo lembrado.
    if (remember) gravarEmailLembrado(email)
    else limparEmailLembrado()
    const normalized = normalizeUser(data.user)
    // Todo login começa sem mostrar projetos ocultos.
    resetarProjetosOcultos()
    setFeatures({ notifications: data.features?.notifications === true })
    setUser(normalized)
    // PB2 — o login não espera o idioma da conta: se o chunk dele vier de um
    // deploy anterior, a recuperação de build obsoleto recarrega a página, e isso
    // precisa acontecer já fora de /login (refutação do PB2).
    void applyPreferences(normalized)
  }

  async function logout() {
    await api.post('/auth/logout', {})
    resetarProjetosOcultos()
    // Descarta rascunhos de descrição do usuário para não deixar texto de trabalho no navegador.
    clearAllItemDrafts()
    setUser(null)
    setFeatures({ notifications: false })
    // Isolamento entre identidades: descarta o cache da conta anterior.
    queryClient.clear()
  }

  // Foto de perfil: sobe o recorte comprimido e reflete o usuário atualizado.
  // Card T54: edita o nome de exibição e reflete o usuário devolvido pelo servidor.
  async function updateName(name: string) {
    const data = await api.patch<{ user: User }>('/users/me', { name })
    setUser(normalizeUser(data.user))
    // Listagens administrativas exibem o nome; invalida o cache para não manter o antigo
    // (chave escopada pela identidade, igual a queryKeys.adminUsers).
    void queryClient.invalidateQueries({ queryKey: ['auth', user?.id ?? 'anonymous', 'adminUsers'] })
  }

  async function updateAvatar(file: Blob) {
    const form = new FormData()
    form.append('file', file, 'avatar.webp')
    const data = await api.upload<{ user: User }>('/users/me/avatar', form)
    setUser(normalizeUser(data.user))
  }

  async function removeAvatar() {
    const data = await api.delete<{ user: User }>('/users/me/avatar')
    setUser(normalizeUser(data.user))
  }

  async function updatePreferences(preferences: PreferenceUpdate) {
    const previous = { cardOpenMode, keyboardShortcuts }
    void applyPreferences(preferences)
    setUser(current => current ? { ...current, ...preferences } : current)
    if (!user) return

    let data: { user: User }
    try {
      data = await api.patch<{ user: User }>('/users/me', preferences)
    } catch (error) {
      // P2 — o servidor é a fonte da verdade do modo de abertura e dos atalhos:
      // se ele recusar, volta ao valor anterior (servidor e cópia local iguais).
      // Tema e idioma mantêm o comportamento de hoje (preferência local mantida).
      const revert: PreferenceUpdate = {}
      if (preferences.cardOpenMode !== undefined) revert.cardOpenMode = previous.cardOpenMode
      if (preferences.keyboardShortcuts !== undefined) revert.keyboardShortcuts = previous.keyboardShortcuts
      if (Object.keys(revert).length > 0) {
        void applyPreferences(revert)
        setUser(current => current ? { ...current, ...revert } : current)
      }
      throw error
    }
    const normalized = normalizeUser(data.user)
    setUser(normalized)
    void applyPreferences(normalized)
  }

  return (
    <AuthContext.Provider value={{
      features, user, loading, login, logout, updatePreferences, cardOpenMode, keyboardShortcuts,
      updateName, updateAvatar, removeAvatar, showHiddenProjects, setShowHiddenProjects }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext)
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider')
  return ctx
}
