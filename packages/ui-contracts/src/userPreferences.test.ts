import { describe, expect, test } from 'bun:test'
import {
  CARD_OPEN_MODES,
  DEFAULT_CARD_OPEN_MODE,
  DEFAULT_KEYBOARD_SHORTCUT_KEYS,
  DEFAULT_KEYBOARD_SHORTCUTS,
  isCardOpenMode,
  isKeyboardShortcutAction,
  isValidShortcutCombo,
  KEYBOARD_SHORTCUT_ACTIONS,
  keyboardShortcutIssues,
  normalizeKeyboardShortcuts,
  parseStoredKeyboardShortcuts,
  resolveKeyboardShortcutKeys,
  serializeKeyboardShortcuts,
} from './userPreferences'

// P2 — base das preferências do usuário no servidor. Este módulo é a fonte
// única (API + web) da lista de ações de atalho, dos padrões e do validador.

describe('modo de abertura do card', () => {
  test('aceita só modal e drawer, com modal como padrão (comportamento de hoje)', () => {
    expect([...CARD_OPEN_MODES]).toEqual(['modal', 'drawer'])
    expect(DEFAULT_CARD_OPEN_MODE).toBe('modal')
    expect(isCardOpenMode('modal')).toBe(true)
    expect(isCardOpenMode('drawer')).toBe(true)
    for (const valor of ['Modal', 'side', '', null, undefined, 1]) expect(isCardOpenMode(valor)).toBe(false)
  })
})

describe('ações e padrões dos atalhos', () => {
  test('lista exata de ações, na ordem do produto', () => {
    expect([...KEYBOARD_SHORTCUT_ACTIONS]).toEqual([
      'create', 'filters', 'clearFilters', 'display', 'density', 'viewKanban',
      'viewUnified', 'viewTree', 'move', 'cardMode', 'agent', 'help',
    ])
  })

  test('padrões combinados com o produto', () => {
    expect(DEFAULT_KEYBOARD_SHORTCUT_KEYS).toEqual({
      create: 'C', filters: 'F', clearFilters: 'Shift+F', display: 'E', density: 'D',
      viewKanban: '1', viewUnified: '2', viewTree: '3', move: 'M', cardMode: 'V', agent: 'A', help: '?',
    })
    expect(DEFAULT_KEYBOARD_SHORTCUTS).toEqual({ enabled: true, keys: {} })
  })

  test('os padrões são válidos entre si (sem tecla repetida)', () => {
    expect(keyboardShortcutIssues(DEFAULT_KEYBOARD_SHORTCUTS)).toEqual([])
    expect(keyboardShortcutIssues({ enabled: true, keys: { ...DEFAULT_KEYBOARD_SHORTCUT_KEYS } })).toEqual([])
  })

  test('reconhece só as ações conhecidas', () => {
    for (const acao of KEYBOARD_SHORTCUT_ACTIONS) expect(isKeyboardShortcutAction(acao)).toBe(true)
    for (const valor of ['Create', 'delete', '', 'toString', '__proto__', 3]) expect(isKeyboardShortcutAction(valor)).toBe(false)
  })
})

describe('combinação de teclas', () => {
  test('aceita letra maiúscula, Shift+letra, dígito e os quatro símbolos', () => {
    for (const combo of ['A', 'Z', 'C', 'Shift+A', 'Shift+Z', '0', '9', '?', '/', '.', ',']) {
      expect(isValidShortcutCombo(combo)).toBe(true)
    }
  })

  test('recusa minúscula, modificadores Ctrl/Cmd/Alt, Shift fora de letra e combinações compostas', () => {
    for (const combo of [
      'a', 'shift+A', 'Shift+a', 'Ctrl+C', 'Cmd+C', 'Meta+C', 'Alt+C', 'Control+C', 'Option+C',
      'Shift+1', 'Shift+?', 'Shift+', 'Shift+Shift+A', 'AB', 'F1', 'Enter', 'Escape', ' ', '',
      ';', '-', '=', 'Ç', 'É', 'A ', ' A', 'Shift + A', 'Ctrl+Shift+A',
    ]) {
      expect(isValidShortcutCombo(combo)).toBe(false)
    }
  })

  test('recusa valores que não são texto', () => {
    for (const valor of [null, undefined, 1, true, {}, ['A']]) expect(isValidShortcutCombo(valor)).toBe(false)
  })
})

describe('validador do objeto de atalhos', () => {
  test('aceita objeto válido com overrides', () => {
    expect(keyboardShortcutIssues({ enabled: false, keys: { create: 'N', help: '/' } })).toEqual([])
  })

  test('aceita troca de teclas entre duas ações (o conflito é avaliado no mapa resolvido)', () => {
    expect(keyboardShortcutIssues({ enabled: true, keys: { create: 'F', filters: 'C' } })).toEqual([])
  })

  test('recusa ação desconhecida', () => {
    const issues = keyboardShortcutIssues({ enabled: true, keys: { delete: 'X' } })
    expect(issues.map(issue => issue.code)).toEqual(['UNKNOWN_ACTION'])
    expect(issues[0]?.actionId).toBe('delete')
  })

  test('recusa combinação inválida', () => {
    const issues = keyboardShortcutIssues({ enabled: true, keys: { create: 'Ctrl+C' } })
    expect(issues.map(issue => issue.code)).toEqual(['INVALID_COMBO'])
    expect(issues[0]).toMatchObject({ actionId: 'create', combo: 'Ctrl+C' })
  })

  test('recusa duas ações com a mesma tecla entre overrides', () => {
    const issues = keyboardShortcutIssues({ enabled: true, keys: { create: 'X', move: 'X' } })
    expect(issues.map(issue => issue.code)).toEqual(['DUPLICATE_COMBO'])
    expect(issues[0]).toMatchObject({ combo: 'X' })
  })

  test('recusa override que colide com o padrão de outra ação', () => {
    const issues = keyboardShortcutIssues({ enabled: true, keys: { create: 'F' } })
    expect(issues.map(issue => issue.code)).toEqual(['DUPLICATE_COMBO'])
    expect(issues[0]).toMatchObject({ actionId: 'create', combo: 'F', conflictsWith: 'filters' })
  })

  test('Shift+F e F são teclas diferentes', () => {
    expect(keyboardShortcutIssues({ enabled: true, keys: { create: 'Shift+C' } })).toEqual([])
  })

  test('recusa formato inválido: sem enabled, enabled não booleano, keys ausente, campo extra, não objeto', () => {
    for (const valor of [
      null, undefined, 'x', [], { keys: {} }, { enabled: 'sim', keys: {} }, { enabled: true },
      { enabled: true, keys: [] }, { enabled: true, keys: null }, { enabled: true, keys: {}, extra: 1 },
      { enabled: true, keys: { create: 3 } },
    ]) {
      expect(keyboardShortcutIssues(valor).length).toBeGreaterThan(0)
    }
  })
})

describe('normalização, resolução e armazenamento', () => {
  test('normalizar guarda só o que difere do padrão', () => {
    expect(normalizeKeyboardShortcuts({ enabled: true, keys: { create: 'C', filters: 'G', help: '?' } }))
      .toEqual({ enabled: true, keys: { filters: 'G' } })
  })

  test('resolver combina padrões e overrides', () => {
    expect(resolveKeyboardShortcutKeys({ create: 'N' })).toEqual({ ...DEFAULT_KEYBOARD_SHORTCUT_KEYS, create: 'N' })
    expect(resolveKeyboardShortcutKeys({})).toEqual(DEFAULT_KEYBOARD_SHORTCUT_KEYS)
  })

  test('serializar devolve null para o padrão e JSON só com overrides fora dele', () => {
    expect(serializeKeyboardShortcuts({ enabled: true, keys: {} })).toBeNull()
    expect(serializeKeyboardShortcuts({ enabled: true, keys: { create: 'C' } })).toBeNull()
    expect(JSON.parse(serializeKeyboardShortcuts({ enabled: false, keys: { create: 'C', move: 'K' } }) ?? 'null'))
      .toEqual({ enabled: false, keys: { move: 'K' } })
  })

  test('ler o armazenado: nulo/ausente/corrompido vira o padrão', () => {
    for (const bruto of [null, undefined, '', 'não é json', '[]', '42', '{"enabled":"sim","keys":{}}']) {
      expect(parseStoredKeyboardShortcuts(bruto)).toEqual({ enabled: true, keys: {} })
    }
  })

  test('ler o armazenado: aceita texto JSON ou objeto e descarta entradas inválidas', () => {
    expect(parseStoredKeyboardShortcuts('{"enabled":false,"keys":{"create":"N"}}')).toEqual({ enabled: false, keys: { create: 'N' } })
    expect(parseStoredKeyboardShortcuts({ enabled: true, keys: { create: 'N', fantasma: 'Q', move: 'Ctrl+M' } }))
      .toEqual({ enabled: true, keys: { create: 'N' } })
  })

  test('ler o armazenado: override em conflito é descartado (o padrão prevalece)', () => {
    expect(parseStoredKeyboardShortcuts({ enabled: true, keys: { create: 'F' } })).toEqual({ enabled: true, keys: {} })
    // Dois overrides com a mesma tecla: fica o da ação que vem antes na lista; a outra volta ao padrão.
    expect(parseStoredKeyboardShortcuts({ enabled: true, keys: { create: 'X', move: 'X', help: '/' } }))
      .toEqual({ enabled: true, keys: { create: 'X', help: '/' } })
    // Só a ação em conflito cai: a troca válida entre create e filters continua.
    expect(parseStoredKeyboardShortcuts({ enabled: true, keys: { create: 'F', filters: 'C', display: 'C' } }))
      .toEqual({ enabled: true, keys: { create: 'F', filters: 'C' } })
  })
})
