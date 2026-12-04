// PB2 (card T88) — detecção na abertura, preferência da conta e seletor passam
// pelo mesmo caminho, e vale o último pedido mesmo com os três chunks lentos
// (refutação do PB2, rodada 4: dispositivo en lento, conta es lenta, clique em
// PT; quando o es chegava, a tela virava es com servidor e localStorage em PT).
import '../test/setup'
import { expect, test } from 'bun:test'
import * as bunTest from 'bun:test'

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module
const vazio = { common: {}, auth: {}, settings: {}, assistant: {}, dashboard: {} }
let liberarEn!: () => void
let liberarEs!: () => void
const portaoEn = new Promise<void>(resolve => { liberarEn = resolve })
const portaoEs = new Promise<void>(resolve => { liberarEs = resolve })
mockModule('./resources/en', async () => { await portaoEn; return { default: { ...vazio, board: { viewTree: 'Tree' } } } })
mockModule('./resources/es', async () => { await portaoEs; return { default: { ...vazio, board: { viewTree: 'Árbol' } } } })

localStorage.setItem('language', 'en')
const { default: i18n, changeLanguageTo, i18nReady } = await import('./index')

test('dispositivo en lento, conta es lenta e clique em PT: termina em PT (PB2)', async () => {
  // Abertura: começa em pt-BR enquanto o en detectado baixa.
  expect(i18n.language).toBe('pt-BR')

  const conta = changeLanguageTo('es')
  const clique = changeLanguageTo('pt-BR')
  await clique
  expect(i18n.language).toBe('pt-BR')

  liberarEn()
  await i18nReady
  liberarEs()
  await conta
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(i18n.language).toBe('pt-BR')
  expect(i18n.t('board:viewTree')).toBe('Árvore')
  localStorage.removeItem('language')
})
