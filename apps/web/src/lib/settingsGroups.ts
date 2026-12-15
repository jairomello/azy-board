// Fonte única dos grupos de Configurações: ordem, ids, seções e chave de rótulo
// no namespace `settings`. O AppShell usa a mesma lista para montar o submenu da
// sidebar, sem repetir a ordem em outro lugar.

export type SettingsGroupId = 'geral' | 'pessoas' | 'fluxo' | 'entrega' | 'integracoes'

export type SettingsSectionId =
  | 'board-format' | 'appearance' | 'visibility'
  | 'manager' | 'members-squads'
  | 'columns' | 'checklists'
  | 'planning' | 'modules' | 'sprints' | 'versions' | 'cost-centers'
  | 'integrations'

export interface SettingsGroupDefinition {
  id: SettingsGroupId
  /** Chave i18n no namespace `settings`. */
  labelKey: string
  sections: readonly SettingsSectionId[]
}

/** Grupos na ordem da navegação, com as seções na ordem em que aparecem. */
export const SETTINGS_GROUPS: ReadonlyArray<SettingsGroupDefinition> = [
  { id: 'geral', labelKey: 'settingsGroupGeneral', sections: ['board-format', 'appearance', 'visibility'] },
  { id: 'pessoas', labelKey: 'settingsGroupPeople', sections: ['manager', 'members-squads'] },
  { id: 'fluxo', labelKey: 'settingsGroupWorkflow', sections: ['columns', 'checklists'] },
  { id: 'entrega', labelKey: 'settingsGroupDelivery', sections: ['planning', 'modules', 'sprints', 'versions', 'cost-centers'] },
  { id: 'integracoes', labelKey: 'integrations', sections: ['integrations'] },
]

export const DEFAULT_SETTINGS_GROUP: SettingsGroupId = 'geral'

/** Grupo ativo a partir do hash da URL; hash ausente ou inválido cai em Geral. */
export function settingsGroupFromHash(hash: string): SettingsGroupId {
  const id = hash.replace(/^#/, '')
  return SETTINGS_GROUPS.some(group => group.id === id) ? id as SettingsGroupId : DEFAULT_SETTINGS_GROUP
}
