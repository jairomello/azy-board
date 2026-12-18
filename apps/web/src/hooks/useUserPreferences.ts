// P2 — base das preferências do usuário no servidor. Hook pequeno que os passos
// P3 (abrir o card em modal ou cortina lateral) e P7 (atalhos de teclado) usam:
// devolve as preferências resolvidas e setters que salvam pelo
// `updatePreferences` do AuthContext (PATCH /users/me, otimista, com volta ao
// valor anterior se o servidor recusar).
import { useMemo, useRef } from 'react'
import {
  DEFAULT_KEYBOARD_SHORTCUT_KEYS,
  DEFAULT_KEYBOARD_SHORTCUTS,
  keyboardShortcutIssues,
  normalizeKeyboardShortcuts,
  resolveKeyboardShortcutKeys,
  type CardOpenMode,
  type KeyboardShortcutAction,
  type KeyboardShortcutIssue,
  type KeyboardShortcutKeys,
  type KeyboardShortcutsPreference,
} from '@azy-board/ui-contracts'
import { useAuth } from '../contexts/AuthContext'

export interface ResolvedKeyboardShortcuts {
  enabled: boolean
  /** Mapa completo ação → tecla (padrões + overrides). */
  keys: Record<KeyboardShortcutAction, string>
  /** Só o que o usuário trocou (formato salvo). */
  overrides: KeyboardShortcutKeys
}

/** Atalho recusado antes de ir ao servidor (tecla inválida ou já usada). */
export class KeyboardShortcutValidationError extends Error {
  readonly issues: KeyboardShortcutIssue[]
  constructor(issues: KeyboardShortcutIssue[]) {
    super(issues[0]?.message ?? 'Atalho inválido')
    this.name = 'KeyboardShortcutValidationError'
    this.issues = issues
  }
}

export function useUserPreferences() {
  const { cardOpenMode, keyboardShortcuts, updatePreferences, updateKeyboardShortcuts } = useAuth()

  // As funções do AuthContext mudam a cada render; os setters abaixo leem a
  // versão mais recente por esta referência e por isso mantêm a identidade
  // (os próximos passos podem usá-los em dependências de efeitos sem laço).
  const auth = useRef({ updatePreferences, updateKeyboardShortcuts })
  auth.current = { updatePreferences, updateKeyboardShortcuts }

  const resolved = useMemo<ResolvedKeyboardShortcuts>(() => ({
    enabled: keyboardShortcuts.enabled,
    keys: resolveKeyboardShortcutKeys(keyboardShortcuts.keys),
    overrides: keyboardShortcuts.keys,
  }), [keyboardShortcuts])

  const setters = useMemo(() => {
    // Calcula sobre o valor mais recente (inclusive o otimista ainda sem
    // resposta): duas trocas seguidas não se apagam.
    function saveKeyboardShortcuts(change: (current: KeyboardShortcutsPreference) => KeyboardShortcutsPreference): Promise<void> {
      return auth.current.updateKeyboardShortcuts(current => {
        const next = change(current)
        const issues = keyboardShortcutIssues(next)
        if (issues.length > 0) throw new KeyboardShortcutValidationError(issues)
        return normalizeKeyboardShortcuts(next)
      })
    }
    return {
      setCardOpenMode: (mode: CardOpenMode) => auth.current.updatePreferences({ cardOpenMode: mode }),
      setKeyboardShortcutsEnabled: (enabled: boolean) => saveKeyboardShortcuts(current => ({ enabled, keys: current.keys })),
      /** `null` (ou a tecla padrão) volta a ação ao padrão. */
      setShortcutKey: (action: KeyboardShortcutAction, combo: string | null) => saveKeyboardShortcuts(current => {
        const keys: KeyboardShortcutKeys = { ...current.keys }
        if (combo === null || combo === DEFAULT_KEYBOARD_SHORTCUT_KEYS[action]) delete keys[action]
        else keys[action] = combo
        return { enabled: current.enabled, keys }
      }),
      resetKeyboardShortcuts: () => saveKeyboardShortcuts(() => ({ enabled: DEFAULT_KEYBOARD_SHORTCUTS.enabled, keys: {} })),
    }
  }, [])

  return useMemo(() => ({ cardOpenMode, keyboardShortcuts: resolved, ...setters }), [cardOpenMode, resolved, setters])
}
