// PB2 (card T88) — 6ª refutação: um valor salvo com nome de propriedade de objeto
// ('constructor', '__proto__'…) não pode ser tratado como idioma com chunk próprio.
// Antes, o backend respondia com o que herdava do protótipo, o i18next lançava
// dentro do carregamento e a abertura só seguia pelo limite de 3 s.
import '../test/setup'
import { expect, test } from 'bun:test'

localStorage.setItem('language', 'constructor')
const { default: i18n, i18nReady } = await import('./index')

test('valor salvo que é nome de propriedade de objeto abre em pt-BR sem esperar (PB2)', async () => {
  const pronto = await Promise.race([i18nReady.then(() => 'pronto'), new Promise(resolve => setTimeout(() => resolve('preso'), 500))])
  expect(pronto).toBe('pronto')
  expect(i18n.t('board:viewTree')).toBe('Árvore')
  localStorage.removeItem('language')
})
