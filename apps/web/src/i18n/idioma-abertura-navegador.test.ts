// PB2 (card T88) — 5ª refutação: sem escolha salva, vale o idioma do navegador
// (happy-dom informa en-US), e ele passa a ser a escolha guardada, como na main.
import '../test/setup'
import { expect, test } from 'bun:test'

localStorage.removeItem('language')
const { default: i18n, i18nReady } = await import('./index')
const salvoLogoAposInit = localStorage.getItem('language')

test('sem escolha salva, abre no idioma do navegador (PB2)', async () => {
  expect(navigator.language).toBe('en-US')
  expect(salvoLogoAposInit).toBeNull()
  await i18nReady
  expect(i18n.language).toBe('en-US')
  expect(i18n.t('board:viewTree')).toBe('Tree')
  expect(localStorage.getItem('language')).toBe('en-US')
  localStorage.removeItem('language')
})
