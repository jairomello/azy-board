// PB2 (card T88) — com as traduções do idioma ainda baixando, a tela não pode
// suspender: não há fronteira de Suspense acima do app, e o resultado era tela
// em branco sem limite (refutação do PB2, na abertura com o idioma detectado).
// Enquanto o idioma não chega, os textos caem no pt-BR; quando chega, trocam.
import { screen } from '../test/setup'
import { expect, test } from 'bun:test'
import { render, waitFor } from '@testing-library/react'
import { useTranslation } from 'react-i18next'
import i18n, { i18nReady, LAZY_LANGUAGES } from './index'

function Rotulo() {
  // Mesmo estado da abertura em es: o idioma pedido ainda não está baixado.
  const { t } = useTranslation('board', { lng: 'es' })
  return <span data-testid="rotulo">{t('viewTree')}</span>
}

test('traduções ainda baixando: a tela aparece em pt-BR, sem suspender, e troca quando elas chegam (PB2)', async () => {
  await i18nReady
  let liberar!: () => void
  const portao = new Promise<void>(resolve => { liberar = resolve })
  const original = LAZY_LANGUAGES.es!
  LAZY_LANGUAGES.es = async () => { await portao; return original() }
  expect(i18n.hasLoadedNamespace('board', { lng: 'es' })).toBe(false)

  // Sem fronteira de Suspense: com Suspense ligado, este render lança.
  render(<Rotulo />)
  expect(screen.getByTestId('rotulo').textContent).toBe('Árvore')

  liberar()
  await waitFor(() => expect(screen.getByTestId('rotulo').textContent).toBe('Árbol'))
})
