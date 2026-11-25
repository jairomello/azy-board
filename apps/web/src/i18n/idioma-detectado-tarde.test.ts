// PB2 (card T88) — o idioma detectado no dispositivo (localStorage) chega
// depois da preferência da conta e não pode passar por cima dela (refutação do
// PB2: conta em pt-BR, localStorage em es, chunk do es lento → a tela virava es
// com servidor e localStorage em pt-BR).
import '../test/setup'
import { expect, test } from 'bun:test'
import * as bunTest from 'bun:test'

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module

let liberarEs!: () => void
const portaoEs = new Promise<void>(resolve => { liberarEs = resolve })
mockModule('./resources/es', async () => {
  await portaoEs
  return { default: { common: {}, auth: {}, board: { viewTree: 'Árbol' }, settings: {}, assistant: {}, dashboard: {} } }
})

localStorage.setItem('language', 'es')
const { default: i18n, changeLanguageTo, i18nReady } = await import('./index')

test('a preferência pedida vence o idioma detectado que termina de baixar depois (PB2)', async () => {
  // A inicialização está presa no chunk do es (idioma detectado).
  expect(i18n.hasResourceBundle('es', 'board')).toBe(false)

  // Chega a preferência da conta: pt-BR.
  await changeLanguageTo('pt-BR')
  expect(i18n.language).toBe('pt-BR')

  // O es detectado termina de baixar depois: a tela continua em pt-BR.
  liberarEs()
  await i18nReady
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(i18n.language).toBe('pt-BR')
  expect(i18n.t('board:viewTree')).toBe('Árvore')
  // E a escolha guardada também: o F5 seguinte abre em pt-BR, não no es atrasado.
  expect(localStorage.getItem('language')).toBe('pt-BR')
  localStorage.removeItem('language')
})
