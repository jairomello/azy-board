import { createContext, useContext, useState, useEffect, useRef, type ReactNode } from 'react'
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
import {
  clearUserPreferencesCopy, readCardOpenModeCopy, readKeyboardShortcutsCopy, writeCardOpenModeCopy, writeKeyboardShortcutsCopy,
} from '../lib/userPreferencesCopy'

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
  /**
   * P2 — salva atalhos calculados a partir do valor mais recente (inclusive o
   * otimista ainda não confirmado), para duas trocas seguidas não se apagarem.
   * Se `compute` lançar, a promessa é rejeitada e nada é enviado.
   */
  updateKeyboardShortcuts: (compute: (current: KeyboardShortcutsPreference) => KeyboardShortcutsPreference) => Promise<void>
  updateName: (name: string) => Promise<void>
  updateAvatar: (file: Blob) => Promise<void>
  removeAvatar: () => Promise<void>
  showHiddenProjects: boolean
  setShowHiddenProjects: (valor: boolean) => void
}

type ServerPreferences = Pick<User, 'cardOpenMode' | 'keyboardShortcuts'>

/**
 * Junta o usuário devolvido pelo servidor ao atual: a resposta de
 * PATCH /users/me não traz `globalGroup`, e substituir o objeto apagaria o
 * grupo (menu de administração sumia até recarregar).
 */
function mergeServerUser(current: User | null, server: User): User {
  return current ? { ...current, ...server } : server
}
/** P2 — alteração otimista pendente: aplicada sobre o confirmado até o servidor responder. */
interface PendingChange { apply: (current: ServerPreferences) => ServerPreferences }

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [features, setFeatures] = useState<AuthFeatures>({ notifications: false })
  const [loading, setLoading] = useState(true)
  const [showHiddenProjects, setShowHiddenProjectsState] = useState(lerMostrarProjetosOcultos)
  // P2 — começam pela cópia local (abrir rápido) e passam a refletir o servidor.
  const [cardOpenMode, setCardOpenMode] = useState<CardOpenMode>(readCardOpenModeCopy)
  const [keyboardShortcuts, setKeyboardShortcuts] = useState<KeyboardShortcutsPreference>(readKeyboardShortcutsCopy)
  // P2 — valor atual dos atalhos (inclui o otimista), lido sem esperar o render.
  const currentShortcuts = useRef(keyboardShortcuts)
  // P2 — requisições que devolvem o usuário (preferências, nome e foto) vão ao
  // servidor uma de cada vez, em fila: assim o servidor grava na mesma ordem em
  // que a tela pediu, e a última resposta é sempre o estado mais novo dele.
  // O modo de abertura e os atalhos expostos são o último valor confirmado pelo
  // servidor com as alterações ainda pendentes aplicadas por cima (otimistas).
  // Uma alteração que falha sai da fila na hora: a tela volta ao confirmado (com
  // as outras pendentes), mesmo que ainda haja nome ou foto em voo. O logout
  // troca a geração: o que estava na fila da conta que saiu não é enviado e
  // respostas dela são ignoradas.
  const generation = useRef(0)
  const queueTail = useRef<Promise<unknown>>(Promise.resolve())
  const queued = useRef(0)
  const pendingChanges = useRef<PendingChange[]>([])
  const confirmed = useRef<ServerPreferences>({ cardOpenMode, keyboardShortcuts })

  function displayedPreferences(): ServerPreferences {
    return pendingChanges.current.reduce((current, change) => change.apply(current), confirmed.current)
  }

  /** Expõe (estado e cópia local) o confirmado com as pendentes por cima. */
  function showPreferences() {
    const shown = displayedPreferences()
    void applyPreferences(shown)
    setUser(current => current ? { ...current, ...shown } : current)
  }

  /** Login e /auth/me: o valor do servidor passa a ser o confirmado. */
  function adoptServerUser(server: ServerPreferences) {
    confirmed.current = { cardOpenMode: server.cardOpenMode, keyboardShortcuts: server.keyboardShortcuts }
  }

  /**
   * Põe uma requisição na fila. `change` é a alteração otimista do modo/atalhos
   * (exposta já); `send` recebe o confirmado no momento do envio. Resolve com o
   * usuário do servidor e `last` = nenhuma outra requisição na fila depois dela.
   */
  function sendInOrder(change: PendingChange | null, send: (base: ServerPreferences) => Promise<{ user: User }>) {
    const gen = generation.current
    queued.current += 1
    if (change) {
      pendingChanges.current.push(change)
      showPreferences()
    }
    const drop = () => {
      queued.current -= 1
      if (change) pendingChanges.current = pendingChanges.current.filter(item => item !== change)
    }
    const run = async (): Promise<{ user: User; last: boolean } | null> => {
      if (gen !== generation.current) return null
      let normalized: User
      try {
        const data = await send(confirmed.current)
        // Resposta sem usuário (corpo vazio, proxy com defeito) conta como falha:
        // a fila não pode travar nem deixar o otimista aplicado para sempre.
        if (!data?.user) throw new Error('Resposta sem o usuário')
        normalized = normalizeUser(data.user)
      } catch (error) {
        if (gen === generation.current) {
          drop()
          showPreferences()
        }
        throw error
      }
      if (gen !== generation.current) return null
      adoptServerUser(normalized)
      drop()
      return { user: normalized, last: queued.current === 0 }
    }
    // Fila vazia: envia na hora; senão, espera a anterior terminar.
    const result = queued.current === 1 ? run() : queueTail.current.then(run, run)
    queueTail.current = result.catch(() => undefined)
    return result
  }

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
      // Mesma configuração mantém a mesma referência: trocar o tema não pode
      // disparar de novo efeitos que dependem dos atalhos.
      if (JSON.stringify(shortcuts) !== JSON.stringify(currentShortcuts.current)) {
        currentShortcuts.current = shortcuts
        setKeyboardShortcuts(shortcuts)
      }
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
        adoptServerUser(normalized)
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
    adoptServerUser(normalized)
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
    // P2 — o modo de abertura e os atalhos eram da conta que saiu: voltam ao
    // padrão, a cópia local é apagada e respostas ainda em voo são ignoradas.
    generation.current += 1
    queueTail.current = Promise.resolve()
    queued.current = 0
    pendingChanges.current = []
    adoptServerUser({ cardOpenMode: DEFAULT_CARD_OPEN_MODE, keyboardShortcuts: parseStoredKeyboardShortcuts(null) })
    void applyPreferences({ ...confirmed.current })
    clearUserPreferencesCopy()
  }

  // Foto de perfil: sobe o recorte comprimido e reflete o usuário atualizado.
  // Card T54: edita o nome de exibição e reflete o usuário devolvido pelo servidor.
  /**
   * P2 — respostas de nome e foto também trazem o usuário do servidor: se forem
   * as mais recentes, o modo de abertura e os atalhos expostos (e a cópia local)
   * passam a ser os do servidor; se não, só o nome e a foto entram.
   */
  async function profileRequest(send: () => Promise<{ user: User }>) {
    const result = await sendInOrder(null, send)
    if (!result) return
    if (result.last) {
      setUser(current => mergeServerUser(current, result.user))
      void applyPreferences({ cardOpenMode: result.user.cardOpenMode, keyboardShortcuts: result.user.keyboardShortcuts })
    } else {
      // Outras requisições na fila: entram nome e foto; modo e atalhos seguem o confirmado + pendentes.
      setUser(current => current ? { ...current, name: result.user.name, avatarUrl: result.user.avatarUrl } : current)
      showPreferences()
    }
  }

  async function updateName(name: string) {
    await profileRequest(() => api.patch<{ user: User }>('/users/me', { name }))
    // Listagens administrativas exibem o nome; invalida o cache para não manter o antigo
    // (chave escopada pela identidade, igual a queryKeys.adminUsers).
    void queryClient.invalidateQueries({ queryKey: ['auth', user?.id ?? 'anonymous', 'adminUsers'] })
  }

  async function updateAvatar(file: Blob) {
    const form = new FormData()
    form.append('file', file, 'avatar.webp')
    await profileRequest(() => api.upload<{ user: User }>('/users/me/avatar', form))
  }

  async function removeAvatar() {
    await profileRequest(() => api.delete<{ user: User }>('/users/me/avatar'))
  }

  async function updatePreferences(preferences: PreferenceUpdate) {
    const { cardOpenMode: mode, keyboardShortcuts: shortcuts, ...rest } = preferences
    // Tema e idioma: valem na hora e, se a chamada falhar, a preferência local é
    // mantida (comportamento de antes do P2).
    void applyPreferences(rest)
    setUser(current => current ? { ...current, ...rest } : current)
    if (!user) {
      if (mode !== undefined || shortcuts !== undefined) void applyPreferences({ cardOpenMode: mode, keyboardShortcuts: shortcuts })
      return
    }
    const touchesServerPreferences = mode !== undefined || shortcuts !== undefined
    const change: PendingChange | null = touchesServerPreferences
      ? {
          apply: current => ({
            cardOpenMode: mode ?? current.cardOpenMode,
            keyboardShortcuts: shortcuts !== undefined ? parseStoredKeyboardShortcuts(shortcuts) : current.keyboardShortcuts,
          }),
        }
      : null
    const result = await sendInOrder(change, () => api.patch<{ user: User }>('/users/me', preferences))
    if (result) finishPreferenceResponse(result)
  }

  /** Resposta de preferências: com a fila vazia, vale o usuário do servidor por inteiro. */
  function finishPreferenceResponse(result: { user: User; last: boolean }) {
    if (result.last) {
      setUser(current => mergeServerUser(current, result.user))
      void applyPreferences(result.user)
    } else {
      showPreferences()
    }
  }

  async function updateKeyboardShortcuts(compute: (current: KeyboardShortcutsPreference) => KeyboardShortcutsPreference) {
    // Valida já sobre o que está na tela (recusa sem chamar a API)...
    const preview = compute(displayedPreferences().keyboardShortcuts)
    if (!user) {
      void applyPreferences({ keyboardShortcuts: preview })
      return
    }
    // ...e recalcula na hora de enviar, sobre o confirmado: uma troca anterior que
    // falhou não vai escondida no corpo desta.
    const change: PendingChange = {
      apply: current => {
        try {
          return { ...current, keyboardShortcuts: compute(current.keyboardShortcuts) }
        } catch {
          return current
        }
      },
    }
    const result = await sendInOrder(change, base => api.patch<{ user: User }>('/users/me', { keyboardShortcuts: compute(base.keyboardShortcuts) }))
    if (result) finishPreferenceResponse(result)
  }

  return (
    <AuthContext.Provider value={{
      features, user, loading, login, logout, updatePreferences, cardOpenMode, keyboardShortcuts, updateKeyboardShortcuts,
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
