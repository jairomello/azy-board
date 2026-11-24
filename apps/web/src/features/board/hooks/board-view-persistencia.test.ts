// P1 — leitura e gravação da visão do board por projeto (change ux-board-visao-lembrada).
import { beforeEach, describe, expect, test } from 'bun:test'
import '../../../test/setup'
import { persistBoardView, readBoardView } from './useBoardPreferences'

beforeEach(() => {
  try { localStorage.clear() } catch { /* sem storage */ }
  try { sessionStorage.clear() } catch { /* sem storage */ }
})

describe('readBoardView', () => {
  test('sem projeto ou sem valor gravado devolve kanban', () => {
    expect(readBoardView(undefined)).toBe('kanban')
    expect(readBoardView('p1')).toBe('kanban')
  })

  test('devolve as três visões válidas gravadas para o projeto', () => {
    for (const visao of ['kanban', 'unified', 'tree'] as const) {
      localStorage.setItem('board-view:p1', visao)
      expect(readBoardView('p1')).toBe(visao)
    }
  })

  test('valor inválido devolve kanban', () => {
    localStorage.setItem('board-view:p1', '"tree"')
    expect(readBoardView('p1')).toBe('kanban')
  })

  test('cada projeto tem a própria chave', () => {
    localStorage.setItem('board-view:p1', 'tree')
    expect(readBoardView('p2')).toBe('kanban')
  })
})

describe('persistBoardView', () => {
  test('grava a visão na chave do projeto', () => {
    persistBoardView('p1', 'unified')
    expect(localStorage.getItem('board-view:p1')).toBe('unified')
    expect(localStorage.getItem('board-view:p2')).toBeNull()
  })

  test('sem projeto não grava nada', () => {
    persistBoardView(undefined, 'tree')
    expect(localStorage.length).toBe(0)
  })

  test('grava mesmo com sessão do Azy Agent ativa: só a escolha do usuário chega aqui', () => {
    sessionStorage.setItem('azy-board:view-session:p1', '{}')
    persistBoardView('p1', 'tree')
    expect(localStorage.getItem('board-view:p1')).toBe('tree')
  })
})

describe('storage indisponível', () => {
  test('ler e gravar com localStorage bloqueado não lança erro e lê kanban', () => {
    const real = window.localStorage
    const falha = () => { throw new DOMException('bloqueado', 'SecurityError') }
    const falso = { getItem: falha, setItem: falha, removeItem: falha, clear: falha, key: falha, length: 0 }
    Object.defineProperty(window, 'localStorage', { value: falso, configurable: true })
    Object.defineProperty(globalThis, 'localStorage', { value: falso, configurable: true })
    try {
      expect(() => localStorage.setItem('x', 'y')).toThrow()
      expect(readBoardView('p1')).toBe('kanban')
      expect(() => persistBoardView('p1', 'tree')).not.toThrow()
    } finally {
      Object.defineProperty(window, 'localStorage', { value: real, configurable: true })
      Object.defineProperty(globalThis, 'localStorage', { value: real, configurable: true })
    }
  })
})
