import { describe, expect, test } from 'bun:test'
import { SETTINGS_GROUPS, settingsGroupFromHash, visibleSettingsSections } from './settingsNavigation'

// P9 — regras puras da navegação de Configurações (grupos, hash e disponibilidade).

describe('grupos de configuração', () => {
  test('cinco grupos, na ordem, cobrindo as 13 seções uma única vez', () => {
    expect(SETTINGS_GROUPS.map(group => group.id)).toEqual(['geral', 'pessoas', 'fluxo', 'entrega', 'integracoes'])
    expect(SETTINGS_GROUPS.map(group => group.labelKey)).toEqual([
      'settingsGroupGeneral', 'settingsGroupPeople', 'settingsGroupWorkflow', 'settingsGroupDelivery', 'integrations',
    ])
    const sections = SETTINGS_GROUPS.flatMap(group => group.sections)
    expect(sections).toHaveLength(13)
    expect(new Set(sections).size).toBe(13)
  })

  test('hash válido escolhe o grupo; ausente, vazio ou inválido cai em Geral', () => {
    expect(settingsGroupFromHash('#entrega')).toBe('entrega')
    expect(settingsGroupFromHash('integracoes')).toBe('integracoes')
    expect(settingsGroupFromHash('')).toBe('geral')
    expect(settingsGroupFromHash('#')).toBe('geral')
    expect(settingsGroupFromHash('#Pessoas')).toBe('geral')
    expect(settingsGroupFromHash('#modules')).toBe('geral')
  })

  test('Módulos só aparece em board hierárquico', () => {
    expect(visibleSettingsSections('entrega', 'HIERARCHICAL')).toEqual(['planning', 'modules', 'sprints', 'versions', 'cost-centers'])
    expect(visibleSettingsSections('entrega', 'SIMPLE')).toEqual(['planning', 'sprints', 'versions', 'cost-centers'])
    expect(visibleSettingsSections('geral', 'SIMPLE')).toEqual(['board-format', 'appearance', 'visibility'])
  })
})
