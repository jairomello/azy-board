// P2 — cópia no navegador das preferências guardadas no servidor (modo de
// abertura do card e atalhos de teclado), para abrir rápido antes de a API
// responder. O servidor é a fonte da verdade; a cópia é reescrita a cada
// resposta. Todo acesso ao localStorage é protegido: navegação privada ou
// armazenamento bloqueado não podem quebrar a aplicação.
import {
  DEFAULT_CARD_OPEN_MODE,
  isCardOpenMode,
  parseStoredKeyboardShortcuts,
  type CardOpenMode,
  type KeyboardShortcutsPreference,
} from '@azy-board/ui-contracts'

export const CARD_OPEN_MODE_STORAGE_KEY = 'card-open-mode'
export const KEYBOARD_SHORTCUTS_STORAGE_KEY = 'keyboard-shortcuts'

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function remove(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    // Armazenamento indisponível: nada a limpar.
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Armazenamento indisponível: a preferência segue valendo em memória.
  }
}

export function readCardOpenModeCopy(): CardOpenMode {
  const value = read(CARD_OPEN_MODE_STORAGE_KEY)
  return isCardOpenMode(value) ? value : DEFAULT_CARD_OPEN_MODE
}

export function writeCardOpenModeCopy(mode: CardOpenMode): void {
  write(CARD_OPEN_MODE_STORAGE_KEY, mode)
}

export function readKeyboardShortcutsCopy(): KeyboardShortcutsPreference {
  return parseStoredKeyboardShortcuts(read(KEYBOARD_SHORTCUTS_STORAGE_KEY))
}

export function writeKeyboardShortcutsCopy(preference: KeyboardShortcutsPreference): void {
  write(KEYBOARD_SHORTCUTS_STORAGE_KEY, JSON.stringify(preference))
}

/** Logout: a cópia é da conta que saiu e não deve ficar no navegador. */
export function clearUserPreferencesCopy(): void {
  remove(CARD_OPEN_MODE_STORAGE_KEY)
  remove(KEYBOARD_SHORTCUTS_STORAGE_KEY)
}
