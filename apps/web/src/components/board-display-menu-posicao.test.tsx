// P5 — o menu Exibir é desenhado num portal no <body> com posição fixa calculada
// a partir do botão. Dentro da barra ele ficava preso no contexto de empilhamento
// dela (z-20 + backdrop-blur): em 390 px as faixas "+" da Árvore e o botão do
// Azy Agent (z-40) ficavam por cima, e o `fixed` virava relativo à barra.
import { screen } from '../test/setup'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { fireEvent, render } from '@testing-library/react'
import type { ComponentProps } from 'react'
import i18n from '../i18n'
import { BoardCommandBar } from './BoardCommandBar'
import type { BoardFilterState } from './BoardFilters'

const t = (key: string) => i18n.t(key, { ns: 'board' })

const baseFilters: BoardFilterState = {
  moduleId: '', sprintId: '', assigneeId: '', types: [], tagIds: [], versionId: '', priority: '', status: '',
  authorId: '', costCenterId: '', updatedWithin: '', hideEmptyEpics: false, hideEmptyStories: false, squadId: '',
  showSubtasks: false, storyDisplay: 'lanes', moduleViewMode: 'hierarchy',
}

const noop = () => {}
function props(overrides: Partial<ComponentProps<typeof BoardCommandBar>> = {}): ComponentProps<typeof BoardCommandBar> {
  return {
    view: 'kanban', onViewChange: noop, density: 'comfortable', onDensityChange: noop, modules: [], boardMode: 'HIERARCHICAL',
    sprints: [], members: [], squads: [], tags: [], versions: [], costCenters: [], filters: baseFilters, onFiltersChange: noop,
    onExpandAll: noop, onCollapseAll: noop, onOpenArchived: noop, onCreate: noop, ...overrides,
  }
}

const larguraOriginal = window.innerWidth
const alturaOriginal = window.innerHeight
const rectOriginal = HTMLElement.prototype.getBoundingClientRect

function viewport(largura: number, altura: number) {
  Object.defineProperty(window, 'innerWidth', { value: largura, configurable: true })
  Object.defineProperty(window, 'innerHeight', { value: altura, configurable: true })
}

// O contêiner do botão Exibir é o único elemento com a classe `relative flex-shrink-0`
// que contém o botão; damos a ele um retângulo conhecido.
function retanguloDoBotao(rect: { left: number; top: number; width: number; height: number }) {
  HTMLElement.prototype.getBoundingClientRect = function getBoundingClientRect(this: HTMLElement) {
    if (this.querySelector?.(`button[aria-expanded]`)?.textContent?.includes(t('displayMenu'))) {
      return { x: rect.left, y: rect.top, left: rect.left, top: rect.top, width: rect.width, height: rect.height, right: rect.left + rect.width, bottom: rect.top + rect.height, toJSON: () => ({}) } as DOMRect
    }
    return rectOriginal.call(this)
  }
}

beforeEach(async () => { await i18n.changeLanguage('pt-BR') })
afterEach(() => {
  HTMLElement.prototype.getBoundingClientRect = rectOriginal
  viewport(larguraOriginal, alturaOriginal)
})

const abrir = () => fireEvent.click(screen.getByRole('button', { name: t('displayMenu') }))
const menu = () => screen.getByTestId('board-display-menu').parentElement as HTMLElement

describe('menu Exibir em portal com posição fixa (P5)', () => {
  test('é desenhado fora da barra, direto no body, acima do botão do Azy Agent (z-40)', () => {
    const { container } = render(<BoardCommandBar {...props()} />)
    abrir()
    expect(container.contains(screen.getByTestId('board-display-menu'))).toBe(false)
    expect(menu().parentElement).toBe(document.body)
    expect(menu().style.position).toBe('fixed')
    expect(Number(menu().style.zIndex)).toBeGreaterThan(40)
  })

  test('em tela de celular ocupa a largura com 16 px de margem e cabe na altura da tela', () => {
    viewport(390, 667)
    retanguloDoBotao({ left: 230, top: 120, width: 90, height: 36 })
    render(<BoardCommandBar {...props()} />)
    abrir()
    expect(menu().style.left).toBe('16px')
    expect(menu().style.right).toBe('16px')
    expect(menu().style.top).toBe('164px')
    // 667 − 164 − 16 = 487: termina 16 px antes da borda inferior.
    expect(menu().style.maxHeight).toBe('487px')
    expect(menu().className).toContain('overflow-y-auto')
  })

  test('em tela larga abre alinhado ao botão, com 380 px, sem sair pela direita', () => {
    viewport(1024, 768)
    retanguloDoBotao({ left: 900, top: 80, width: 90, height: 36 })
    render(<BoardCommandBar {...props()} />)
    abrir()
    expect(menu().style.width).toBe('380px')
    // 1024 − 380 − 16 = 628: o menu é empurrado para caber.
    expect(menu().style.left).toBe('628px')
    expect(menu().style.top).toBe('124px')
  })

  test('em tela larga com espaço, a borda esquerda acompanha o botão', () => {
    viewport(1440, 900)
    retanguloDoBotao({ left: 300, top: 80, width: 90, height: 36 })
    render(<BoardCommandBar {...props()} />)
    abrir()
    expect(menu().style.left).toBe('300px')
  })

  test('clique dentro do menu não fecha; clique fora fecha', () => {
    render(<BoardCommandBar {...props()} />)
    abrir()
    fireEvent.mouseDown(screen.getByRole('button', { name: t('compact') }))
    expect(screen.queryByTestId('board-display-menu')).not.toBeNull()
    fireEvent.mouseDown(document.body)
    expect(screen.queryByTestId('board-display-menu')).toBeNull()
  })

  test('reposiciona ao redimensionar a janela', () => {
    viewport(1440, 900)
    retanguloDoBotao({ left: 300, top: 80, width: 90, height: 36 })
    render(<BoardCommandBar {...props()} />)
    abrir()
    expect(menu().style.width).toBe('380px')
    viewport(390, 844)
    fireEvent(window, new Event('resize'))
    expect(menu().style.right).toBe('16px')
  })
})
