// PB2 (card T88) — só o idioma em uso é baixado. O pt-BR vem embutido (padrão e
// reserva); en e es chegam sob demanda quando o idioma é escolhido.
//
// Um teste sequencial por arquivo: idioma baixado não volta a "não baixado", e
// o `--isolate` dá a cada arquivo um i18n novo. Assim a ordem dos testes não
// interfere no que se mede. A falha de rede fica em idioma-sob-demanda-falha.test.ts.
import { expect, test } from 'bun:test'
import i18n, { i18nReady, NAMESPACES } from './index'

const baixado = (idioma: string) => NAMESPACES.some(namespace => i18n.hasResourceBundle(idioma, namespace))

// Estado logo após a importação, antes de qualquer espera.
const naImportacao = { idioma: i18n.language, arvore: i18n.t('board:viewTree'), en: baixado('en'), es: baixado('es') }

test('pt-BR embutido; en e es baixados só quando escolhidos, um de cada vez (PB2)', async () => {
  // pt-BR responde já na importação, sem esperar rede; en e es não vêm junto.
  expect(naImportacao).toEqual({ idioma: 'pt-BR', arvore: 'Árvore', en: false, es: false })
  await i18nReady
  expect(baixado('en')).toBe(false)

  // Escolher en baixa o en inteiro, inclusive as descrições do dashboard, e não o es.
  await i18n.changeLanguage('en')
  expect(i18n.language).toBe('en')
  expect(i18n.t('board:viewTree')).toBe('Tree')
  for (const namespace of NAMESPACES) expect(i18n.hasResourceBundle('en', namespace)).toBe(true)
  const descricoes = (await import('./locales/en/dashboardDescriptions.json')).default as Record<string, unknown>
  const chave = Object.keys(descricoes)[0]
  expect(i18n.t(`dashboard:${chave}`, { returnObjects: true })).toEqual(descricoes[chave])
  expect(baixado('es')).toBe(false)

  // Variante regional do navegador usa o idioma base.
  await i18n.changeLanguage('en-US')
  expect(i18n.t('board:viewTree')).toBe('Tree')

  await i18n.changeLanguage('es')
  expect(i18n.t('board:viewTree')).toBe('Árbol')

  await i18n.changeLanguage('pt-BR')
  expect(i18n.t('board:viewTree')).toBe('Árvore')
})
