import { screen } from '../../../test/setup'
import { beforeEach, describe, expect, test } from 'bun:test'
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '../../../i18n'
import { StatusMappingSection, type StatusMappingEntry, type StatusMappingPreview } from './StatusMappingSection'
import type { Column } from '../model/types'

// Change mapeamento-status-colunas — seção "Status e colunas" das configurações.
const mappedColumns = (): Column[] => [
  { id: 'c-backlog', name: 'Backlog', baseStatus: 'NOT_STARTED', position: 0, statuses: ['NOT_STARTED'] },
  { id: 'c-fazer', name: 'A Fazer', baseStatus: 'PLANNED', position: 1, statuses: ['PLANNED'] },
  { id: 'c-fazendo', name: 'Fazendo', baseStatus: 'IN_PROGRESS', position: 2, statuses: ['IN_PROGRESS', 'BLOCKED'] },
  { id: 'c-homolog', name: 'Em homologação', baseStatus: 'IN_HOMOLOGATION', position: 3, statuses: ['IN_HOMOLOGATION'] },
  { id: 'c-done', name: 'Concluídas', baseStatus: 'DONE', position: 4, statuses: ['DONE', 'CANCELLED'] },
]

beforeEach(async () => { await i18n.changeLanguage('pt-BR') })

describe('seção Status e colunas', () => {
  test('mapeamento padrão não tem alertas e todos os status estão mapeados', () => {
    render(<StatusMappingSection columns={mappedColumns()} mode="MAPPED" isAdmin isOpen onToggle={() => {}} onPreview={async () => ({ errors: [], warnings: [], relocations: [], relocatedCount: 0 })} onSave={async () => ({ relocatedCount: 0 })} />)
    expect(screen.getByText('Mapeamento coerente, sem alertas.')).toBeTruthy()
    expect(screen.getByText('Todos os status estão mapeados.')).toBeTruthy()
    expect(document.querySelectorAll('[data-mapping-column="c-fazendo"] [data-status-chip]').length).toBe(2)
  })

  test('Em homologação no Backlog alerta, e salvar pede confirmação antes de gravar', async () => {
    const user = userEvent.setup()
    const previews: StatusMappingEntry[][] = []
    const saves: StatusMappingEntry[][] = []
    const preview: StatusMappingPreview = {
      errors: [],
      warnings: [{ code: 'MIXED_CATEGORY', columnId: 'c-backlog', categories: ['TODO', 'IN_PROGRESS'] }],
      relocations: [{ status: 'IN_HOMOLOGATION', fromColumnId: 'c-homolog', toColumnId: 'c-backlog', count: 2 }],
      relocatedCount: 2,
    }
    render(<StatusMappingSection columns={mappedColumns()} mode="MAPPED" isAdmin isOpen onToggle={() => {}}
      onPreview={async mapping => { previews.push(mapping); return preview }}
      onSave={async mapping => { saves.push(mapping); return { relocatedCount: 2 } }} />)

    await user.selectOptions(screen.getByLabelText('Adicionar status… Backlog'), 'IN_HOMOLOGATION')
    expect(document.querySelector('[data-mapping-warning="MIXED_CATEGORY"]')).toBeTruthy()
    expect(document.querySelector('[data-mapping-warning="EMPTY_COLUMN"]')).toBeTruthy()
    expect(document.querySelectorAll('[data-mapping-column="c-homolog"] [data-status-chip]').length).toBe(0)

    await user.click(screen.getByRole('button', { name: 'Salvar mapeamento' }))
    expect(previews).toHaveLength(1)
    expect(previews[0]!.find(entry => entry.columnId === 'c-backlog')?.statuses).toEqual(['NOT_STARTED', 'IN_HOMOLOGATION'])
    expect(saves).toHaveLength(0)
    expect(screen.getByText('Cards que mudarão de coluna: 2')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Salvar mesmo assim' }))
    expect(saves).toHaveLength(1)
    expect(screen.getByText('Mapeamento salvo. Cards realocados: 2.')).toBeTruthy()
  })

  test('tornar padrão leva o status para o início da coluna', async () => {
    const user = userEvent.setup()
    const previews: StatusMappingEntry[][] = []
    render(<StatusMappingSection columns={mappedColumns()} mode="MAPPED" isAdmin isOpen onToggle={() => {}}
      onPreview={async mapping => { previews.push(mapping); return { errors: [], warnings: [], relocations: [], relocatedCount: 0 } }}
      onSave={async () => ({ relocatedCount: 0 })} />)
    await user.click(screen.getByRole('button', { name: 'Tornar Bloqueada o status padrão' }))
    await user.click(screen.getByRole('button', { name: 'Salvar mapeamento' }))
    expect(previews[0]!.find(entry => entry.columnId === 'c-fazendo')?.statuses).toEqual(['BLOCKED', 'IN_PROGRESS'])
  })

  test('modo clássico só informa e não permite editar', () => {
    const legacy: Column[] = [
      { id: 'c-todo', name: 'A Fazer', baseStatus: 'NOT_STARTED', position: 0 },
      { id: 'c-done', name: 'Concluídas', baseStatus: 'DONE', position: 1 },
    ]
    render(<StatusMappingSection columns={legacy} mode="LEGACY" isAdmin isOpen onToggle={() => {}} onPreview={async () => ({ errors: [], warnings: [], relocations: [], relocatedCount: 0 })} onSave={async () => ({ relocatedCount: 0 })} />)
    expect(screen.getByRole('note').textContent).toContain('modo clássico')
    expect(screen.queryByRole('button', { name: 'Salvar mapeamento' })).toBeNull()
    expect(screen.queryByLabelText('Adicionar status… A Fazer')).toBeNull()
  })
})
