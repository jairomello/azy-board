import { describe, expect, test } from 'bun:test'
import { parseSetupOptions } from './setupOptions'

describe('opções do setup', () => {
  test('default desabilita notificações', () => {
    expect(parseSetupOptions([], {}).notificationsEnabled).toBe(false)
  })

  test('flag de habilitação vence o ambiente', () => {
    expect(parseSetupOptions(['--notifications'], { AZYBOARD_NOTIFICATIONS_ENABLED: 'false' }).notificationsEnabled).toBe(true)
  })

  test('flag de desabilitação vence o ambiente', () => {
    expect(parseSetupOptions(['--no-notifications'], { AZYBOARD_NOTIFICATIONS_ENABLED: 'true' }).notificationsEnabled).toBe(false)
  })

  test('ambiente aceita valores verdadeiros', () => {
    for (const value of ['1', 'true', 'yes', 'on', 'TRUE']) {
      expect(parseSetupOptions([], { AZYBOARD_NOTIFICATIONS_ENABLED: value }).notificationsEnabled).toBe(true)
    }
    expect(parseSetupOptions([], { AZYBOARD_NOTIFICATIONS_ENABLED: '0' }).notificationsEnabled).toBe(false)
  })

  test('flags não deslocam os argumentos posicionais', () => {
    expect(parseSetupOptions(['--notifications', 'Empresa', 'empresa', 'admin@example.com', 'Senha!123'], {}).args).toEqual([
      'Empresa', 'empresa', 'admin@example.com', 'Senha!123',
    ])
  })
})
