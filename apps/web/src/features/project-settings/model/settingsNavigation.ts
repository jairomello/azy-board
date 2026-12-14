import type { BoardMode } from '@azy-board/domain'

// P9 — navegação de Configurações do projeto em grupos. Este módulo só descreve a
// casca (grupos, ordem, busca e hash); o conteúdo e as ações de cada seção continuam
// nos componentes `*SettingsSections`.

export type SettingsGroupId = 'geral' | 'pessoas' | 'fluxo' | 'entrega' | 'integracoes'

export type SettingsSectionId =
  | 'board-format' | 'appearance' | 'visibility'
  | 'manager' | 'members-squads'
  | 'columns' | 'checklists'
  | 'planning' | 'modules' | 'sprints' | 'versions' | 'cost-centers'
  | 'integrations'

/** Grupos na ordem da navegação, com as seções na ordem em que aparecem. */
export const SETTINGS_GROUPS: ReadonlyArray<{ id: SettingsGroupId; sections: readonly SettingsSectionId[] }> = [
  { id: 'geral', sections: ['board-format', 'appearance', 'visibility'] },
  { id: 'pessoas', sections: ['manager', 'members-squads'] },
  { id: 'fluxo', sections: ['columns', 'checklists'] },
  { id: 'entrega', sections: ['planning', 'modules', 'sprints', 'versions', 'cost-centers'] },
  { id: 'integracoes', sections: ['integrations'] },
]

export const DEFAULT_SETTINGS_GROUP: SettingsGroupId = 'geral'

/** Grupo ativo a partir do hash da URL; hash ausente ou inválido cai em Geral. */
export function settingsGroupFromHash(hash: string): SettingsGroupId {
  const id = hash.replace(/^#/, '')
  return SETTINGS_GROUPS.some(group => group.id === id) ? id as SettingsGroupId : DEFAULT_SETTINGS_GROUP
}

/** Módulos só existe em board hierárquico, como na página antiga. */
export function isSettingsSectionAvailable(id: SettingsSectionId, boardMode: BoardMode) {
  return id !== 'modules' || boardMode === 'HIERARCHICAL'
}

export function visibleSettingsSections(groupId: SettingsGroupId, boardMode: BoardMode): SettingsSectionId[] {
  const group = SETTINGS_GROUPS.find(item => item.id === groupId)
  return (group?.sections ?? []).filter(id => isSettingsSectionAvailable(id, boardMode))
}

export interface SettingsSectionText { title: string; description: string; keywords: string }

// Dobra caixa e acentos caractere a caractere, guardando de qual posição do texto
// original veio cada caractere dobrado — assim o destaque cai no trecho certo.
function fold(text: string) {
  let folded = ''
  const origin: number[] = []
  let index = 0
  for (const char of text) {
    const simple = char.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    for (let i = 0; i < simple.length; i++) { folded += simple[i]; origin.push(index) }
    index += char.length
  }
  origin.push(index)
  return { folded, origin }
}

export function normalizeSettingsQuery(query: string) {
  return fold(query.trim()).folded
}

export function matchesSettingsQuery(text: SettingsSectionText, query: string) {
  const needle = normalizeSettingsQuery(query)
  if (!needle) return false
  return [text.title, text.description, text.keywords].some(value => fold(value).folded.includes(needle))
}

/** Divide `text` em trechos, marcando as ocorrências de `query` (sem caixa e sem acento). */
export function highlightSettingsText(text: string, query: string): Array<{ text: string; match: boolean }> {
  const needle = normalizeSettingsQuery(query)
  if (!needle) return [{ text, match: false }]
  const { folded, origin } = fold(text)
  const parts: Array<{ text: string; match: boolean }> = []
  let cursor = 0
  let from = folded.indexOf(needle)
  while (from >= 0) {
    const start = origin[from]!
    const end = origin[from + needle.length]!
    if (start > cursor) parts.push({ text: text.slice(cursor, start), match: false })
    parts.push({ text: text.slice(start, end), match: true })
    cursor = end
    from = folded.indexOf(needle, from + needle.length)
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), match: false })
  return parts
}
