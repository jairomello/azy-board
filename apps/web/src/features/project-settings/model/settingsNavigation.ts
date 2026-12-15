import type { BoardMode } from '@azy-board/domain'
import {
  DEFAULT_SETTINGS_GROUP,
  SETTINGS_GROUPS,
  settingsGroupFromHash,
  type SettingsGroupDefinition,
  type SettingsGroupId,
  type SettingsSectionId,
} from '../../../lib/settingsGroups'

// P9 — navegação de Configurações do projeto em grupos. A ordem e os rótulos dos
// grupos vivem em `lib/settingsGroups` porque o AppShell também monta o submenu
// da sidebar. Este módulo mantém as funções de hash e disponibilidade.

export {
  DEFAULT_SETTINGS_GROUP,
  SETTINGS_GROUPS,
  settingsGroupFromHash,
  type SettingsGroupDefinition,
  type SettingsGroupId,
  type SettingsSectionId,
}

/** Módulos só existe em board hierárquico, como na página antiga. */
export function isSettingsSectionAvailable(id: SettingsSectionId, boardMode: BoardMode) {
  return id !== 'modules' || boardMode === 'HIERARCHICAL'
}

export function visibleSettingsSections(groupId: SettingsGroupId, boardMode: BoardMode): SettingsSectionId[] {
  const group = SETTINGS_GROUPS.find(item => item.id === groupId)
  return (group?.sections ?? []).filter(id => isSettingsSectionAvailable(id, boardMode))
}
