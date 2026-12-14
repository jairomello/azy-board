import { screen } from '../../../test/setup'
import { beforeEach, describe, expect, test } from 'bun:test'
import { render, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '../../../i18n'
import { ColumnStatusBoard } from './ColumnStatusBoard'
import { OrganizationSettingsSections } from './OrganizationSettingsSections'
import type { StatusMappingEntry } from './statusMappingText'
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

function boardProps(overrides: Partial<React.ComponentProps<typeof ColumnStatusBoard>> = {}): React.ComponentProps<typeof ColumnStatusBoard> {
  return {
    columns: mappedColumns(), isAdmin: true, derivedWeights: new Map(),
    onSave: async () => ({ relocatedCount: 0 }),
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
    // Como no Jira, não há botão de salvar: cada soltura grava na hora.
    expect(screen.queryByRole('button', { name: /Salvar/ })).toBeNull()
  })

  test('tornar padrão grava na hora e "Desfazer" grava o mapeamento anterior', async () => {
    const user = userEvent.setup()
    const saves: StatusMappingEntry[][] = []
    render(<ColumnStatusBoard {...boardProps({ onSave: async mapping => { saves.push(mapping); return { relocatedCount: 2 } } })} />)
    await user.click(screen.getByRole('button', { name: 'Tornar Bloqueada o status padrão' }))
    expect(cardsIn('c-fazendo')).toEqual(['BLOCKED', 'IN_PROGRESS'])
    expect(saves).toHaveLength(1)
    expect(saves[0]!.find(entry => entry.columnId === 'c-fazendo')?.statuses).toEqual(['BLOCKED', 'IN_PROGRESS'])
    expect(await screen.findByText('Mapeamento salvo. Cards realocados: 2.')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Desfazer' }))
    expect(saves).toHaveLength(2)
    expect(saves[1]!.find(entry => entry.columnId === 'c-fazendo')?.statuses).toEqual(['IN_PROGRESS', 'BLOCKED'])
    expect(cardsIn('c-fazendo')).toEqual(['IN_PROGRESS', 'BLOCKED'])
    expect(await screen.findByText('Alteração desfeita.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull()
  })

  test('falha ao gravar volta ao mapeamento do servidor e mostra o erro', async () => {
    const user = userEvent.setup()
    render(<ColumnStatusBoard {...boardProps({ onSave: async () => { throw new Error('Sem conexão') } })} />)
    await user.click(screen.getByRole('button', { name: 'Tornar Bloqueada o status padrão' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Sem conexão')
    expect(cardsIn('c-fazendo')).toEqual(['IN_PROGRESS', 'BLOCKED'])
  })

  test('mudança nas colunas durante a gravação não desfaz o que foi movido', async () => {
    const user = userEvent.setup()
    let finish: () => void = () => {}
    const pending = new Promise<{ relocatedCount: number }>(resolve => { finish = () => resolve({ relocatedCount: 0 }) })
    const props = boardProps({ onSave: () => pending })
    const view = render(<ColumnStatusBoard {...props} />)
    await user.click(screen.getByRole('button', { name: 'Tornar Bloqueada o status padrão' }))
    expect(document.querySelector('[data-mapping-saving]')).toBeTruthy()
    // Refetch das colunas (ex.: peso) antes de a gravação terminar: a tela mantém a mudança.
    view.rerender(<ColumnStatusBoard {...props} columns={mappedColumns().map(column => ({ ...column, progressWeight: 10 }))} />)
    expect(cardsIn('c-fazendo')).toEqual(['BLOCKED', 'IN_PROGRESS'])
    // Coluna excluída no servidor: os status dela vão para "não mapeados".
    view.rerender(<ColumnStatusBoard {...props} columns={mappedColumns().filter(column => column.id !== 'c-done')} />)
    expect(cardsIn('c-fazendo')).toEqual(['BLOCKED', 'IN_PROGRESS'])
    expect(cardsIn(UNMAPPED_CONTAINER)).toEqual(['DONE', 'CANCELLED'])
    expect(document.querySelector('[data-mapping-warning="UNMAPPED_STATUS"]')).toBeTruthy()
    finish()
    expect(await screen.findByText('Mapeamento salvo. Cards realocados: 0.')).toBeTruthy()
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
    onSaveStatusMapping: async () => ({ relocatedCount: 0 }),
    onCreateSquad: async () => {}, onRenameSquad: async () => {}, onDeleteSquad: async () => {},
    onAddMembers: async () => ({ ok: true, created: [], skipped: [], invalid: [] }), onEditMember: async () => {}, onRemoveMember: async () => {},
    onCreateCostCenter: async () => {}, onEditCostCenter: async () => {}, onDeleteCostCenter: async () => {},
    ...overrides,
  })

  test('modo mapeado: uma única seção "Colunas e status", sem o select de status base', async () => {
    render(<OrganizationSettingsSections {...sectionProps({ columns: mappedColumns(), statusMappingMode: 'MAPPED' })} />)
    expect(screen.getByRole('button', { name: 'Colunas e status' })).toBeTruthy()
    // O editor carrega sob demanda (chunk próprio, fora do SettingsPage).
    await waitFor(() => expect(document.querySelector('[data-column-status-board]')).toBeTruthy())
    expect(document.querySelector('[data-column-status-board-loading]')).toBeNull()
    expect(screen.queryByLabelText('Status base da coluna')).toBeNull()
  })

  test('excluir coluna mapeada avisa que os status dela ficam sem coluna', async () => {
    const user = userEvent.setup()
    render(<OrganizationSettingsSections {...sectionProps({ columns: mappedColumns(), statusMappingMode: 'MAPPED' })} />)
    await user.click(await screen.findByRole('button', { name: 'Excluir a coluna Concluídas' }))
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
