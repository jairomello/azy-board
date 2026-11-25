// P2 — base das preferências do usuário no servidor. Hook pequeno que os passos
// P3 (abrir o card em modal ou cortina lateral) e P7 (atalhos de teclado) usam:
// devolve as preferências resolvidas e setters que salvam pelo
// `updatePreferences` do AuthContext (PATCH /users/me, otimista, com volta ao
// valor anterior se o servidor recusar).
import { useMemo } from 'react'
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
  const { cardOpenMode, keyboardShortcuts, updatePreferences } = useAuth()

  const resolved = useMemo<ResolvedKeyboardShortcuts>(() => ({
    enabled: keyboardShortcuts.enabled,
    keys: resolveKeyboardShortcutKeys(keyboardShortcuts.keys),
    overrides: keyboardShortcuts.keys,
  }), [keyboardShortcuts])

  function saveKeyboardShortcuts(next: KeyboardShortcutsPreference): Promise<void> {
    const issues = keyboardShortcutIssues(next)
    if (issues.length > 0) return Promise.reject(new KeyboardShortcutValidationError(issues))
    return updatePreferences({ keyboardShortcuts: normalizeKeyboardShortcuts(next) })
  }

  return {
    cardOpenMode,
    keyboardShortcuts: resolved,
    setCardOpenMode: (mode: CardOpenMode) => updatePreferences({ cardOpenMode: mode }),
    setKeyboardShortcutsEnabled: (enabled: boolean) => saveKeyboardShortcuts({ enabled, keys: keyboardShortcuts.keys }),
    /** `null` (ou a tecla padrão) volta a ação ao padrão. */
    setShortcutKey: (action: KeyboardShortcutAction, combo: string | null) => {
      const keys: KeyboardShortcutKeys = { ...keyboardShortcuts.keys }
      if (combo === null || combo === DEFAULT_KEYBOARD_SHORTCUT_KEYS[action]) delete keys[action]
      else keys[action] = combo
      return saveKeyboardShortcuts({ enabled: keyboardShortcuts.enabled, keys })
    },
    resetKeyboardShortcuts: () => saveKeyboardShortcuts({ enabled: DEFAULT_KEYBOARD_SHORTCUTS.enabled, keys: {} }),
  }
}
