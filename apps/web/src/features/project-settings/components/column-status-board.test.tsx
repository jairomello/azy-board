import { screen } from '../../../test/setup'
import { beforeEach, describe, expect, test } from 'bun:test'
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '../../../i18n'
import { ColumnStatusBoard } from './ColumnStatusBoard'
import { OrganizationSettingsSections } from './OrganizationSettingsSections'
import type { StatusMappingEntry, StatusMappingPreview } from './statusMappingText'
import type { Column } from '../model/types'
import { UNMAPPED_CONTAINER, moveStatus, reconcileDraft, unmappedStatuses, type MappingDraft } from '../model/statusMappingDraft'

// Change mapeamento-status-colunas — editor "Colunas e status" (estilo Jira) do modo mapeado.
const mappedColumns = (): Column[] => [
  { id: 'c-backlog', name: 'Backlog', baseStatus: 'NOT_STARTED', position: 0, statuses: ['NOT_STARTED'] },
  { id: 'c-fazer', name: 'A Fazer', baseStatus: 'PLANNED', position: 1, statuses: ['PLANNED'] },
  { id: 'c-fazendo', name: 'Fazendo', baseStatus: 'IN_PROGRESS', position: 2, statuses: ['IN_PROGRESS', 'BLOCKED'] },
  { id: 'c-homolog', name: 'Em homologação', baseStatus: 'IN_HOMOLOGATION', position: 3, statuses: ['IN_HOMOLOGATION'] },
  { id: 'c-done', name: 'Concluídas', baseStatus: 'DONE', position: 4, statuses: ['DONE', 'CANCELLED'] },
]
const noPreview: StatusMappingPreview = { errors: [], warnings: [], relocations: [], relocatedCount: 0 }

function boardProps(overrides: Partial<React.ComponentProps<typeof ColumnStatusBoard>> = {}): React.ComponentProps<typeof ColumnStatusBoard> {
  return {
    columns: mappedColumns(), isAdmin: true, derivedWeights: new Map(),
    onPreview: async () => noPreview, onSave: async () => ({ relocatedCount: 0 }),
    onCreateColumn: async () => {}, onRenameColumn: async () => {}, onRequestDeleteColumn: () => {}, onUpdateColumnWeight: async () => {},
    ...overrides,
  }
}

const cardsIn = (container: string) => [...document.querySelectorAll(`[data-status-container="${container}"] [data-status-card]`)].map(node => node.getAttribute('data-status-card'))

beforeEach(async () => { await i18n.changeLanguage('pt-BR') })

describe('rascunho do mapeamento', () => {
  const draft: MappingDraft = { a: ['NOT_STARTED', 'PLANNED'], b: ['IN_PROGRESS'], c: ['DONE'] }

  test('mover leva o status para a posição pedida e o tira da coluna de origem', () => {
    expect(moveStatus(draft, 'PLANNED', 'b', 0)).toEqual({ a: ['NOT_STARTED'], b: ['PLANNED', 'IN_PROGRESS'], c: ['DONE'] })
    expect(moveStatus(draft, 'IN_HOMOLOGATION', 'b')).toEqual({ ...draft, b: ['IN_PROGRESS', 'IN_HOMOLOGATION'] })
  })

  test('levar ao painel de não mapeados só tira o status das colunas', () => {
    const next = moveStatus(draft, 'DONE', UNMAPPED_CONTAINER)
    expect(next.c).toEqual([])
    expect(unmappedStatuses(next)).toEqual(['IN_HOMOLOGATION', 'BLOCKED', 'DONE', 'CANCELLED'])
  })

  test('conciliar mantém o rascunho, libera os status da coluna excluída e inclui a coluna nova', () => {
    const edited = moveStatus(draft, 'IN_PROGRESS', 'a')
    // Servidor: coluna "c" excluída, coluna "d" criada já com IN_PROGRESS (usado no rascunho) e CANCELLED.
    const server: MappingDraft = { a: ['NOT_STARTED', 'PLANNED'], b: ['IN_PROGRESS'], d: ['IN_PROGRESS', 'CANCELLED'] }
    expect(reconcileDraft(edited, server)).toEqual({ a: ['NOT_STARTED', 'PLANNED', 'IN_PROGRESS'], b: [], d: ['CANCELLED'] })
  })
})

describe('editor Colunas e status', () => {
  test('mostra o painel de não mapeados à esquerda e cada coluna com seus status', () => {
    render(<ColumnStatusBoard {...boardProps()} />)
    const sections = [...document.querySelectorAll('[data-column-status-board] [role="listitem"]')]
    expect(sections[0]!.hasAttribute('data-mapping-unmapped')).toBe(true)
    expect(screen.getByText('Todos os status estão mapeados.')).toBeTruthy()
    expect(cardsIn('c-fazendo')).toEqual(['IN_PROGRESS', 'BLOCKED'])
    expect(screen.getByText('Mapeamento coerente, sem alertas.')).toBeTruthy()
    // Sem alterações, não há o que salvar.
    expect((screen.getByRole('button', { name: 'Salvar mapeamento' }) as HTMLButtonElement).disabled).toBe(true)
  })

  test('tornar padrão reordena a coluna e salvar envia o mapeamento depois da prévia', async () => {
    const user = userEvent.setup()
    const previews: StatusMappingEntry[][] = []
    const saves: StatusMappingEntry[][] = []
    render(<ColumnStatusBoard {...boardProps({
      onPreview: async mapping => { previews.push(mapping); return noPreview },
      onSave: async mapping => { saves.push(mapping); return { relocatedCount: 0 } },
    })} />)
    await user.click(screen.getByRole('button', { name: 'Tornar Bloqueada o status padrão' }))
    expect(cardsIn('c-fazendo')).toEqual(['BLOCKED', 'IN_PROGRESS'])
    expect(screen.getByText('Há alterações de mapeamento não salvas.')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Salvar mapeamento' }))
    expect(previews[0]!.find(entry => entry.columnId === 'c-fazendo')?.statuses).toEqual(['BLOCKED', 'IN_PROGRESS'])
    await user.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(saves).toHaveLength(1)
  })

  test('prévia com alertas pede confirmação e informa os cards realocados', async () => {
    const user = userEvent.setup()
    const saves: StatusMappingEntry[][] = []
    const preview: StatusMappingPreview = {
      errors: [],
      warnings: [{ code: 'MIXED_CATEGORY', columnId: 'c-fazendo', categories: ['IN_PROGRESS', 'DONE'] }],
      relocations: [{ status: 'BLOCKED', fromColumnId: 'c-fazendo', toColumnId: 'c-fazendo', count: 2 }],
      relocatedCount: 2,
    }
    render(<ColumnStatusBoard {...boardProps({ onPreview: async () => preview, onSave: async mapping => { saves.push(mapping); return { relocatedCount: 2 } } })} />)
    await user.click(screen.getByRole('button', { name: 'Tornar Bloqueada o status padrão' }))
    await user.click(screen.getByRole('button', { name: 'Salvar mapeamento' }))
    expect(saves).toHaveLength(0)
    expect(screen.getByText('Cards que mudarão de coluna: 2')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Salvar mesmo assim' }))
    expect(saves).toHaveLength(1)
    expect(screen.getByText('Mapeamento salvo. Cards realocados: 2.')).toBeTruthy()
  })

  test('mudança nas colunas (ex.: peso) não descarta o rascunho não salvo', async () => {
    const user = userEvent.setup()
    const view = render(<ColumnStatusBoard {...boardProps()} />)
    await user.click(screen.getByRole('button', { name: 'Tornar Bloqueada o status padrão' }))
    // Refetch das colunas com o mesmo mapeamento e outro peso: o rascunho fica.
    view.rerender(<ColumnStatusBoard {...boardProps({ columns: mappedColumns().map(column => ({ ...column, progressWeight: 10 })) })} />)
    expect(cardsIn('c-fazendo')).toEqual(['BLOCKED', 'IN_PROGRESS'])
    // Coluna excluída no servidor: os status dela vão para "não mapeados", e o rascunho continua.
    view.rerender(<ColumnStatusBoard {...boardProps({ columns: mappedColumns().filter(column => column.id !== 'c-done') })} />)
    expect(cardsIn('c-fazendo')).toEqual(['BLOCKED', 'IN_PROGRESS'])
    expect(cardsIn(UNMAPPED_CONTAINER)).toEqual(['DONE', 'CANCELLED'])
    expect(document.querySelector('[data-mapping-warning="UNMAPPED_STATUS"]')).toBeTruthy()
  })

  test('coluna nova é criada só com o nome', async () => {
    const user = userEvent.setup()
    const created: string[] = []
    render(<ColumnStatusBoard {...boardProps({ onCreateColumn: async name => { created.push(name) } })} />)
    await user.type(screen.getByRole('textbox', { name: 'Nome da coluna' }), 'Revisão')
    await user.click(screen.getByRole('button', { name: 'Nova coluna' }))
    expect(created).toEqual(['Revisão'])
  })

  test('sem permissão de admin, mostra o mapeamento sem edição', () => {
    render(<ColumnStatusBoard {...boardProps({ isAdmin: false })} />)
    expect(cardsIn('c-done')).toEqual(['DONE', 'CANCELLED'])
    expect(screen.queryByRole('button', { name: 'Salvar mapeamento' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Mover o status Concluída' })).toBeNull()
    expect(screen.queryByRole('textbox', { name: 'Nome da coluna' })).toBeNull()
  })
})

describe('seção Colunas nas configurações', () => {
  const sectionProps = (overrides: { columns: Column[]; statusMappingMode: 'MAPPED' | 'LEGACY' }) => ({
    members: [], squads: [], costCenters: [], manager: null, isAdmin: true,
    openSections: new Set(['columns']), onToggleSection: () => {},
    onCreateColumn: async () => {}, onRenameColumn: async () => {}, onDeleteColumn: async () => {},
    onUpdateColumnWeight: async () => {}, onUpdateColumnStatus: async () => {},
    onPreviewStatusMapping: async () => noPreview, onSaveStatusMapping: async () => ({ relocatedCount: 0 }),
    onCreateSquad: async () => {}, onRenameSquad: async () => {}, onDeleteSquad: async () => {},
    onAddMembers: async () => ({ ok: true, created: [], skipped: [], invalid: [] }), onEditMember: async () => {}, onRemoveMember: async () => {},
    onCreateCostCenter: async () => {}, onEditCostCenter: async () => {}, onDeleteCostCenter: async () => {},
    ...overrides,
  })

  test('modo mapeado: uma única seção "Colunas e status", sem o select de status base', () => {
    render(<OrganizationSettingsSections {...sectionProps({ columns: mappedColumns(), statusMappingMode: 'MAPPED' })} />)
    expect(screen.getByRole('button', { name: 'Colunas e status' })).toBeTruthy()
    expect(screen.queryByLabelText('Status base da coluna')).toBeNull()
    expect(document.querySelector('[data-column-status-board]')).toBeTruthy()
  })

  test('excluir coluna mapeada avisa que os status dela ficam sem coluna', async () => {
    const user = userEvent.setup()
    render(<OrganizationSettingsSections {...sectionProps({ columns: mappedColumns(), statusMappingMode: 'MAPPED' })} />)
    await user.click(screen.getByRole('button', { name: 'Excluir a coluna Concluídas' }))
    expect(screen.getByText('Os status desta coluna (Concluída, Cancelada) ficarão sem coluna até você mapeá-los de novo.')).toBeTruthy()
  })

  test('modo clássico: lista de colunas de sempre, com o aviso e sem o editor', () => {
    const legacy: Column[] = [
      { id: 'c-todo', name: 'A Fazer', baseStatus: 'NOT_STARTED', position: 0 },
      { id: 'c-done', name: 'Concluídas', baseStatus: 'DONE', position: 1 },
    ]
    render(<OrganizationSettingsSections {...sectionProps({ columns: legacy, statusMappingMode: 'LEGACY' })} />)
    expect(screen.getByRole('button', { name: 'Colunas' })).toBeTruthy()
    expect(screen.getByRole('note').textContent).toContain('modo clássico')
    expect(screen.getAllByLabelText('Status base da coluna')).toHaveLength(2)
    expect(document.querySelector('[data-column-status-board]')).toBeNull()
  })
})
