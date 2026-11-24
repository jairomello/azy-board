import type { CSSProperties } from 'react'

/**
 * Posição fixa de um popover desenhado no <body>, abaixo do elemento âncora: em
 * telas estreitas (< 640 px) ocupa a largura com 16 px de margem; nas largas
 * alinha à âncora sem passar da borda direita. A altura termina 16 px antes do
 * fim da tela. Usado por Exibir, Filtros e pelo resumo compacto dos filtros.
 */
export function popoverBelow(anchor: HTMLElement, width: number): CSSProperties {
  const rect = anchor.getBoundingClientRect()
  const gutter = 16
  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight
  const top = Math.round(rect.bottom + 8)
  const maxHeight = Math.max(160, viewportHeight - top - gutter)
  if (viewportWidth < 640) return { position: 'fixed', top, left: gutter, right: gutter, maxHeight, zIndex: 60 }
  const left = Math.round(Math.min(Math.max(rect.left, gutter), viewportWidth - width - gutter))
  return { position: 'fixed', top, left, width, maxHeight, zIndex: 60 }
}
