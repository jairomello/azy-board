import '../test/setup'
import { afterEach, describe, expect, test } from 'bun:test'
import {
  clearUserPreferencesCopy, readCardOpenModeCopy, readKeyboardShortcutsCopy, writeCardOpenModeCopy, writeKeyboardShortcutsCopy,
} from './userPreferencesCopy'

// P2 — navegação privada ou armazenamento bloqueado: a cópia local não pode
// quebrar a aplicação; vale o padrão e a preferência segue em memória.
describe('cópia local das preferências com armazenamento indisponível', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  afterEach(() => { if (original) Object.defineProperty(globalThis, 'localStorage', original) })

  function bloquear() {
    const erro = () => { throw new DOMException('bloqueado', 'SecurityError') }
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: { getItem: erro, setItem: erro, removeItem: erro, clear: erro, key: erro, length: 0 },
    })
  }

  test('leitura devolve os padrões sem lançar', () => {
    localStorage.setItem('card-open-mode', 'drawer')
    bloquear()
    expect(readCardOpenModeCopy()).toBe('modal')
    expect(readKeyboardShortcutsCopy()).toEqual({ enabled: true, keys: {} })
  })

  test('gravação e limpeza não lançam', () => {
    bloquear()
    expect(() => writeCardOpenModeCopy('drawer')).not.toThrow()
    expect(() => writeKeyboardShortcutsCopy({ enabled: false, keys: { create: 'N' } })).not.toThrow()
    expect(() => clearUserPreferencesCopy()).not.toThrow()
  })

  test('com armazenamento disponível, grava, lê e limpa', () => {
    writeCardOpenModeCopy('drawer')
    writeKeyboardShortcutsCopy({ enabled: false, keys: { create: 'N' } })
    expect(readCardOpenModeCopy()).toBe('drawer')
    expect(readKeyboardShortcutsCopy()).toEqual({ enabled: false, keys: { create: 'N' } })
    clearUserPreferencesCopy()
    expect(localStorage.getItem('card-open-mode')).toBeNull()
    expect(localStorage.getItem('keyboard-shortcuts')).toBeNull()
  })
})
