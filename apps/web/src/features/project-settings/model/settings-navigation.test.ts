import { describe, expect, test } from 'bun:test'
import {
  SETTINGS_GROUPS,
  highlightSettingsText,
  matchesSettingsQuery,
  settingsGroupFromHash,
  visibleSettingsSections,
} from './settingsNavigation'

// P9 — regras puras da navegação de Configurações (grupos, hash e busca).

describe('grupos de configuração', () => {
  test('cinco grupos, na ordem, cobrindo as 13 seções uma única vez', () => {
    expect(SETTINGS_GROUPS.map(group => group.id)).toEqual(['geral', 'pessoas', 'fluxo', 'entrega', 'integracoes'])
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

describe('busca de configuração', () => {
  const secao = { title: 'Módulos', description: 'Agrupamentos de épicos no board.', keywords: 'organização webhook' }

  test('casa título, descrição ou palavra-chave, sem caixa e sem acento', () => {
    expect(matchesSettingsQuery(secao, 'MODU')).toBe(true)
    expect(matchesSettingsQuery(secao, 'epicos')).toBe(true)
    expect(matchesSettingsQuery(secao, 'organizacao')).toBe(true)
    expect(matchesSettingsQuery(secao, '  webhook  ')).toBe(true)
    expect(matchesSettingsQuery(secao, 'sprint')).toBe(false)
  })

  test('termo vazio ou só com espaços não casa nada', () => {
    expect(matchesSettingsQuery(secao, '')).toBe(false)
    expect(matchesSettingsQuery(secao, '   ')).toBe(false)
  })

  test('destaca todas as ocorrências preservando o texto original (acentos e caixa)', () => {
    expect(highlightSettingsText('Versões e versoes', 'versoes')).toEqual([
      { text: 'Versões', match: true },
      { text: ' e ', match: false },
      { text: 'versoes', match: true },
    ])
    expect(highlightSettingsText('Centros de Custo', 'custo')).toEqual([
      { text: 'Centros de ', match: false },
      { text: 'Custo', match: true },
    ])
  })

  test('sem termo ou sem ocorrência devolve o texto inteiro sem marca', () => {
    expect(highlightSettingsText('Sprints', '')).toEqual([{ text: 'Sprints', match: false }])
    expect(highlightSettingsText('Sprints', 'xyz')).toEqual([{ text: 'Sprints', match: false }])
  })
})
