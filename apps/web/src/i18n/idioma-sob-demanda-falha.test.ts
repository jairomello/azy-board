// PB2 (card T88) — o que o usuário vê quando a tradução sob demanda não chega.
// Um teste sequencial: cada idioma é usado uma vez, porque falha de carga fica
// registrada no i18next (como no navegador, que guarda a falha do import).
import { expect, test } from 'bun:test'
import i18n, { i18nReady, LAZY_LANGUAGES, NAMESPACES } from './index'

test('chunk do idioma que falha, some ou vem incompleto: a troca termina e a tela usa o pt-BR (PB2)', async () => {
  await i18nReady

  // Em produção a recuperação de build obsoleto faz o import resolver como
  // undefined em vez de rejeitar (refutação do PB2: tela branca permanente).
  let chamadasEs = 0
  LAZY_LANGUAGES.es = async () => { chamadasEs += 1; return undefined }
  await i18n.changeLanguage('es')
  expect(chamadasEs).toBeGreaterThan(0)
  expect(i18n.hasResourceBundle('es', 'board')).toBe(false)
  expect(i18n.t('board:viewTree')).toBe('Árvore')

  // Rede falhou (import rejeitado): mesmo desfecho.
  await i18n.changeLanguage('pt-BR')
  let chamadasEn = 0
  LAZY_LANGUAGES.en = () => { chamadasEn += 1; return Promise.reject(new Error('chunk indisponível')) }
  await i18n.changeLanguage('en')
  expect(chamadasEn).toBeGreaterThan(0)
  expect(i18n.t('board:viewTree')).toBe('Árvore')

  // Idioma chegou sem uma chave: só ela cai no pt-BR. (Idioma fictício para não
  // reaproveitar o estado de falha dos anteriores.)
  LAZY_LANGUAGES.fr = async () => ({
    default: { ...Object.fromEntries(NAMESPACES.map(namespace => [namespace, {}])), board: { viewBoard: 'Tableau' } } as never,
  })
  await i18n.changeLanguage('fr')
  expect(i18n.t('board:viewBoard')).toBe('Tableau')
  expect(i18n.t('board:viewTree')).toBe('Árvore')
})
