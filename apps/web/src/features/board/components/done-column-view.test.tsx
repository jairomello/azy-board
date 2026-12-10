import { screen } from '../../../test/setup'
import { beforeEach, describe, expect, test } from 'bun:test'
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DndContext } from '@dnd-kit/core'
import { useState } from 'react'
import i18n from '../../../i18n'
import { UnifiedBoard } from './UnifiedBoard'
import { DoneColumnViewContext } from '../hooks/useDoneColumnView'
import { DEFAULT_DONE_COLUMN_VIEW, type DoneColumnView } from '../model/doneColumnView'
import type { Column, ItemData } from '../model/types'

const columns: Column[] = [
  { id: 'doing', name: 'Fazendo', baseStatus: 'IN_PROGRESS', position: 0, progressWeight: 50, progressWeightOverride: null },
  { id: 'done', name: 'Concluídas', baseStatus: 'DONE', position: 1, progressWeight: 100, progressWeightOverride: null },
]

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()
const card = (id: string, title: string, columnId: string, status: ItemData['status'], position: number, completedAt: string | null) =>
  ({ id, type: 'TASK', title, ancestryPath: '[]', status, columnId, isLeaf: true, position, sequenceCode: id, priority: 'MEDIUM', completedAt }) as ItemData

// Posição manual propositalmente na ordem inversa da conclusão.
const cards: ItemData[] = [
  card('T1', 'Concluída há 40 dias', 'done', 'DONE', 0, daysAgo(40)),
  card('T2', 'Concluída há 10 dias', 'done', 'DONE', 1, daysAgo(10)),
  card('T3', 'Concluída ontem', 'done', 'DONE', 2, daysAgo(1)),
  card('T4', 'Em andamento', 'doing', 'IN_PROGRESS', 0, null),
]

function Harness({ initial = DEFAULT_DONE_COLUMN_VIEW, withContext = true }: { initial?: DoneColumnView; withContext?: boolean }) {
  const [view, setView] = useState(initial)
  const board = (
    <DndContext>
      <UnifiedBoard cards={cards} columns={columns} versions={[]} sprints={[]} onQuickAdd={() => {}} onOpenDetail={() => {}} onTitleSave={() => {}} onDelete={() => {}} onArchive={() => {}} />
    </DndContext>
  )
  return withContext ? <DoneColumnViewContext.Provider value={{ view, onChange: setView }}>{board}</DoneColumnViewContext.Provider> : board
}

function doneTitles(): string[] {
  const column = document.querySelector('[data-drop-id="unified:col:done"]')!
  return Array.from(column.querySelectorAll('.board-column-cards h3, .board-column-cards [data-card-title], .board-column-cards p'))
    .map(node => node.textContent ?? '')
    .filter(text => text.startsWith('Concluída'))
}

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
})

describe('coluna de concluídas — mais recentes no topo e período', () => {
  test('por padrão mostra as concluídas mais recentes primeiro, sem recorte', () => {
    render(<Harness />)
    expect(doneTitles()).toEqual(['Concluída ontem', 'Concluída há 10 dias', 'Concluída há 40 dias'])
    expect(screen.getByLabelText('Ordem da coluna de concluídas')).toHaveValue('recent')
    expect(screen.getByLabelText('Período da coluna de concluídas')).toHaveValue('all')
  })

  test('ordem manual volta à posição dos cards', async () => {
    render(<Harness />)
    await userEvent.selectOptions(screen.getByLabelText('Ordem da coluna de concluídas'), 'manual')
    expect(doneTitles()).toEqual(['Concluída há 40 dias', 'Concluída há 10 dias', 'Concluída ontem'])
  })

  test('período de 2 semanas recorta a coluna, mostra visíveis/total e oferece mostrar todas', async () => {
    render(<Harness />)
    await userEvent.selectOptions(screen.getByLabelText('Período da coluna de concluídas'), '14d')
    expect(doneTitles()).toEqual(['Concluída ontem', 'Concluída há 10 dias'])
    expect(document.querySelector('[data-done-total="3"]')?.textContent).toBe('2/3')
    expect(screen.getByText(/1 concluída fora do período/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Mostrar todas' }))
    expect(doneTitles()).toHaveLength(3)
    expect(screen.getByLabelText('Período da coluna de concluídas')).toHaveValue('all')
  })

  test('só a coluna de concluídas tem os controles; as demais seguem iguais', () => {
    render(<Harness />)
    expect(document.querySelectorAll('.board-done-toolbar')).toHaveLength(1)
    expect(document.querySelector('[data-drop-id="unified:col:doing"] .board-done-toolbar')).toBeNull()
  })

  test('sem preferência no contexto (fora do Board) a coluna não mostra controles', () => {
    render(<Harness withContext={false} />)
    expect(document.querySelector('.board-done-toolbar')).toBeNull()
  })

  // Regressão de contraste: o popup nativo do <select> usa o fundo do próprio
  // controle. Com `bg-transparent` o navegador caía no branco e, no tema escuro, o
  // texto claro ficava ilegível (ratio ~2:1). `bg-surface` mantém o controle fechado
  // igual ao cabeçalho e dá ao popup o fundo do tema.
  test('os seletores usam o fundo do tema para o popup nativo não cair no branco', () => {
    render(<Harness />)
    const selects = document.querySelectorAll<HTMLSelectElement>('.board-done-toolbar select')
    expect(selects).toHaveLength(2)
    for (const select of selects) {
      expect(select.className).toContain('bg-surface')
      expect(select.className).not.toContain('bg-transparent')
    }
  })
})
