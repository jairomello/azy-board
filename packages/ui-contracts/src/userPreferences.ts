// P2 — preferências do usuário guardadas no servidor (decisão Q-1), com cópia
// no navegador. Fonte única, consumida pela API (validação e persistência) e
// pelo web (AuthContext e useUserPreferences): lista de ações de atalho,
// padrões e validador ficam só aqui.

// ── Modo de abertura do detalhe do card ─────────────────────────────────────
// `modal` (centralizado) é o comportamento de hoje; `drawer` é a cortina lateral.
export const CARD_OPEN_MODES = ['modal', 'drawer'] as const
export type CardOpenMode = (typeof CARD_OPEN_MODES)[number]
export const DEFAULT_CARD_OPEN_MODE: CardOpenMode = 'modal'

export function isCardOpenMode(value: unknown): value is CardOpenMode {
  return typeof value === 'string' && (CARD_OPEN_MODES as readonly string[]).includes(value)
}

// ── Atalhos de teclado ──────────────────────────────────────────────────────
export const KEYBOARD_SHORTCUT_ACTIONS = [
  'create',
  'filters',
  'clearFilters',
  'display',
  'density',
  'viewKanban',
  'viewUnified',
  'viewTree',
  'move',
  'cardMode',
  'agent',
  'help',
] as const
export type KeyboardShortcutAction = (typeof KEYBOARD_SHORTCUT_ACTIONS)[number]

export const DEFAULT_KEYBOARD_SHORTCUT_KEYS: Readonly<Record<KeyboardShortcutAction, string>> = Object.freeze({
  create: 'C',
  filters: 'F',
  clearFilters: 'Shift+F',
  display: 'E',
  density: 'D',
  viewKanban: '1',
  viewUnified: '2',
  viewTree: '3',
  move: 'M',
  cardMode: 'V',
  agent: 'A',
  help: '?',
})

/** Mapa parcial ação → combinação; só o que o usuário trocou. */
export type KeyboardShortcutKeys = Partial<Record<KeyboardShortcutAction, string>>

/** Formato salvo no servidor e na cópia local: `keys` guarda só overrides. */
export interface KeyboardShortcutsPreference {
  enabled: boolean
  keys: KeyboardShortcutKeys
}

export const DEFAULT_KEYBOARD_SHORTCUTS: Readonly<KeyboardShortcutsPreference> = Object.freeze({ enabled: true, keys: Object.freeze({}) })

/**
 * Combinação válida: letra maiúscula A–Z, opcionalmente com `Shift+`; ou um
 * dígito 0–9; ou um dos símbolos `?` `/` `.` `,`. Sem Ctrl/Cmd/Alt: atalhos
 * de uma tecla não disputam os atalhos do navegador e do sistema.
 */
export const KEYBOARD_SHORTCUT_COMBO_PATTERN = /^(?:(?:Shift\+)?[A-Z]|[0-9]|[?/.,])$/

export function isKeyboardShortcutAction(value: unknown): value is KeyboardShortcutAction {
  return typeof value === 'string' && (KEYBOARD_SHORTCUT_ACTIONS as readonly string[]).includes(value)
}

export function isValidShortcutCombo(value: unknown): value is string {
  return typeof value === 'string' && KEYBOARD_SHORTCUT_COMBO_PATTERN.test(value)
}

export type KeyboardShortcutIssueCode = 'INVALID_SHAPE' | 'UNKNOWN_ACTION' | 'INVALID_COMBO' | 'DUPLICATE_COMBO'

export interface KeyboardShortcutIssue {
  code: KeyboardShortcutIssueCode
  message: string
  /** Caminho relativo ao objeto de atalhos (ex.: `['keys', 'create']`). */
  path: string[]
  actionId?: string
  combo?: string
  conflictsWith?: KeyboardShortcutAction
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Mapa resolvido: padrões + overrides (só overrides válidos devem chegar aqui). */
export function resolveKeyboardShortcutKeys(overrides: KeyboardShortcutKeys): Record<KeyboardShortcutAction, string> {
  const resolved = { ...DEFAULT_KEYBOARD_SHORTCUT_KEYS } as Record<KeyboardShortcutAction, string>
  for (const action of KEYBOARD_SHORTCUT_ACTIONS) {
    const combo = overrides[action]
    if (combo !== undefined) resolved[action] = combo
  }
  return resolved
}

/**
 * Conflitos no mapa resolvido: duas ações com a mesma tecla. O conflito é
 * medido depois de aplicar os padrões, então trocar as teclas de duas ações
 * entre si é aceito e usar a tecla padrão de outra ação é recusado.
 */
function duplicateIssues(overrides: KeyboardShortcutKeys): KeyboardShortcutIssue[] {
  const resolved = resolveKeyboardShortcutKeys(overrides)
  const owner = new Map<string, KeyboardShortcutAction>()
  const issues: KeyboardShortcutIssue[] = []
  for (const action of KEYBOARD_SHORTCUT_ACTIONS) {
    const combo = resolved[action]
    const first = owner.get(combo)
    if (first === undefined) {
      owner.set(combo, action)
      continue
    }
    // Aponta para a ação que o usuário trocou (override), não para o padrão.
    const blamed = overrides[action] !== undefined ? action : first
    const other = blamed === action ? first : action
    issues.push({
      code: 'DUPLICATE_COMBO',
      message: `A tecla ${combo} já está em uso por outra ação (${other}).`,
      path: ['keys', blamed],
      actionId: blamed,
      combo,
      conflictsWith: other,
    })
  }
  return issues
}

/**
 * Validador único do objeto de atalhos `{ enabled, keys }`. Devolve a lista de
 * problemas (vazia quando válido). Recusa formato errado, campo extra, ação
 * desconhecida, combinação inválida e duas ações com a mesma tecla.
 */
export function keyboardShortcutIssues(value: unknown): KeyboardShortcutIssue[] {
  if (!isPlainObject(value)) {
    return [{ code: 'INVALID_SHAPE', message: 'Atalhos devem ser um objeto { enabled, keys }.', path: [] }]
  }
  const issues: KeyboardShortcutIssue[] = []
  for (const key of Object.keys(value)) {
    if (key !== 'enabled' && key !== 'keys') issues.push({ code: 'INVALID_SHAPE', message: `Campo desconhecido em atalhos: ${key}.`, path: [key] })
  }
  if (typeof value.enabled !== 'boolean') {
    issues.push({ code: 'INVALID_SHAPE', message: 'Atalhos: enabled deve ser verdadeiro ou falso.', path: ['enabled'] })
  }
  if (!isPlainObject(value.keys)) {
    issues.push({ code: 'INVALID_SHAPE', message: 'Atalhos: keys deve ser um mapa ação → tecla.', path: ['keys'] })
    return issues
  }
  const valid: KeyboardShortcutKeys = {}
  for (const [actionId, combo] of Object.entries(value.keys)) {
    if (!isKeyboardShortcutAction(actionId)) {
      issues.push({ code: 'UNKNOWN_ACTION', message: `Ação de atalho desconhecida: ${actionId}.`, path: ['keys', actionId], actionId })
      continue
    }
    if (!isValidShortcutCombo(combo)) {
      issues.push({
        code: 'INVALID_COMBO',
        message: `Tecla inválida para ${actionId}: use uma letra (A–Z, com ou sem Shift), um dígito ou ? / . ,`,
        path: ['keys', actionId],
        actionId,
        combo: typeof combo === 'string' ? combo : String(combo),
      })
      continue
    }
    valid[actionId] = combo
  }
  issues.push(...duplicateIssues(valid))
  return issues
}

/** Remove overrides iguais ao padrão: o que se guarda é só o que difere. */
export function normalizeKeyboardShortcuts(preference: KeyboardShortcutsPreference): KeyboardShortcutsPreference {
  const keys: KeyboardShortcutKeys = {}
  for (const action of KEYBOARD_SHORTCUT_ACTIONS) {
    const combo = preference.keys[action]
    if (combo !== undefined && combo !== DEFAULT_KEYBOARD_SHORTCUT_KEYS[action]) keys[action] = combo
  }
  return { enabled: preference.enabled, keys }
}

/** Texto para a coluna do banco; `null` quando igual ao padrão. */
export function serializeKeyboardShortcuts(preference: KeyboardShortcutsPreference): string | null {
  const normalized = normalizeKeyboardShortcuts(preference)
  if (normalized.enabled === DEFAULT_KEYBOARD_SHORTCUTS.enabled && Object.keys(normalized.keys).length === 0) return null
  return JSON.stringify(normalized)
}

/**
 * Leitura tolerante (banco, resposta da API ou cópia local): aceita texto JSON
 * ou objeto; formato inválido vira o padrão; entradas inválidas e overrides em
 * conflito são descartados (o padrão daquela ação prevalece).
 */
export function parseStoredKeyboardShortcuts(raw: unknown): KeyboardShortcutsPreference {
  let value: unknown = raw
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw)
    } catch {
      return { enabled: DEFAULT_KEYBOARD_SHORTCUTS.enabled, keys: {} }
    }
  }
  if (!isPlainObject(value) || typeof value.enabled !== 'boolean') {
    return { enabled: DEFAULT_KEYBOARD_SHORTCUTS.enabled, keys: {} }
  }
  const keys: KeyboardShortcutKeys = {}
  if (isPlainObject(value.keys)) {
    for (const action of KEYBOARD_SHORTCUT_ACTIONS) {
      const combo = value.keys[action]
      if (isValidShortcutCombo(combo)) keys[action] = combo
    }
  }
  // Descarta só o override culpado de cada conflito (a ação afetada volta ao
  // padrão) até o mapa resolvido ficar sem repetição. Não apaga o outro lado:
  // isso faria um override válido colidir com um padrão e cair em cascata.
  // Termina: cada volta remove ao menos um override (padrões nunca se repetem).
  for (let issues = duplicateIssues(keys); issues.length > 0; issues = duplicateIssues(keys)) {
    delete keys[issues[0]!.actionId as KeyboardShortcutAction]
  }
  return normalizeKeyboardShortcuts({ enabled: value.enabled, keys })
}
