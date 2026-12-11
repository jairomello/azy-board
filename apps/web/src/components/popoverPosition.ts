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

/**
 * Submenu ao lado de um painel (filtros: nível 2 ao lado do nível 1), com o topo
 * alinhado à linha que o abriu. À direita quando cabe; senão à esquerda; sem
 * espaço dos dois lados (ex.: celular), sobrepõe o próprio painel.
 */
export function popoverBeside(panel: HTMLElement, row: Element | null, width: number): CSSProperties {
  const box = panel.getBoundingClientRect()
  const gutter = 16
  const gap = 6
  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight
  const panelWidth = box.width || width
  const minHeight = Math.min(240, viewportHeight - 2 * gutter)
  let left = box.right + gap
  if (left + panelWidth > viewportWidth - gutter) left = box.left - gap - panelWidth
  if (viewportWidth < 640 || left < gutter) {
    const top = Math.round(box.top)
    return { position: 'fixed', top, left: Math.round(box.left), width: box.width || undefined, maxHeight: Math.max(160, viewportHeight - top - gutter), zIndex: 61 }
  }
  const anchor = row ? row.getBoundingClientRect().top - gap : box.top
  const top = Math.round(Math.max(gutter, Math.min(anchor, viewportHeight - gutter - minHeight)))
  return { position: 'fixed', top, left: Math.round(left), width: panelWidth, maxHeight: Math.max(160, viewportHeight - top - gutter), zIndex: 61 }
}
