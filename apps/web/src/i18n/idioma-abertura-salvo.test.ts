// PB2 (card T88) — 5ª refutação: o idioma salvo no navegador vale na abertura.
// A inicialização em pt-BR não pode gravar 'pt-BR' por cima da escolha salva antes
// de a detecção ler o localStorage (o app abria sempre em português e apagava a
// escolha, inclusive no /login do fluxo OAuth do MCP).
import '../test/setup'
import { expect, test } from 'bun:test'

localStorage.setItem('language', 'es')
const { default: i18n, i18nReady } = await import('./index')
const salvoLogoAposInit = localStorage.getItem('language')

test('abre no idioma salvo no navegador e não apaga a escolha (PB2)', async () => {
  expect(salvoLogoAposInit).toBe('es')
  await i18nReady
  expect(i18n.language).toBe('es')
  expect(i18n.t('board:viewTree')).toBe('Árbol')
  expect(localStorage.getItem('language')).toBe('es')
  localStorage.removeItem('language')
})
