import { describe, expect, test } from 'bun:test'
import { canAccessAdmin, canAccessProjectSettings, canCreateProject, canManageProjectSettings } from './permissions'

describe('visibilidade por grupo', () => {
  test('administração é exclusiva de Admin e Root', () => {
    expect(canAccessAdmin('TEAM_MEMBER')).toBe(false)
    expect(canAccessAdmin('MANAGER')).toBe(false)
    expect(canAccessAdmin('ADMIN')).toBe(true)
    expect(canAccessAdmin('ROOT')).toBe(true)
  })

  test('todos os grupos acessam as configurações, mas só Gerente, Admin e Root administram', () => {
    expect(canCreateProject('MANAGER')).toBe(true)
    expect(canAccessProjectSettings('MANAGER')).toBe(true)
    expect(canAccessProjectSettings('TEAM_MEMBER')).toBe(true)
    expect(canAccessProjectSettings(undefined)).toBe(false)
    expect(canCreateProject('TEAM_MEMBER')).toBe(false)
    expect(canManageProjectSettings('TEAM_MEMBER')).toBe(false)
    expect(canManageProjectSettings('MANAGER')).toBe(true)
    expect(canManageProjectSettings('ADMIN')).toBe(true)
    expect(canManageProjectSettings('ROOT')).toBe(true)
  })
})
