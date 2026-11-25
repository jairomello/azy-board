// PB2 (card T88) — com en/es baixados sob demanda, duas trocas seguidas podem
// terminar fora de ordem. Vale a última escolha (refutação do PB2: ES depois PT
// com o ES ainda baixando deixava a tela em ES e a preferência em PT).
import { expect, test } from 'bun:test'
import i18n, { changeLanguageTo, i18nReady, LAZY_LANGUAGES } from './index'

function adiado<T>(carregar: () => Promise<T>) {
  let liberar!: () => void
  const portao = new Promise<void>(resolve => { liberar = resolve })
  return { carregar: async () => { await portao; return carregar() }, liberar: () => liberar() }
}

test('a última troca pedida vence, mesmo que um idioma anterior termine de baixar depois (PB2)', async () => {
  await i18nReady
  const es = adiado(LAZY_LANGUAGES.es!)
  const en = adiado(LAZY_LANGUAGES.en!)
  LAZY_LANGUAGES.es = es.carregar
  LAZY_LANGUAGES.en = en.carregar

  // ES (lento) e logo depois PT (embutido).
  const paraEs = changeLanguageTo('es')
  await changeLanguageTo('pt-BR')
  expect(i18n.language).toBe('pt-BR')
  es.liberar()
  await paraEs
  expect(i18n.language).toBe('pt-BR')
  expect(i18n.t('board:viewTree')).toBe('Árvore')

  // EN (lento) e logo depois ES (já baixado): termina em ES, não em EN.
  const paraEn = changeLanguageTo('en')
  await changeLanguageTo('es')
  expect(i18n.language).toBe('es')
  en.liberar()
  await paraEn
  expect(i18n.language).toBe('es')
  expect(i18n.t('board:viewTree')).toBe('Árbol')
})
